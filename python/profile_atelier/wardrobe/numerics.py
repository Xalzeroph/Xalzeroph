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
                    command.extend(["-o", str(output.resolve())])
                subprocess.run(command, cwd=directory, check=True, stdout=subprocess.DEVNULL)
                os.replace(output, target)
        library = ctypes.CDLL(str(target))
        array = np.ctypeslib.ndpointer(dtype=np.float64, flags="C_CONTIGUOUS")
        library.factor_tridiagonal.argtypes = [ctypes.c_size_t, array, array, array]
        library.factor_tridiagonal.restype = None
        library.solve_factored.argtypes = [ctypes.c_size_t, ctypes.c_size_t, array, array, array, array]
        library.solve_factored.restype = None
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
