"""Resource capacity shared by native compilation and scene scheduling."""

import math
import os
from pathlib import Path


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
    return max(1, available)
