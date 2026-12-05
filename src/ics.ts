/**
 * Just enough iCalendar (RFC 5545) for the agendas that publish their events
 * as feeds (the Ayuntamiento de Murcia's, today): each VEVENT's properties,
 * with folded lines joined and texts unescaped, and its times as instants and
 * as the venue's day and time. No recurrence rules: the agendas here list
 * each date as an event of its own.
 */
import { instantOf, isDay, localIn } from './dates.ts';

export interface IcsProp {
  value: string;
  /** Its parameters (`TZID`, `VALUE`…), names in upper case. */
  params: Record<string, string>;
}

/** An event's properties by name (upper case); the first of a repeated one. */
export type IcsEvent = Record<string, IcsProp | undefined>;

/** The lines of a calendar, folded ones joined: a line that starts with a space or a tab goes on from the one before (§3.1). */
export function unfold(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
}

/** A TEXT value as it was written: `\,` `\;` `\n` `\\` (§3.3.11). */
export const unescapeText = (s: string): string => s.replace(/\\([\\;,nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));

/** `NAME;PARAM=VALUE;…:value`, parameters quoted or not (a quoted one may hold a colon). */
export function contentLine(line: string): { name: string; prop: IcsProp } | undefined {
  const head = /^([A-Za-z0-9-]+)/.exec(line);
  if (!head) return undefined;
  const params: Record<string, string> = {};
  let i = head[1]!.length;
  while (line[i] === ';') {
    const p = /^;([A-Za-z0-9-]+)=("[^"]*"|[^";:]*)/.exec(line.slice(i));
    if (!p) return undefined;
    params[p[1]!.toUpperCase()] = p[2]!.replace(/^"|"$/g, '');
    i += p[0].length;
  }
  if (line[i] !== ':') return undefined;
  return { name: head[1]!.toUpperCase(), prop: { value: line.slice(i + 1), params } };
}

/** The events of a calendar; undefined when the text isn't one (an error page served as 200). */
export function parseCalendar(text: string): IcsEvent[] | undefined {
  const lines = unfold(text);
  if (!lines.some((l) => /^BEGIN:VCALENDAR\s*$/i.test(l))) return undefined;
  const out: IcsEvent[] = [];
  let ev: IcsEvent | null = null;
  // Components inside an event (an alarm) are skipped whole.
  let inner = 0;
  for (const line of lines) {
    const c = contentLine(line);
    if (!c) continue;
    const v = c.prop.value.trim().toUpperCase();
    if (c.name === 'BEGIN') {
      if (v === 'VEVENT' && !ev) ev = {};
      else if (ev) inner++;
    } else if (c.name === 'END') {
      if (ev && inner) inner--;
      else if (ev && v === 'VEVENT') {
        out.push(ev);
        ev = null;
      }
    } else if (ev && !inner && !ev[c.name]) ev[c.name] = c.prop;
  }
  return out;
}

export interface IcsTime {
  /** The day, YYYY-MM-DD, in the time zone asked for. */
  day: string;
  /** HH:MM there; none for a whole day (`VALUE=DATE`). */
  time?: string;
  /** The instant (a whole day's: its midnight there). */
  at: number;
}

/**
 * DTSTART or DTEND in `tz`'s day and time: in UTC (`20261209T190000Z`), in a
 * zone of its own (`TZID=Europe/Madrid`), floating (taken as `tz`'s), or a
 * whole day (`VALUE=DATE`, `20261209`). Undefined when it isn't one.
 */
export function icsTime(p: IcsProp | undefined, tz: string): IcsTime | undefined {
  const s = p?.value.trim() ?? '';
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(s);
  if (!m) return undefined;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  const [mo, d] = [Number(m[2]), Number(m[3])];
  if (!isDay(day) || mo < 1 || mo > 12 || d < 1 || d > 31) return undefined;
  if (m[4] === undefined || p?.params.VALUE?.toUpperCase() === 'DATE') return { day, at: instantOf(day, undefined, tz) };
  const [h, min] = [Number(m[4]), Number(m[5])];
  if (h > 23 || min > 59) return undefined;
  const time = `${m[4]}:${m[5]}`;
  const at = m[7] ? Date.UTC(Number(m[1]), mo - 1, d, h, min, Number(m[6] ?? 0)) : instantOf(day, time, p?.params.TZID || tz);
  return Number.isFinite(at) ? { ...localIn(at, tz), at } : undefined;
}
