import type { readFile } from 'node:fs/promises';

type FileReader = { readFile: typeof readFile };
type FilePath = string | URL;

export function parseHistory(text: unknown): unknown[] {
  return String(text || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line) as unknown;
      } catch {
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
