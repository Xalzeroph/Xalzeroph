import type { readFile } from 'node:fs/promises';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type FileReader = { readFile: typeof readFile };
type FilePath = string | URL;

export function parseHistory(text: unknown, strict = false): unknown[] {
  return String(text || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line) as unknown;
      } catch (error) {
        if (strict) throw error;
        return null;
      }
    })
    .filter(Boolean);
}

export async function readJson<T = Record<string, unknown>>(
  fs: FileReader,
  file: FilePath,
  fallback = {} as T,
): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

export async function readText(fs: FileReader, file: FilePath, fallback = ''): Promise<string> {
  try {
    return await fs.readFile(file, 'utf8');
  } catch {
    return fallback;
  }
}

/** Compare existing bytes without allocating a second complete artifact. */
async function matchesFile(file: FilePath, bytes: Buffer): Promise<boolean> {
  try {
    if ((await fs.stat(file)).size !== bytes.length) return false;
    let offset = 0;
    for await (const chunk of createReadStream(file)) {
      if (!chunk.equals(bytes.subarray(offset, offset + chunk.length))) return false;
      offset += chunk.length;
    }
    return offset === bytes.length;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

/** Publish only complete files, with the temporary file on the same filesystem. */
async function replaceFile(file: FilePath, populate: (temporary: string) => Promise<void>) {
  const target = typeof file === 'string' ? file : fileURLToPath(file);
  const temporary = path.join(path.dirname(target), '.profile-write-' + randomUUID() + '.tmp');
  try {
    await populate(temporary);
    await fs.rename(temporary, target);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

export function writeAtomic(file: FilePath, content: string | Uint8Array): Promise<void> {
  return replaceFile(file, (temporary) => fs.writeFile(temporary, content));
}

export function copyAtomic(source: FilePath, destination: FilePath): Promise<void> {
  return replaceFile(destination, (temporary) => fs.copyFile(source, temporary));
}

/** Preserve unchanged outputs and compare large artifacts without copying them. */
export async function writeIfChanged(file: FilePath, content: string | Uint8Array): Promise<void> {
  const bytes =
    typeof content === 'string'
      ? Buffer.from(content, 'utf8')
      : Buffer.from(content.buffer, content.byteOffset, content.byteLength);
  if (!(await matchesFile(file, bytes))) await writeAtomic(file, bytes);
}

export function writeJson(file: FilePath, value: unknown): Promise<void> {
  return writeIfChanged(file, JSON.stringify(value, null, 2) + '\n');
}
