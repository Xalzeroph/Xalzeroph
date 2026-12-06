import { finite } from './statistics.ts';

export function isoDate(value?: string | number | Date | null): string {
  const date = value ? new Date(value) : new Date();
  return Number.isFinite(date.getTime())
    ? date.toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);
}

export function daysSince(value?: string | null): number {
  const timestamp = Date.parse(value || '');
  return Number.isFinite(timestamp) ? Math.max(0, (Date.now() - timestamp) / 86_400_000) : 3650;
}

export const niceMilestones = Object.freeze([
  1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000,
]);
export const nextMilestone = (value: unknown): number =>
  niceMilestones.find((milestone) => milestone > finite(value)) ||
  Math.ceil(Math.max(1, finite(value)) / 100000 + 1) * 100000;
export const crossedMilestones = (before: unknown, after: unknown): number[] =>
  niceMilestones.filter((milestone) => milestone > finite(before) && milestone <= finite(after));
