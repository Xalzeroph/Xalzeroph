"""Bounded single-flight cache for equivalent rate-distortion probes."""

from collections import OrderedDict
from concurrent.futures import Future
from threading import Lock


class ProbeCache:
    def __init__(self, budget):
        self.budget = budget
        self.used = 0
        self.entries = OrderedDict()
        self.pending = {}
        self.lock = Lock()

    def get(self, key, compute):
        with self.lock:
            if key in self.entries:
                self.entries.move_to_end(key)
                return self.entries[key][0]
            future = self.pending.get(key)
            owner = future is None
            if owner:
                future = self.pending[key] = Future()
        if not owner:
            return future.result()
        try:
            value = compute()
            image, bands = value
            size = image.width * image.height * len(image.getbands()) + sum(b.nbytes for b in bands)
            with self.lock:
                if size <= self.budget:
                    while self.entries and self.used + size > self.budget:
                        _, (_, old_size) = self.entries.popitem(last=False)
                        self.used -= old_size
                    self.entries[key] = (value, size)
                    self.used += size
                future.set_result(value)
                del self.pending[key]
            return value
        except BaseException as error:
            with self.lock:
                future.set_exception(error)
                del self.pending[key]
            raise
