"""Bounded single-flight cache for equivalent rate-distortion probes."""

from collections import OrderedDict
from concurrent.futures import Future
from threading import Lock


class ProbeCache:
    def __init__(self, budget, report, source):
        self.budget = budget
        self.used = 0
        self.entries = OrderedDict()
        self.pending = {}
        self.lock = Lock()
        self.stats = dict(hits=0, misses=0, shared=0, evictions=0, peakBytes=0)
        report[source] = self.stats

    def get(self, key, compute, measure=None):
        with self.lock:
            if key in self.entries:
                self.stats["hits"] += 1
                self.entries.move_to_end(key)
                return self.entries[key][0]
            future = self.pending.get(key)
            owner = future is None
            if owner:
                self.stats["misses"] += 1
                future = self.pending[key] = Future()
            else:
                self.stats["shared"] += 1
        if not owner:
            return future.result()
        try:
            value = compute()
            if measure is None:
                image, bands = value
                size = image.width * image.height * len(image.getbands()) + sum(
                    b.nbytes for b in bands
                )
            else:
                size = measure(value)
            with self.lock:
                if size <= self.budget:
                    while self.entries and self.used + size > self.budget:
                        _, (_, old_size) = self.entries.popitem(last=False)
                        self.used -= old_size
                        self.stats["evictions"] += 1
                    self.entries[key] = (value, size)
                    self.used += size
                    self.stats["peakBytes"] = max(self.stats["peakBytes"], self.used)
                future.set_result(value)
                del self.pending[key]
            return value
        except BaseException as error:
            with self.lock:
                future.set_exception(error)
                del self.pending[key]
            raise
