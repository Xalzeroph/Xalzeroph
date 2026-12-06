"""Cooperative source registration and encoding on one bounded worker pool."""

from collections import deque
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait


def run_pipeline(sources, encode, workers, memory_budget):
    """Advance independent source iterators and encode ready requests."""
    waiting = deque(sources)
    resumable = deque()
    ready = deque()
    running = {}
    reserved = 0
    active = {}

    def retire(source):
        nonlocal reserved
        size, remaining, finished = active[source]
        if finished and remaining == 0:
            reserved -= size
            del active[source]

    with ThreadPoolExecutor(max_workers=workers) as pool:
        while waiting or running or resumable or ready:
            while len(running) < workers:
                if ready:
                    source, item = ready.popleft()
                    future = pool.submit(encode, item)
                    running[future] = (source, True)
                elif resumable:
                    source = resumable.popleft()
                    future = pool.submit(next, source, None)
                    running[future] = (source, False)
                elif waiting and (not active or reserved + waiting[0][0] <= memory_budget):
                    size, source = waiting.popleft()
                    active[source] = [size, 0, False]
                    reserved += size
                    future = pool.submit(next, source, None)
                    running[future] = (source, False)
                else:
                    break
            if not running:
                break
            done, _ = wait(running, return_when=FIRST_COMPLETED)
            for future in done:
                source, encoding = running.pop(future)
                result = future.result()
                if encoding:
                    active[source][1] -= 1
                    retire(source)
                    yield result
                elif result is None:
                    active[source][2] = True
                    retire(source)
                else:
                    active[source][1] += 1
                    ready.append((source, result))
                    resumable.append(source)
