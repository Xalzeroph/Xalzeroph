"""Resource capacity shared by native compilation and scene scheduling."""

import math
import os
from pathlib import Path
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from collections import deque
from dataclasses import dataclass
from threading import BoundedSemaphore
from typing import Callable


def worker_capacity():
    available = (
        len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity")
        else os.process_cpu_count() if hasattr(os, "process_cpu_count")
        else os.cpu_count()
    ) or 1
    try:
        quota, period = Path("/sys/fs/cgroup/cpu.max").read_text().split()
        if quota != "max":
            available = min(available, math.ceil(int(quota) / int(period)))
    except OSError:
        pass
    allocation = os.environ.get('PROFILE_CPU_SLOTS')
    if allocation:
        available = min(available, int(allocation))
    return max(1, available)


def memory_capacity():
    limits = []
    if os.name == 'nt':
        import ctypes
        from ctypes import wintypes

        class MemoryStatus(ctypes.Structure):
            _fields_ = [('length', wintypes.DWORD), ('load', wintypes.DWORD)] + [
                (name, ctypes.c_uint64) for name in (
                    'total_phys', 'avail_phys', 'total_page', 'avail_page',
                    'total_virtual', 'avail_virtual', 'avail_extended',
                )
            ]

        status = MemoryStatus()
        status.length = ctypes.sizeof(status)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            limits.append(status.avail_phys)
    if hasattr(os, "sysconf"):
        try:
            limits.append(os.sysconf("SC_AVPHYS_PAGES") * os.sysconf("SC_PAGE_SIZE"))
        except (OSError, ValueError):
            pass
    try:
        maximum = Path("/sys/fs/cgroup/memory.max").read_text().strip()
        if maximum != "max":
            current = int(Path("/sys/fs/cgroup/memory.current").read_text())
            limits.append(max(0, int(maximum) - current))
    except OSError:
        pass
    return min((limit for limit in limits if limit >= 0), default=math.inf)


class WorkPool:
    """One CPU budget for parent tasks and independent nested native kernels."""

    def __init__(self, workers):
        self.workers = workers
        self.slots = BoundedSemaphore(workers)
        self.executor = ThreadPoolExecutor(max_workers=workers)

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return self.executor.__exit__(*args)

    def _submit(self, fn, args, blocking):
        if not self.slots.acquire(blocking=blocking):
            return None

        def run():
            try:
                return fn(*args)
            finally:
                self.slots.release()

        try:
            return self.executor.submit(run)
        except BaseException:
            self.slots.release()
            raise

    def submit(self, fn, *args):
        return self._submit(fn, args, True)

    def map(self, fn, items):
        # A worker never waits for an unreserved slot. It executes work
        # directly when the pool is full, so nested tasks cannot deadlock.
        results, pending = [], []
        try:
            for item in items:
                future = self._submit(fn, (item,), False)
                if future is None:
                    results.append(fn(item))
                else:
                    pending.append((len(results), future))
                    results.append(None)
            for index, future in pending:
                results[index] = future.result()
        finally:
            for _, future in pending:
                if not future.done():
                    try:
                        future.result()
                    except BaseException:
                        pass
        return results

@dataclass(frozen=True)
class Task:
    run: Callable[[], object]
    dependencies: tuple[str, ...] = ()
    cpus: int = 1
    memory: int = 0


def run_graph(tasks: dict[str, Task]):
    """Admit dependency-ready subprocess tasks within one resource envelope."""
    capacity = worker_capacity()
    budget = memory_capacity()
    waiting = {name: len(task.dependencies) for name, task in tasks.items()}
    successors = {name: [] for name in tasks}
    for name, task in tasks.items():
        for parent in task.dependencies:
            successors[parent].append(name)
    ready = deque(name for name, count in waiting.items() if count == 0)
    running = {}
    result = {}
    cpu = memory = 0
    with WorkPool(capacity) as pool:
        while ready or running:
            # Backfill available capacity rather than blocking behind a
            # large ready task. Unknown external peak RSS is not a hard limit.
            for _ in range(len(ready)):
                name = ready.popleft()
                task = tasks[name]
                slots = min(capacity, task.cpus)
                if running and (cpu + slots > capacity or memory + task.memory > budget):
                    ready.append(name)
                    continue
                future = pool.submit(task.run)
                running[future] = (name, slots, task.memory)
                cpu += slots
                memory += task.memory
            done, _ = wait(running, return_when=FIRST_COMPLETED)
            for future in done:
                name, slots, footprint = running.pop(future)
                result[name] = future.result()
                cpu -= slots
                memory -= footprint
                for child in successors[name]:
                    waiting[child] -= 1
                    if waiting[child] == 0:
                        ready.append(child)
    return result
