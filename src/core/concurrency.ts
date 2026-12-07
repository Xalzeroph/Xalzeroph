import { availableParallelism } from 'node:os';

/** Match filesystem work to the runtime's actual I/O worker capacity. */
export function ioConcurrency(): number {
  const configured = Math.trunc(Number(process.env.UV_THREADPOOL_SIZE) || 4);
  return Math.max(1, Math.min(availableParallelism(), configured));
}

/** Preserve input order while admitting work as each active operation completes. */
export async function mapConcurrent<T, R>(
  items: readonly T[],
  operation: (item: T, index: number) => R | Promise<R>,
  concurrency = ioConcurrency(),
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  async function worker(): Promise<void> {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await operation(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(items.length, concurrency) }, worker));
  return results;
}
