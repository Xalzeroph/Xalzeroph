"""Cooperative source registration and encoding on one bounded worker pool."""

from collections import deque
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from heapq import heapify, heappop


def run_pipeline(sources, encode, workers, memory_budget):
    """Advance independent source iterators and encode ready requests."""
    plans = list(sources)
    priority = list(range(len(plans)))
    footprint = [(size, rank) for rank, (size, _) in enumerate(plans)]
    heapify(footprint)
    waiting = set(priority)
    resumable = deque()
    ready = deque()
    running = {}
    reserved = 0
    active = {}

    def admit():
        # Keep the cost-ordered critical path first, but backfill smaller
        # independent sources if the head cannot fit the available memory.
        while priority and priority[0] not in waiting:
            heappop(priority)
        while footprint and footprint[0][1] not in waiting:
            heappop(footprint)
        if not priority:
            return None
        rank = priority[0]
        if active and reserved + plans[rank][0] > memory_budget:
            size, rank = footprint[0]
            if reserved + size > memory_budget:
                return None
        waiting.remove(rank)
        return plans[rank]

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
                elif waiting:
                    plan = admit()
                    if plan is None:
                        break
                    size, source = plan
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
