import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

/** Stable serialization for content-addressed build inputs. */
export function canonical(value: unknown): string {
  if (value === undefined) return 'null';
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return (
      '{' +
      Object.keys(record)
        .sort()
        .map((key) => JSON.stringify(key) + ':' + canonical(record[key]))
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(value);
}

export function hash(value: unknown): string {
  return createHash('sha256')
    .update(typeof value === 'string' ? value : canonical(value))
    .digest('hex');
}

export function fnv1a(value: unknown): number {
  let hashValue = 0x811c9dc5;
  for (const byte of Buffer.from(String(value))) {
    hashValue ^= byte;
    hashValue = Math.imul(hashValue, 0x01000193);
  }
  return hashValue >>> 0;
}

export const hashBytes = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex');

/** Hash files without retaining their contents in the build cache. */
export async function hashFile(file: string | URL): Promise<string> {
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return digest.digest('hex');
}
