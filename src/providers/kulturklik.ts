/**
 * Kulturklik, the Basque Government's cultural agenda, through Open Data
 * Euskadi's API of cultural events (https://api.euskadi.eus/culture/events,
 * documented at https://opendata.euskadi.eus/api-culture/?api=culture_events),
 * under CC BY 4.0. It gathers the agendas of the Basque Government, the three
 * provincial councils and the three capitals' city councils: concerts,
 * theatre, dance, exhibitions, festivals, plans for children… in Araba,
 * Bizkaia, Gipuzkoa, Navarre and Iparralde, with no key. Every text comes in
 * Spanish and Basque.
 *
 * `events/upcoming` lists what has not ended yet, ordered by its last day;
 * the agenda asks it by province (those the user's circle reaches) and, when
 * the user looks for a few kinds of event, by type, a hundred at a time,
 * until it passes the last day wanted.
 */
import type { HttpClient } from '@kiosko/sdk';
import { KULTURKLIK_TYPES, kulturklikCategory } from '../categories.ts';
import { isDay } from '../dates.ts';
import { coord, reaches, type Bounds } from '../geo.ts';
import { cancellation, mentions, parsePrice, parseTime, plain } from '../text.ts';
import type { RawEvent, Texts } from '../types.ts';
import type { AgendaAsk, ArtistAsk, Provider } from './provider.ts';

export const KULTURKLIK_API = 'https://api.euskadi.eus/culture/events/v1.0';

/** The provinces Kulturklik covers (its `/provinces`), roughly. */
export const PROVINCES: { code: number; name: string; bounds: Bounds }[] = [
  { code: 48, name: 'Bizkaia', bounds: [42.98, -3.46, 43.46, -2.41] },
  { code: 20, name: 'Gipuzkoa', bounds: [42.89, -2.61, 43.4, -1.72] },
  { code: 1, name: 'Araba/Álava', bounds: [42.47, -3.29, 43.22, -2.23] },
  { code: 31, name: 'Navarra', bounds: [41.9, -2.5, 43.32, -0.72] },
  { code: -3, name: 'Iparralde', bounds: [42.95, -1.8, 43.6, -0.75] },
];

/** A hundred events a page; at most this many pages per question (the busiest fortnight in Bizkaia is about five). */
export const PAGE = 100;
export const MAX_PAGES = 6;
/** Asking for this many kinds or fewer, one question per kind; more, one for all. */
const BY_TYPE_UP_TO = 4;

interface KkEvent {
  id?: string;
  type?: number;
  nameEs?: string;
  nameEu?: string;
  startDate?: string;
  endDate?: string;
  openingHoursEs?: string;
  openingHoursEu?: string;
  priceEs?: string;
  priceEu?: string;
  establishmentEs?: string;
  establishmentEu?: string;
  placeEs?: string;
  placeEu?: string;
  municipalityEs?: string;
  municipalityEu?: string;
  municipalityLatitude?: string;
  municipalityLongitude?: string;
  provinceNoraCode?: string;
  images?: { imageUrl?: string }[];
}

interface KkPage {
  totalItems?: number;
  totalPages?: number;
  currentPage?: number;
  items?: KkEvent[];
}

const day = (s: string | undefined) => (s && isDay(s.slice(0, 10)) ? s.slice(0, 10) : undefined);

const texts = (es: string | undefined, eu: string | undefined): Texts | undefined => {
  const a = plain(es);
  const b = plain(eu);
  if (!a && !b) return undefined;
  return { ...(a ? { es: a } : {}), ...(b ? { eu: b } : {}) };
};

export function imageHostOk(url: string | undefined, hosts: string[]): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && hosts.includes(u.host) ? u.href : undefined;
  } catch {
    return undefined;
  }
}

const IMAGE_HOSTS = ['opendata.euskadi.eus'];

/** One of Kulturklik's events in the plugin's shape; undefined when it lacks a day or a name. */
export function parseKulturklikEvent(e: KkEvent): RawEvent | undefined {
  const date = day(e.startDate);
  if (!e.id || !date) return undefined;
  const es = cancellation(plain(e.nameEs));
  const eu = cancellation(plain(e.nameEu));
  const title = texts(es.title, eu.title);
  if (!title) return undefined;
  const end = day(e.endDate);
  const time = parseTime(e.openingHoursEs) ?? parseTime(e.openingHoursEu);
  const venue = texts(e.establishmentEs ?? e.placeEs, e.establishmentEu ?? e.placeEu);
  const town = texts(e.municipalityEs, e.municipalityEu);
  const latitude = coord(e.municipalityLatitude, 90);
  const longitude = coord(e.municipalityLongitude, 180);
  const price = parsePrice(e.priceEs) ?? parsePrice(e.priceEu);
  const image = imageHostOk(e.images?.find((i) => i.imageUrl)?.imageUrl, IMAGE_HOSTS);
  return {
    id: String(e.id),
    provider: 'kulturklik',
    title,
    category: kulturklikCategory(Number(e.type)),
    date,
    ...(time ? { time } : {}),
    ...(end && end > date ? { endDate: end } : {}),
    tz: e.provinceNoraCode === '-3' ? 'Europe/Paris' : 'Europe/Madrid',
    ...(venue ? { venue } : {}),
    ...(town ? { town } : {}),
    ...(latitude !== undefined && longitude !== undefined ? { latitude, longitude } : {}),
    ...(price ? { price } : {}),
    ...(image ? { image } : {}),
    ...(es.cancelled || eu.cancelled ? { cancelled: true } : {}),
    ...(es.postponed || eu.postponed ? { postponed: true } : {}),
  };
}

/** A page of `events/upcoming` (or `/events` searches) in the plugin's shape. */
export function parseKulturklikPage(body: unknown): { events: RawEvent[]; lastDay?: string; pages: number; page: number } {
  const p = (body ?? {}) as KkPage;
  const items = Array.isArray(p.items) ? p.items : [];
  const events = items.map(parseKulturklikEvent).filter((e): e is RawEvent => !!e);
  const lastDay = day(items[items.length - 1]?.endDate) ?? day(items[items.length - 1]?.startDate);
  return { events, ...(lastDay ? { lastDay } : {}), pages: Number(p.totalPages) || 0, page: Number(p.currentPage) || 1 };
}

export function upcomingUrl(q: { province?: number; type?: number; name?: string; page: number; size?: number }): string {
  const u = new URL(`${KULTURKLIK_API}/events/upcoming`);
  if (q.province !== undefined) u.searchParams.set('provinceNoraCode', String(q.province));
  if (q.type !== undefined) u.searchParams.set('type', String(q.type));
  if (q.name) u.searchParams.set('name', q.name);
  u.searchParams.set('_elements', String(q.size ?? PAGE));
  u.searchParams.set('_page', String(q.page));
  return u.href;
}

/** The provinces a circle reaches. */
export const provincesFor = (place: { latitude: number; longitude: number }, radiusKm: number) => PROVINCES.filter((p) => reaches(place, radiusKm, p.bounds));

async function pages(http: HttpClient, q: { province: number; type?: number }, to: string, signal?: AbortSignal): Promise<RawEvent[]> {
  const out: RawEvent[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data } = await http.json<unknown>(upcomingUrl({ ...q, page }), signal ? { signal } : {});
    const got = parseKulturklikPage(data);
    out.push(...got.events);
    // Ordered by their last day: once a page ends past the last day wanted, the rest end later still.
    if (!got.lastDay || got.lastDay > to || page >= got.pages) break;
  }
  return out;
}

export const kulturklik: Provider = {
  id: 'kulturklik',
  credit: 'Kulturklik · Open Data Euskadi',
  short: 'Kulturklik',
  hosts: ['api.euskadi.eus', ...IMAGE_HOSTS],
  imageHosts: IMAGE_HOSTS,
  agendaMs: 12 * 3600_000,
  covers: (place, radiusKm) => provincesFor(place, radiusKm).length > 0,
  async agenda(http: HttpClient, ask: AgendaAsk): Promise<RawEvent[]> {
    const types = [...new Set(ask.categories.flatMap((c) => KULTURKLIK_TYPES[c]))];
    const byType = ask.categories.length > 0 && types.length <= BY_TYPE_UP_TO;
    const out: RawEvent[] = [];
    for (const p of provincesFor(ask.place, ask.radiusKm)) {
      if (byType) for (const type of types) out.push(...(await pages(http, { province: p.code, type }, ask.to, ask.signal)));
      else out.push(...(await pages(http, { province: p.code }, ask.to, ask.signal)));
    }
    return out.filter((e) => e.date <= ask.to && (e.endDate ?? e.date) >= ask.from);
  },
  async artist(http: HttpClient, ask: ArtistAsk): Promise<RawEvent[]> {
    const { data } = await http.json<unknown>(upcomingUrl({ name: ask.name, page: 1, size: 50 }), ask.signal ? { signal: ask.signal } : {});
    // Its search is by part of the name: keep the ones that name the artist in whole words.
    return parseKulturklikPage(data).events.filter((e) => (e.endDate ?? e.date) >= ask.from && (mentions(e.title.es, ask.name) || mentions(e.title.eu, ask.name)));
  },
};
