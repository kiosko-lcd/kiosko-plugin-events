/**
 * Euskadi's tourism agenda (Agenda turística de Euskadi), from Open Data
 * Euskadi under CC BY 4.0: the fiestas, traditions and big gatherings of the
 * Basque Country (Santa Águeda, Olentzero, the carnivals, the Itzulia, a
 * town's fiestas), months ahead, with where they are. One file for all of it
 * (agenda.json, about 800 kB, renewed daily): asked once a day, and only
 * downloaded again when it changed (If-Modified-Since).
 */
import { HttpError, type HttpClient } from '@kiosko/sdk';
import { tourismCategory } from '../categories.ts';
import { coord, reaches, type Bounds } from '../geo.ts';
import { parsePrice, parseTime, plain } from '../text.ts';
import type { RawEvent } from '../types.ts';
import type { AgendaAsk, Provider } from './provider.ts';

export const TOURISM_AGENDA = 'https://opendata.euskadi.eus/contenidos/ds_eventos/eventos_turisticos/opendata/agenda.json';

/** Araba, Bizkaia and Gipuzkoa, roughly. */
const EUSKADI: Bounds = [42.47, -3.46, 43.46, -1.72];

interface TourismEvent {
  documentName?: string;
  eventStartDate?: string;
  eventEndDate?: string;
  eventTimeTable?: string;
  eventPrice?: string;
  latwgs84?: string;
  lonwgs84?: string;
  municipality?: string;
  municipalitycode?: string;
  territory?: string;
  physicalUrl?: string;
  friendlyUrl?: string;
}

/** "06/07/2026" → "2026-07-06". */
const dmy = (s: string | undefined) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((s ?? '').trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : undefined;
};

export function parseTourismEvent(e: TourismEvent): RawEvent | undefined {
  const title = plain(e.documentName);
  const date = dmy(e.eventStartDate);
  const id = /\/evento\/(\d+)_/.exec(e.physicalUrl ?? '')?.[1] ?? /\/agenda\/([^/]+)\//.exec(e.friendlyUrl ?? '')?.[1];
  if (!title || !date || !id) return undefined;
  const end = dmy(e.eventEndDate);
  const latitude = coord(e.latwgs84, 90);
  const longitude = coord(e.lonwgs84, 180);
  // Several towns ("Hernani Lasarte-Oria Donostia / San Sebastián Urnieta"): their province says it better.
  const several = (e.municipalitycode ?? '').trim().split(/\s+/).filter(Boolean).length > 1;
  const town = plain(several ? e.territory : e.municipality) || plain(e.territory);
  const time = parseTime(e.eventTimeTable);
  const price = parsePrice(e.eventPrice);
  return {
    id,
    provider: 'euskadi',
    title: { es: title },
    category: tourismCategory(title),
    date,
    ...(end && end > date ? { endDate: end } : {}),
    ...(time ? { time } : {}),
    tz: 'Europe/Madrid',
    ...(town ? { town: { es: town } } : {}),
    ...(latitude !== undefined && longitude !== undefined ? { latitude, longitude } : {}),
    ...(price ? { price } : {}),
  };
}

export function parseTourismAgenda(body: unknown): RawEvent[] {
  return (Array.isArray(body) ? (body as TourismEvent[]) : []).map(parseTourismEvent).filter((e): e is RawEvent => !!e);
}

/** The file as last read: kept parsed (a hundred future events), never its 800 kB of text. */
let last: { modified?: string; events: RawEvent[] } | null = null;
/** Forgets it (tests). */
export function forgetTourism(): void {
  last = null;
}

export const euskadi: Provider = {
  id: 'euskadi',
  credit: 'Turismo Euskadi · Open Data Euskadi',
  short: 'Euskadi',
  hosts: ['opendata.euskadi.eus'],
  imageHosts: [],
  agendaMs: 24 * 3600_000,
  covers: (place, radiusKm) => reaches(place, radiusKm, EUSKADI),
  async agenda(http: HttpClient, ask: AgendaAsk): Promise<RawEvent[]> {
    try {
      const r = await http.text(TOURISM_AGENDA, { noCache: true, headers: { Accept: 'application/json', ...(last?.modified ? { 'If-Modified-Since': last.modified } : {}) }, maxBytes: 8 * 1024 * 1024, ...(ask.signal ? { signal: ask.signal } : {}) });
      const today = ask.from;
      // Line breaks have come raw inside the strings of other agendas of the same portal: as spaces.
      const events = parseTourismAgenda(JSON.parse(r.data.replace(/[\u0000-\u001f]+/g, ' '))).filter((e) => (e.endDate ?? e.date) >= today);
      const modified = r.headers.get('last-modified') ?? undefined;
      last = { ...(modified ? { modified } : {}), events };
    } catch (err) {
      if (!(err instanceof HttpError && err.status === 304 && last)) throw err;
    }
    return last!.events.filter((e) => e.date <= ask.to && (e.endDate ?? e.date) >= ask.from);
  },
};
