"""Byte-bounded, cost-aware single-flight cache for native rate-distortion probes."""

from concurrent.futures import Future
from dataclasses import dataclass
from heapq import heapify, heappop, heappush
from threading import Lock
from time import perf_counter


@dataclass(slots=True)
class Entry:
    value: object
    size: int
    density: float
    frequency: int = 0
    stamp: int = 0
    priority: float = 0.0


class ProbeCache:
    def __init__(self, budget, report, source):
        self.budget = budget
        self.used = 0
        self.entries = {}
        self.queue = []
        self.age = 0.0
        self.stamp = 0
        self.pending = {}
        self.lock = Lock()
        self.stats = dict(hits=0, misses=0, shared=0, evictions=0, peakBytes=0, operators={})
        report[source] = self.stats

    def touch(self, key, entry):
        # GreedyDual-Size-Frequency: expensive compact results outlive cheap
        # transient rasters. Eviction inflation ages even frequently used items.
        self.stamp += 1
        entry.frequency += 1
        entry.stamp = self.stamp
        entry.priority = self.age + entry.density * entry.frequency
        heappush(self.queue, (entry.priority, entry.stamp, key))
        # Lazy heap updates are amortized; stale records cannot grow unbounded.
        if len(self.queue) > 2 * len(self.entries):
            self.queue = [(e.priority, e.stamp, k) for k, e in self.entries.items()]
            heapify(self.queue)

    def evict(self):
        while True:
            priority, stamp, key = heappop(self.queue)
            entry = self.entries.get(key)
            if entry is not None and entry.stamp == stamp:
                break
        self.age = priority
        self.used -= entry.size
        del self.entries[key]
        self.stats['evictions'] += 1
        self.stats['operators'][key[0]]['evictions'] += 1

    def get(self, key, compute, measure):
        with self.lock:
            operator = self.stats['operators'].setdefault(
                key[0], dict(calls=0, seconds=0.0, hits=0, shared=0, evictions=0, bytes=0),
            )
            entry = self.entries.get(key)
            if entry is not None:
                self.stats['hits'] += 1
                operator['hits'] += 1
                self.touch(key, entry)
                return entry.value
            future = self.pending.get(key)
            owner = future is None
            if owner:
                self.stats['misses'] += 1
                future = self.pending[key] = Future()
            else:
                self.stats['shared'] += 1
                operator['shared'] += 1
        if not owner:
            return future.result()
        try:
            started = perf_counter()
            value = compute()
            elapsed = perf_counter() - started
            size = max(1, measure(value))
            with self.lock:
                operator['calls'] += 1
                operator['seconds'] += elapsed
                operator['bytes'] += size
                if size <= self.budget:
                    while self.entries and self.used + size > self.budget:
                        self.evict()
                    entry = self.entries[key] = Entry(value, size, elapsed / size)
                    self.touch(key, entry)
                    self.used += size
                    self.stats['peakBytes'] = max(self.stats['peakBytes'], self.used)
                future.set_result(value)
                del self.pending[key]
            return value
        except BaseException as error:
            with self.lock:
                future.set_exception(error)
                del self.pending[key]
            raise
