/**
 * Days and times. The sources give a venue's local day ("2026-12-12") and,
 * often, a local time ("20:00"); the panel counts from epoch milliseconds.
 * Days are compared as YYYY-MM-DD strings in the machine's own time zone
 * (where the user is), and an event's day is written from its string, so it
 * never moves a day whatever the time zones involved.
 */
import { dateFormat } from './intl.ts';

const DAY = 86_400_000;

const pad = (n: number) => String(n).padStart(2, '0');

/** The local day of `at` on this machine, YYYY-MM-DD. */
export function dayOf(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** `day` plus `n` days, YYYY-MM-DD. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Days from `a` to `b` (both YYYY-MM-DD). */
export function daysBetween(a: string, b: string): number {
  const at = (s: string) => {
    const [y, m, d] = s.split('-').map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((at(b) - at(a)) / DAY);
}

/** Day of the week of a YYYY-MM-DD, 0 = Sunday. */
export function weekday(day: string): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** How far a time zone is ahead of UTC at `at` (ms). */
function offsetOf(at: number, tz: string): number {
  const parts = dateFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(at));
  const v = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'), v('second')) - Math.floor(at / 1000) * 1000;
}

/**
 * The instant of a local day and time in a time zone ("2026-12-12", "20:00",
 * "Europe/Madrid"), midnight without a time. Without a zone, the machine's.
 */
export function instantOf(day: string, time: string | undefined, tz?: string): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const [hh, mm] = (time ?? '00:00').split(':').map(Number) as [number, number];
  if (!tz) return new Date(y, m - 1, d, hh, mm).getTime();
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  try {
    const first = guess - offsetOf(guess, tz);
    return guess - offsetOf(first, tz);
  } catch {
    return new Date(y, m - 1, d, hh, mm).getTime();
  }
}

/**
 * The local day and time of an instant in a time zone: 19:00 UTC on 9
 * December is "2026-12-09" at "20:00" in Europe/Madrid. For the sources that
 * give instants (an iCalendar's `...Z`) where the plugin keeps the venue's
 * day and time.
 */
export function localIn(at: number, tz: string): { day: string; time: string } {
  const parts = dateFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(at));
  const v = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return { day: `${v('year')}-${v('month')}-${v('day')}`, time: `${v('hour')}:${v('minute')}` };
}

/** Whether a string is a day the plugin can use (YYYY-MM-DD). */
export const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/**
 * The weekend `now` is in or comes next: Friday to Sunday. From Monday to
 * Thursday, the coming one; on Friday, Saturday or Sunday, this one.
 */
export function weekendOf(now: number): { from: string; to: string } {
  const today = dayOf(now);
  const wd = weekday(today);
  const toFriday = wd === 0 ? -2 : wd === 6 ? -1 : 5 - wd;
  const friday = addDays(today, toFriday);
  return { from: friday, to: addDays(friday, 2) };
}

/** A day as the panel writes it: "Sat 12 Dec", "sáb, 12 dic", "12月12日 周六". */
export function dayLabel(day: string, locale: string, o: { weekday?: boolean; month?: boolean } = {}): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const at = new Date(Date.UTC(y, m - 1, d, 12));
  const opts: Intl.DateTimeFormatOptions = { timeZone: 'UTC', day: 'numeric', ...(o.month !== false ? { month: 'short' } : {}), ...(o.weekday !== false ? { weekday: 'short' } : {}) };
  try {
    return dateFormat(locale, opts).format(at).replace(/\.(?=\s|,|$)/g, '');
  } catch {
    return dateFormat('en', opts).format(at);
  }
}

/** The short name of the day of the week: "Sat", "sáb", "周六". */
export function weekdayLabel(day: string, locale: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const at = new Date(Date.UTC(y, m - 1, d, 12));
  try {
    return dateFormat(locale, { timeZone: 'UTC', weekday: 'short' }).format(at).replace(/\.$/, '');
  } catch {
    return dateFormat('en', { timeZone: 'UTC', weekday: 'short' }).format(at);
  }
}

/** "Fri, Dec 4 – Sun, Dec 6", "vie, 4 – dom, 6 dic": two days as the language writes a range. */
export function dayRange(from: string, to: string, locale: string): string {
  const utc = (day: string) => {
    const [y, m, d] = day.split('-').map(Number) as [number, number, number];
    return new Date(Date.UTC(y, m - 1, d, 12));
  };
  const opts: Intl.DateTimeFormatOptions = { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' };
  try {
    return dateFormat(locale, opts).formatRange(utc(from), utc(to)).replace(/\.(?=\s|,|$)/g, '');
  } catch {
    return `${dayLabel(from, locale)} – ${dayLabel(to, locale)}`;
  }
}
