"""Native linear-time symmetric tridiagonal factorization and transport."""

import ctypes
import hashlib
import os
from pathlib import Path
import platform
import shlex
import shutil
import subprocess
import sysconfig
import tempfile
from threading import Lock

import numpy as np


_library = None
_lock = Lock()


def kernels():
    global _library
    if _library is not None:
        return _library
    with _lock:
        if _library is not None:
            return _library
        source = Path(__file__).with_name("kernels.c")
        configured = os.environ.get("CC") or sysconfig.get_config_var("CC")
        compiler = shlex.split(configured) if configured else [
            shutil.which("clang") or shutil.which("gcc") or shutil.which("cl") or "cc"
        ]
        msvc = Path(compiler[0]).stem.lower() == "cl"
        flags = ["/nologo", "/O2", "/fp:strict", "/LD"] if msvc else [
            "-O3", "-ffp-contract=off", "-shared",
        ]
        if os.name != "nt":
            flags.append("-fPIC")
        identity = hashlib.sha256(source.read_bytes() + repr(
            (compiler, flags, platform.system(), platform.machine())
        ).encode()).hexdigest()
        cache = source.resolve().parents[3] / ".cache" / "naiwa-kernels"
        cache.mkdir(parents=True, exist_ok=True)
        suffix = ".dll" if os.name == "nt" else ".so"
        target = cache / (identity + suffix)
        if not target.exists():
            with tempfile.TemporaryDirectory(dir=cache) as directory:
                output = Path(directory) / target.name
                command = [*compiler, *flags, str(source.resolve())]
                if msvc:
                    command.append("/Fe:" + str(output.resolve()))
                else:
                    command.extend(["-o", str(output.resolve()), "-lm"])
                subprocess.run(command, cwd=directory, check=True, stdout=subprocess.DEVNULL)
                os.replace(output, target)
        library = ctypes.CDLL(str(target))
        array = np.ctypeslib.ndpointer(dtype=np.float64, flags="C_CONTIGUOUS")
        library.factor_tridiagonal.argtypes = [ctypes.c_size_t, array, array, array]
        library.factor_tridiagonal.restype = None
        library.solve_factored.argtypes = [ctypes.c_size_t, ctypes.c_size_t, array, array, array, array]
        library.solve_factored.restype = None
        int64 = np.ctypeslib.ndpointer(dtype=np.int64, flags="C_CONTIGUOUS")
        int32 = np.ctypeslib.ndpointer(dtype=np.int32, flags="C_CONTIGUOUS")
        library.alpha_partition_row.argtypes = [
            ctypes.c_size_t, ctypes.c_size_t, array, int64, array, int32,
        ]
        library.alpha_partition_row.restype = None
        library.joint_pass.argtypes = [ctypes.c_size_t, *([array] * 5), ctypes.c_int]
        library.joint_pass.restype = None
        float32 = np.ctypeslib.ndpointer(dtype=np.float32, flags="C_CONTIGUOUS")
        index = np.ctypeslib.ndpointer(dtype=np.intp, flags="C_CONTIGUOUS")
        for name, opacity, color in (
            ("compose_ff", float32, float32),
            ("compose_fd", float32, array),
            ("compose_dd", array, array),
        ):
            kernel = getattr(library, name)
            kernel.argtypes = [ctypes.c_size_t, ctypes.c_size_t, index, opacity, color, opacity, color]
            kernel.restype = None
        _library = library
        return library


def factor_tridiagonal(diagonal, adjacent):
    pivots = np.array(diagonal, dtype=np.float64, order="C", copy=True)
    adjacent = np.ascontiguousarray(adjacent, dtype=np.float64)
    multipliers = np.empty_like(adjacent)
    kernels().factor_tridiagonal(len(pivots), pivots, adjacent, multipliers)
    return pivots, multipliers


def solve_factored(factor, adjacent, rhs):
    pivots, multipliers = factor
    adjacent = np.ascontiguousarray(adjacent, dtype=np.float64)
    result = np.array(rhs, dtype=np.float64, order="C", copy=True)
    kernels().solve_factored(
        len(pivots), result.size // len(pivots), pivots, multipliers, adjacent, result,
    )
    return result


def alpha_partition_row(levels, previous, cost):
    n = len(cost)
    current = np.full(n + 1, np.inf)
    parent = np.zeros(n + 1, dtype=np.int32)
    kernels().alpha_partition_row(n, levels, previous, cost, current, parent)
    return current, parent


def integrate_joint(transition, drive, force, closed):
    transition = np.ascontiguousarray(transition, dtype=np.float64)
    drive = np.ascontiguousarray(drive, dtype=np.float64)
    force = np.ascontiguousarray(force, dtype=np.float64)
    state = np.zeros(2)
    response = np.empty(len(force))
    kernel = kernels().joint_pass
    if closed:
        kernel(len(force), transition, drive, force, state, response, 0)
        state = np.linalg.solve(
            np.eye(2) - np.linalg.matrix_power(transition, len(force)), state,
        )
    kernel(len(force), transition, drive, force, state, response, 1)
    return response


def composite_layers(order, opacities, colors):
    order = np.ascontiguousarray(order, dtype=np.intp)
    opacities = np.ascontiguousarray(opacities)
    color_dtype = np.result_type(opacities, colors)
    colors = np.ascontiguousarray(colors, dtype=color_dtype)
    alpha = np.empty_like(opacities[0])
    rgb = np.empty(colors.shape[1:], dtype=color_dtype)
    kind = ("f" if opacities.dtype == np.float32 else "d") + (
        "f" if color_dtype == np.float32 else "d"
    )
    getattr(kernels(), "compose_" + kind)(
        len(opacities), alpha.size, order, opacities, colors, alpha, rgb,
    )
    return alpha, rgb
