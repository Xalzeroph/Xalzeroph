export function unique<T>(values: readonly T[] | null | undefined): T[] {
  return [...new Set((values || []).filter(Boolean))];
}

export const words = (value: unknown): string[] =>
  unique(
    String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9+.#-]+/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length >= 3),
  );
