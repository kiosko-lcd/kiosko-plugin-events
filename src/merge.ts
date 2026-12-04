/**
 * From the providers' events to the agenda the widgets paint: each text in
 * the language chosen, the start as an instant, the distance from the
 * place, the name of the user's list it is a date of, and the same event
 * listed by two sources merged into one.
 *
 * Two sources write the same concert differently ("The last hidden fox + No
 * Soy París" at "Cotton Club", "No Soy París" at "Cotton Club Bilbao"), so
 * the same event is: listed by different sources, on the same day, at about
 * the same time when both give one, sharing most of the words that tell its
 * title apart (two of them at least, or one and the venue's words), and at
 * the same venue or in the same town.
 */
import { instantOf } from './dates.ts';
import { km, type Point } from './geo.ts';
import { PRIORITY } from './providers/index.ts';
import { isDateOf } from './providers/ticketmaster.ts';
import { mentions, norm, overlap, words } from './text.ts';
import type { AgendaEvent, RawEvent, Texts } from './types.ts';

export type TextLanguage = 'auto' | 'es' | 'eu';

/** Basque when the user asks for it (or Kiosko speaks it); Spanish otherwise, the language every source here has. */
export const languageFor = (option: TextLanguage, locale: string): 'es' | 'eu' => (option === 'auto' ? (locale.toLowerCase().startsWith('eu') ? 'eu' : 'es') : option);

export const pick = (t: Texts | undefined, lang: 'es' | 'eu'): string | undefined => (lang === 'eu' ? (t?.eu ?? t?.es ?? t?.en) : (t?.es ?? t?.en ?? t?.eu));

/** The name of `names` an event is a date of, if any. */
export function followsOf(e: RawEvent, names: string[]): string | undefined {
  return names.find((n) => (e.provider === 'ticketmaster' ? isDateOf(e, n) : mentions(e.title.es, n) || mentions(e.title.eu, n) || mentions(e.title.en, n)));
}

export function toAgenda(e: RawEvent, o: { lang: 'es' | 'eu'; place?: Point; names: string[] }): AgendaEvent {
  const title = pick(e.title, o.lang) ?? '';
  const venue = pick(e.venue, o.lang);
  const town = pick(e.town, o.lang);
  const follows = followsOf(e, o.names);
  const start = e.startsAt ?? instantOf(e.date, e.time, e.tz);
  const dist = o.place && e.latitude !== undefined && e.longitude !== undefined ? km(o.place, { latitude: e.latitude, longitude: e.longitude }) : undefined;
  return {
    key: `${e.provider}:${e.id}`,
    title,
    category: e.category,
    date: e.date,
    ...(e.time ? { time: e.time } : {}),
    start,
    timed: !!e.time,
    ...(e.endDate ? { endDate: e.endDate } : {}),
    ...(venue ? { venue } : {}),
    ...(town ? { town } : {}),
    ...(dist !== undefined ? { km: Math.round(dist * 10) / 10 } : {}),
    ...(e.price ? { price: e.price } : {}),
    ...(e.image ? { image: e.image } : {}),
    sources: [e.provider],
    ...(e.cancelled ? { cancelled: true } : {}),
    ...(e.postponed ? { postponed: true } : {}),
    ...(e.onSaleAt !== undefined ? { onSaleAt: e.onSaleAt } : {}),
    ...(e.presaleAt !== undefined ? { presaleAt: e.presaleAt } : {}),
    ...(follows ? { follows } : {}),
  };
}

interface Cand {
  e: AgendaEvent;
  title: string[];
  venue: string[];
  town: string;
}

const MIN = 60_000;

/** Whether `a` and `b` (of different sources) are the same event. */
export function same(a: Cand, b: Cand): boolean {
  if (a.e.date !== b.e.date) return false;
  if (a.e.sources.some((s) => b.e.sources.includes(s))) return false;
  if (a.e.timed && b.e.timed && Math.abs(a.e.start - b.e.start) > 90 * MIN) return false;
  const shared = a.title.filter((w) => b.title.includes(w)).length;
  if (overlap(a.title, b.title) < 0.6) return false;
  const venueMatch = overlap(a.venue, b.venue) >= 0.5;
  if (shared < 2 && !venueMatch) return false;
  const near = a.e.km !== undefined && b.e.km !== undefined && Math.abs(a.e.km - b.e.km) <= 3;
  return venueMatch || (!!a.town && a.town === b.town) || ((!a.venue.length || !b.venue.length) && near);
}

/** `b`'s facts where `a` has none: the time, the price, a picture, when tickets go on sale. */
function fill(a: AgendaEvent, b: AgendaEvent): AgendaEvent {
  const out: AgendaEvent = { ...a, sources: [...a.sources, ...b.sources.filter((s) => !a.sources.includes(s))] };
  if (!a.timed && b.timed) {
    out.time = b.time!;
    out.start = b.start;
    out.timed = true;
  }
  if (!a.price && b.price) out.price = b.price;
  if (!a.image && b.image) out.image = b.image;
  if (!a.venue && b.venue) out.venue = b.venue;
  if (!a.town && b.town) out.town = b.town;
  if (a.km === undefined && b.km !== undefined) out.km = b.km;
  if (a.onSaleAt === undefined && b.onSaleAt !== undefined) out.onSaleAt = b.onSaleAt;
  if (a.presaleAt === undefined && b.presaleAt !== undefined) out.presaleAt = b.presaleAt;
  if (!a.follows && b.follows) out.follows = b.follows;
  if (b.cancelled) out.cancelled = true;
  return out;
}

/** The events with the same one of several sources merged into one, the most trusted source's words first. */
export function dedupe(events: AgendaEvent[]): AgendaEvent[] {
  const rank = (e: AgendaEvent) => PRIORITY.indexOf(e.sources[0]!);
  const byDay = new Map<string, Cand[]>();
  const seen = new Set<string>();
  for (const e of [...events].sort((a, b) => rank(a) - rank(b))) {
    if (seen.has(e.key)) continue;
    seen.add(e.key);
    const c: Cand = { e, title: words(e.title), venue: words(e.venue), town: norm(e.town) };
    const day = byDay.get(e.date) ?? [];
    const twin = day.find((d) => same(d, c));
    if (twin) {
      twin.e = fill(twin.e, e);
      // What the merged one is known by grows, so a third source finds it too.
      twin.venue = [...new Set([...twin.venue, ...c.venue])];
    } else day.push(c);
    byDay.set(e.date, day);
  }
  return [...byDay.values()].flat().map((c) => c.e);
}

/** Soonest first; the same moment, by title. */
export const byStart = (a: AgendaEvent, b: AgendaEvent) => a.start - b.start || a.title.localeCompare(b.title);
