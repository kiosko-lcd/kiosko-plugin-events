/**
 * Ticketmaster's Discovery API v2
 * (https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2/),
 * with the user's own free key (5,000 calls a day, 5 a second): concerts,
 * theatre, sport and family shows wherever Ticketmaster sells, with when
 * their tickets go on sale (`sales.public.startDateTime`), what for the
 * alerts. Events around the place (`geoPoint` and `radius`), and an
 * artist's or a show's dates (`keyword`), checked against the event's name
 * and its performers, since the search is loose.
 *
 * Its content belongs to the organisers and Ticketmaster: shown as it comes,
 * credited to Ticketmaster in words (no logo), kept no longer than the
 * plugin needs it (its cache, in RAM), and asked a few times a day.
 */
import type { HttpClient } from '@kiosko/sdk';
import { ticketmasterCategory } from '../categories.ts';
import { isDay } from '../dates.ts';
import { coord, geohash } from '../geo.ts';
import { mentions, norm, plain } from '../text.ts';
import type { Price, RawEvent } from '../types.ts';
import type { AgendaAsk, ArtistAsk, Provider } from './provider.ts';

export const TICKETMASTER_API = 'https://app.ticketmaster.com/discovery/v2';
const IMAGE_HOSTS = ['s1.ticketm.net'];

interface TmImage {
  ratio?: string;
  url?: string;
  width?: number;
  height?: number;
  fallback?: boolean;
}
interface TmEvent {
  id?: string;
  name?: string;
  url?: string;
  images?: TmImage[];
  sales?: { public?: { startDateTime?: string; startTBD?: boolean }; presales?: { startDateTime?: string }[] };
  dates?: {
    start?: { localDate?: string; localTime?: string; dateTime?: string; dateTBD?: boolean; dateTBA?: boolean; timeTBA?: boolean; noSpecificTime?: boolean };
    end?: { localDate?: string };
    timezone?: string;
    status?: { code?: string };
  };
  classifications?: { primary?: boolean; segment?: { name?: string }; genre?: { name?: string }; subGenre?: { name?: string } }[];
  priceRanges?: { min?: number; max?: number; currency?: string }[];
  _embedded?: {
    venues?: { name?: string; city?: { name?: string }; location?: { latitude?: string; longitude?: string }; timezone?: string }[];
    attractions?: { name?: string }[];
  };
}

/** The picture to show: 16:9, not Ticketmaster's stand-in, about 640 wide (enough for a panel, light to download). */
export function pickImage(images: TmImage[] | undefined): string | undefined {
  const ok = (images ?? []).filter((i) => i.url && !i.fallback && (i.ratio === '16_9' || i.ratio === '3_2'));
  if (!ok.length) return undefined;
  const score = (i: TmImage) => (i.ratio === '16_9' ? 0 : 400) + Math.abs((i.width ?? 0) - 1024) + ((i.width ?? 0) < 400 ? 2000 : 0);
  const best = ok.sort((a, b) => score(a) - score(b))[0]!;
  try {
    const u = new URL(best.url!);
    // Ticketmaster's pictures are served over https too.
    u.protocol = 'https:';
    return IMAGE_HOSTS.includes(u.host) ? u.href : undefined;
  } catch {
    return undefined;
  }
}

const iso = (s: string | undefined) => {
  const t = s ? Date.parse(s) : Number.NaN;
  return Number.isFinite(t) ? t : undefined;
};

export function parseTicketmasterEvent(e: TmEvent): RawEvent | undefined {
  const start = e.dates?.start;
  const date = start?.localDate;
  const name = plain(e.name);
  if (!e.id || !name || !isDay(date) || start?.dateTBD || start?.dateTBA) return undefined;
  const venue = e._embedded?.venues?.[0];
  const cls = e.classifications?.find((c) => c.primary) ?? e.classifications?.[0];
  const status = e.dates?.status?.code;
  const time = !start?.timeTBA && !start?.noSpecificTime && /^\d{2}:\d{2}/.test(start?.localTime ?? '') ? start!.localTime!.slice(0, 5) : undefined;
  const range = e.priceRanges?.find((p) => typeof p.min === 'number');
  const price: Price | undefined = range ? { min: range.min!, max: range.max ?? range.min!, ...(range.currency ? { currency: range.currency } : {}) } : undefined;
  const onSaleAt = e.sales?.public?.startTBD ? undefined : iso(e.sales?.public?.startDateTime);
  const presaleAt = Math.min(...(e.sales?.presales ?? []).map((p) => iso(p.startDateTime) ?? Number.POSITIVE_INFINITY));
  const latitude = coord(venue?.location?.latitude, 90);
  const longitude = coord(venue?.location?.longitude, 180);
  const end = e.dates?.end?.localDate;
  const image = pickImage(e.images);
  const performers = (e._embedded?.attractions ?? []).map((a) => plain(a.name)).filter(Boolean);
  const startsAt = time ? iso(start?.dateTime) : undefined;
  return {
    id: e.id,
    provider: 'ticketmaster',
    title: { en: name },
    category: ticketmasterCategory({ segment: cls?.segment?.name, genre: cls?.genre?.name, subGenre: cls?.subGenre?.name, name }),
    date: date!,
    ...(time ? { time } : {}),
    ...(startsAt !== undefined ? { startsAt } : {}),
    ...(isDay(end) && end > date! ? { endDate: end } : {}),
    ...(e.dates?.timezone || venue?.timezone ? { tz: (e.dates?.timezone ?? venue?.timezone)! } : {}),
    ...(venue?.name ? { venue: { en: plain(venue.name) } } : {}),
    ...(venue?.city?.name ? { town: { en: plain(venue.city.name) } } : {}),
    ...(latitude !== undefined && longitude !== undefined ? { latitude, longitude } : {}),
    ...(price ? { price } : {}),
    ...(image ? { image } : {}),
    ...(status === 'cancelled' ? { cancelled: true } : {}),
    ...(status === 'postponed' || status === 'rescheduled' ? { postponed: true } : {}),
    ...(onSaleAt !== undefined ? { onSaleAt } : {}),
    ...(Number.isFinite(presaleAt) && (onSaleAt === undefined || presaleAt < onSaleAt) ? { presaleAt } : {}),
    ...(performers.length ? { performers } : {}),
  };
}

export function parseTicketmasterPage(body: unknown): RawEvent[] {
  const events = ((body as { _embedded?: { events?: TmEvent[] } } | undefined)?._embedded?.events ?? []) as TmEvent[];
  return events.map(parseTicketmasterEvent).filter((e): e is RawEvent => !!e);
}

export interface TmQuery {
  key: string;
  keyword?: string;
  place?: { latitude: number; longitude: number };
  radiusKm?: number;
  from: string;
  to?: string;
  size: number;
}

export function eventsUrl(q: TmQuery): string {
  const u = new URL(`${TICKETMASTER_API}/events.json`);
  u.searchParams.set('apikey', q.key);
  if (q.keyword) u.searchParams.set('keyword', q.keyword);
  if (q.place && q.radiusKm) {
    u.searchParams.set('geoPoint', geohash(q.place));
    u.searchParams.set('radius', String(Math.max(1, Math.round(q.radiusKm))));
    u.searchParams.set('unit', 'km');
  }
  u.searchParams.set('startDateTime', `${q.from}T00:00:00Z`);
  if (q.to) u.searchParams.set('endDateTime', `${q.to}T23:59:59Z`);
  u.searchParams.set('size', String(q.size));
  u.searchParams.set('sort', 'date,asc');
  // The event's own language, as the venue publishes it.
  u.searchParams.set('locale', '*');
  return u.href;
}

/** An error without the key in it, whatever the error says. */
export function withoutKey(err: unknown, key: string | undefined): Error {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  const clean = key ? msg.split(key).join('…') : msg;
  return new Error(status === 401 ? 'Ticketmaster refused the key (401): check it in the source’s options' : clean);
}

/** Whether a Ticketmaster event is a date of `name`: in its name or among its performers. */
export const isDateOf = (e: RawEvent, name: string) => mentions(e.title.en, name) || (e.performers ?? []).some((p) => norm(p) === norm(name) || mentions(p, name));

export const ticketmaster: Provider = {
  id: 'ticketmaster',
  credit: 'Ticketmaster',
  short: 'Ticketmaster',
  hosts: ['app.ticketmaster.com', ...IMAGE_HOSTS],
  imageHosts: IMAGE_HOSTS,
  needsKey: true,
  agendaMs: 6 * 3600_000,
  // Wherever it sells; it answers with nothing where it doesn't.
  covers: () => true,
  async agenda(http: HttpClient, ask: AgendaAsk): Promise<RawEvent[]> {
    if (!ask.key) return [];
    try {
      const { data } = await http.json<unknown>(eventsUrl({ key: ask.key, place: ask.place, radiusKm: ask.radiusKm, from: ask.from, to: ask.to, size: 200 }), { noCache: true, ...(ask.signal ? { signal: ask.signal } : {}) });
      return parseTicketmasterPage(data);
    } catch (err) {
      throw withoutKey(err, ask.key);
    }
  },
  async artist(http: HttpClient, ask: ArtistAsk): Promise<RawEvent[]> {
    if (!ask.key) return [];
    try {
      const { data } = await http.json<unknown>(eventsUrl({ key: ask.key, keyword: ask.name, ...(ask.place && ask.radiusKm ? { place: ask.place, radiusKm: ask.radiusKm } : {}), from: ask.from, size: 50 }), { noCache: true, ...(ask.signal ? { signal: ask.signal } : {}) });
      return parseTicketmasterPage(data).filter((e) => isDateOf(e, ask.name));
    } catch (err) {
      throw withoutKey(err, ask.key);
    }
  },
};
