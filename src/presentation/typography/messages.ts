import { readFileSync } from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { hash } from '../../core/hash.ts';
import locales from '../locales.json' with { type: 'json' };

const catalog = new Map(locales.map(locale => [locale.locale, locale]));
type Message = string | Partial<Record<Intl.LDMLPluralRule, string>>;
const translations = new Map<string, Record<string, Message>>();
export type MessageRead = readonly [locale: string, key: string];
const reads = new AsyncLocalStorage<Map<string, MessageRead>>();
const pluralRules = new Map<string, Intl.PluralRules>();
function translation(locale: string) {
  let entry = translations.get(locale);
  if (!entry) {
    const raw = readFileSync(new URL('../messages/' + locale + '.json', import.meta.url), 'utf8');
    entry = JSON.parse(raw) as Record<string, Message>;
    translations.set(locale, entry);
  }
  return entry;
}
export const localeTag = (locale: string): string => catalog.get(locale)!.tag;
export const localeDirection = (locale: string): string => catalog.get(locale)!.direction;
export const localeIdentity = (locale: string): string =>
  hash([locale, localeTag(locale), localeDirection(locale)]);

// Record actual reads, including asynchronous renderers. Each receipt is
// independent of catalog order and unrelated translations.
export async function captureMessages<T>(render: () => T | Promise<T>) {
  const dependencies = new Map<string, MessageRead>();
  const value = await reads.run(dependencies, render);
  return { value, dependencies: [...dependencies.values()].sort(
    (a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]),
  ) };
}
export const messageDependencyFingerprint = (dependencies: readonly MessageRead[]): string =>
  hash(dependencies.map(([locale, key]) => [localeIdentity(locale), key, translation(locale)[key]]));
export function msg(locale: string, key: string, params?: Readonly<Record<string, unknown>>): string {
  const dependencies = reads.getStore();
  if (dependencies) dependencies.set(JSON.stringify([locale, key]), [locale, key]);
  const entry = translation(locale)[key];
  if (entry === undefined) throw Error('Unknown message ' + locale + ':' + key);
  let value: string;
  if (typeof entry === 'string') value = entry;
  else {
    let rule = pluralRules.get(locale);
    if (!rule) {
      rule = new Intl.PluralRules(localeTag(locale));
      pluralRules.set(locale, rule);
    }
    value = entry[rule.select(Number(params?.count))] ?? entry.other!;
  }
  return params ? value.replace(/\{([\w-]+)\}/g, (_, name: string) => String(params[name])) : value;
}
const weekdayCache = new Map<string, readonly string[]>();
export function weekdays(locale: string, width: 'short' | 'narrow'): readonly string[] {
  const key = locale + ':' + width;
  let days = weekdayCache.get(key);
  if (!days) {
    const format = new Intl.DateTimeFormat(localeTag(locale), { weekday: width, timeZone: 'UTC' });
    days = Array.from({ length: 7 }, (_, i) => format.format(new Date(Date.UTC(2024, 0, 1 + i))));
    weekdayCache.set(key, days);
  }
  return days;
}
