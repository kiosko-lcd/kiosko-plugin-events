/**
 * The Ayuntamiento de Murcia's agenda (https://eventos.murcia.es): concerts,
 * theatre, exhibitions, the Christmas and spring fiestas, films, talks and
 * markets across the municipality (the city and its pedanías: El Palmar,
 * Beniaján, Algezares, Guadalupe…), in Spanish, with no key. The site
 * publishes iCalendar feeds "para que puedas utilizarlos desde aplicaciones
 * externas" (its /kml.html page), one per category: each lists that
 * category's coming events in order, padded up to fifty with recent past
 * ones, so only what hasn't ended is kept. The agenda asks the feeds of the
 * kinds the user looks for, one after another, every 6 hours; an event in
 * two feeds is one, of the kind a fixed order says.
 *
 * The feeds give no place and no picture. Every event is placed at the
 * city's centre (distances are to it), in the town "Murcia", at the venue
 * the feed names. Its picture (and its price, when the text says it plainly)
 * comes from the event's own page, which describes it for search engines
 * (schema.org's `Event`, in JSON-LD): a few pages a read, the soonest events
 * first, each page asked once. Only that block is read; nothing else of the
 * page (its scripts carry the organiser's contact) is read or kept.
 */
import { HttpError, type HttpClient } from '@kiosko/sdk';
import { addDays, dayOf, instantOf } from '../dates.ts';
import { km, reaches, type Bounds } from '../geo.ts';
import { icsTime, parseCalendar, unescapeText, type IcsEvent } from '../ics.ts';
import { cancellation, norm, parsePrice, plain } from '../text.ts';
import type { Category, Price, RawEvent } from '../types.ts';
import { imageHostOk } from './kulturklik.ts';
import type { AgendaAsk, Provider } from './provider.ts';

export const MURCIA_SITE = 'https://eventos.murcia.es';
const HOST = 'eventos.murcia.es';
const IMAGE_HOSTS = [HOST];
const TZ = 'Europe/Madrid';

/** Where its events are placed: the city's centre, by the Glorieta and the town hall. */
export const MURCIA_CENTRE = { latitude: 37.9922, longitude: -1.1307 };
/** The municipality, roughly: from Cobatillas and El Esparragal down to Corvera and Los Martínez del Puerto, from Barqueros to Sucina. */
const MUNICIPALITY: Bounds = [37.8, -1.37, 38.07, -0.92];

export interface MurciaFeed {
  /** The site's category (on /kml.html). */
  id: number;
  name: string;
  category: Category;
  url: string;
}

const feed = (id: number, slug: string, name: string, category: Category): MurciaFeed => ({ id, name, category, url: `${MURCIA_SITE}/ics/category/${id}/95/${slug}.ics` });

/**
 * The categories' feeds it asks, a dozen of the fifty-odd: those of the
 * plugin's kinds with most to show. Opera and zarzuela are music too, circus
 * and magic theatre, fiestas and folklore festejos; their own feeds are left
 * out (few events, mostly listed again in these).
 */
export const FEEDS: MurciaFeed[] = [
  feed(39, 'musica-general', 'Música', 'concert'),
  feed(45, 'teatro-general', 'Teatro', 'theatre'),
  feed(65, 'humor-general', 'Humor', 'theatre'),
  feed(81, 'danza-general', 'Danza', 'dance'),
  feed(1, 'exposiciones', 'Exposiciones', 'exhibition'),
  feed(55, 'infantil-general', 'Infantil', 'kids'),
  feed(4, 'festivales-general', 'Festivales', 'festival'),
  feed(156, 'festejos', 'Festejos', 'festival'),
  feed(67, 'cine-general', 'Cine', 'film'),
  feed(87, 'conferencia-general', 'Conferencia', 'talk'),
  feed(109, 'mercadillo-general', 'Mercadillo', 'fair'),
  feed(11, 'deportes-general', 'Deportes', 'sport'),
];

/** The next fifty of every kind: asked only when the user looks for everything, for what none of the feeds above has (visits, workshops…). */
export const UPCOMING: MurciaFeed = { id: 0, name: 'Próximos', category: 'other', url: `${MURCIA_SITE}/ics/location/espana/lo-1.ics` };

/**
 * An event in feeds of several kinds is of the most telling one: for
 * children before the play it is, the concert before the fiesta it is part
 * of. Exhibitions last: the site files guided visits, talks and fairs there
 * too.
 */
export const KIND_ORDER: Category[] = ['kids', 'film', 'dance', 'concert', 'theatre', 'talk', 'sport', 'fair', 'festival', 'exhibition', 'other'];

/** At most this many requests a read: the feeds the kinds need, then events' pages with what is left. */
export const MAX_REQUESTS = 15;
/** Events' pages looked up in one read, at most. */
export const PAGES_PER_READ = 5;
/** What the events' pages said, kept for this many events at most. */
const KEEP_DETAILS = 500;
/** A feed is about 16 kB, a page about 50 kB: these bound one gone wrong. */
const FEED_BYTES = 2 * 1024 * 1024;
const PAGE_BYTES = 1024 * 1024;

/** The feeds for the kinds asked: everything (or "other") asks them all, and the next fifty. */
export function feedsFor(categories: Category[]): MurciaFeed[] {
  const all = !categories.length || categories.includes('other');
  return [...FEEDS.filter((f) => all || categories.includes(f.category)), ...(all ? [UPCOMING] : [])];
}

/** The event's number: in its UID (`20261209190000Z-162370@eventos.murcia.es`), else in its link (`http://eventos.murcia.es/event_detail/162370`). */
function idOf(ev: IcsEvent): string | undefined {
  return /-(\d+)@eventos\.murcia\.es\s*$/i.exec(ev.UID?.value ?? '')?.[1] ?? /eventos\.murcia\.es\/event_detail\/(\d+)/i.exec(ev.DESCRIPTION?.value ?? '')?.[1];
}

/** "Teatro Romea, Plaza Julián Romea, Murcia, España" → "Teatro Romea"; nothing when it only names the town. */
export function venueOf(location: string | undefined): string | undefined {
  const first = plain(location?.split(',')[0]);
  return first && !['murcia', 'espana', 'region de murcia'].includes(norm(first)) ? first : undefined;
}

/** "'La Bella Durmiente'" → "La Bella Durmiente": quotes around the whole title only ("'Algas'. Dirección: …" keeps them). */
export function unquote(title: string): string {
  const m = /^(['‘’"“”«])([^'‘’"“”«»]+)(['‘’"“”»])$/.exec(title);
  return m ? m[2]!.trim() : title;
}

/** One of the feed's events in the plugin's shape, with when it ends; undefined when it lacks a number, a start or a title. */
export function parseMurciaEvent(ev: IcsEvent, category: Category): { event: RawEvent; endsAt: number } | undefined {
  const id = idOf(ev);
  const start = icsTime(ev.DTSTART, TZ);
  const named = cancellation(unquote(plain(unescapeText(ev.SUMMARY?.value ?? ''))));
  if (!id || !start || !named.title) return undefined;
  const raw = icsTime(ev.DTEND, TZ);
  const end = raw && raw.at >= start.at ? raw : undefined;
  // An end at midnight, or a whole day's (which iCalendar gives as the next one), closes the day before.
  const last = end && (!end.time || end.time === '00:00') && end.day > start.day ? addDays(end.day, -1) : end?.day;
  const endsAt = end?.at ?? (start.time ? start.at : instantOf(addDays(start.day, 1), undefined, TZ));
  const venue = venueOf(unescapeText(ev.LOCATION?.value ?? ''));
  const status = ev.STATUS?.value.trim().toUpperCase();
  return {
    endsAt,
    event: {
      id,
      provider: 'murcia',
      title: { es: named.title },
      category,
      date: start.day,
      ...(start.time ? { time: start.time, startsAt: start.at } : {}),
      ...(last && last > start.day ? { endDate: last } : {}),
      tz: TZ,
      ...(venue ? { venue: { es: venue } } : {}),
      town: { es: 'Murcia' },
      ...MURCIA_CENTRE,
      ...(named.cancelled || status === 'CANCELLED' ? { cancelled: true } : {}),
      ...(named.postponed ? { postponed: true } : {}),
    },
  };
}

/** A feed's events that haven't ended at `now`, of its kind. Throws when the answer isn't a calendar. */
export function parseMurciaCalendar(text: string, category: Category, now: number): RawEvent[] {
  const events = parseCalendar(text);
  if (!events) throw new Error(`not a calendar from ${HOST}`);
  return events
    .map((ev) => parseMurciaEvent(ev, category))
    .filter((x): x is { event: RawEvent; endsAt: number } => !!x && x.endsAt >= now)
    .map((x) => x.event);
}

const rank = (c: Category) => KIND_ORDER.indexOf(c);
const startOf = (e: RawEvent) => e.startsAt ?? instantOf(e.date, undefined, TZ);

/** The feeds' events as one list: the same event (number and start) once, of the kind `KIND_ORDER` puts first. */
export function mergeFeeds(lists: RawEvent[][]): RawEvent[] {
  const byKey = new Map<string, RawEvent>();
  for (const e of lists.flat()) {
    const key = `${e.id}|${startOf(e)}`;
    const was = byKey.get(key);
    if (!was) byKey.set(key, e);
    else byKey.set(key, { ...was, ...(rank(e.category) < rank(was.category) ? { category: e.category } : {}), ...(e.cancelled ? { cancelled: true } : {}) });
  }
  // One number on two dates (never seen: each date has its own) stays two events.
  const seen = new Set<string>();
  return [...byKey.values()]
    .sort((a, b) => startOf(a) - startOf(b) || a.id.localeCompare(b.id))
    .map((e) => {
      if (seen.has(e.id)) return { ...e, id: `${e.id}@${startOf(e)}` };
      seen.add(e.id);
      return e;
    });
}

/* ---------- the events' pages ---------- */

/** What an event's page adds. */
export interface Details {
  image?: string;
  price?: Price;
}

/** The event's page. */
export const pageUrl = (id: string) => `${MURCIA_SITE}/${encodeURIComponent(id.split('@')[0]!)}.html`;

/** A line that says it is free, from its start: "Entrada libre hasta completar aforo", "Actividad gratuita con inscripción previa", "La entrada es gratuita". */
const FREE_LINE = /^(?:la |el )?(?:entrada|entradas|acceso|actividad|actividades|asistencia|inscripcion|participacion|visita|visitas)(?: es| son)? (?:libre|libres|gratuit[ao]s?)\b|^(?:gratis|gratuit[ao])$/;

/**
 * A price out of the page's description, only when one of its lines says it
 * plainly from its start: "Precio: 25/35/45 €", "Entradas: 8 €", "Precio:
 * gratuito", "Entrada libre hasta completar aforo". Anything else, none:
 * better than a wrong one. The descriptions of a programme (Christmas'
 * days) list the other activities of the day, each with its own price in the
 * middle of its line ("22h. Concierto de El Raspa. Acceso libre."), so a
 * price in the middle of a line may well be another event's.
 */
export function priceOfText(text: string | undefined): Price | undefined {
  if (!text) return undefined;
  for (const raw of text.split(/\n|<br\s*\/?>|<\/p>/i)) {
    const line = plain(raw);
    const m = /^(?:precios?|entradas?|tarifas?|localidades)\b[^:]{0,30}:\s*(.+)$/i.exec(line);
    // Up to the end of its sentence: "6 €. Menores de 12 años, gratis" is 6 €.
    const p = m ? parsePrice(m[1]!.split(/\.\s+(?=\p{Lu})/u)[0]) : FREE_LINE.test(norm(line)) ? { free: true } : undefined;
    if (p) return p;
  }
  return undefined;
}

const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const isEvent = (o: Record<string, unknown>) => asList(o['@type']).some((t) => typeof t === 'string' && /Event$/.test(t));

/** The objects a JSON-LD block describes, `@graph` and lists opened. */
function things(v: unknown, depth = 0): Record<string, unknown>[] {
  if (depth > 3) return [];
  if (Array.isArray(v)) return v.flatMap((x) => things(x, depth + 1));
  if (!v || typeof v !== 'object') return [];
  const o = v as Record<string, unknown>;
  return [o, ...things(o['@graph'], depth + 1)];
}

/**
 * What the page says of its event for search engines: the schema.org
 * `Event` of its JSON-LD blocks, its picture (only an https one from the
 * site) and its price (`offers`, else its description's plain words). Only
 * those blocks are read: the rest of the page, never.
 */
export function parseEventPage(html: string): Details {
  for (const m of html.matchAll(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try {
      data = JSON.parse(m[1]!);
    } catch {
      try {
        // Line breaks have come raw inside the strings of other sites' JSON-LD: as spaces.
        data = JSON.parse(m[1]!.replace(/[\u0000-\u001f]+/g, ' '));
      } catch {
        continue;
      }
    }
    const ev = things(data).find(isEvent);
    if (!ev) continue;
    const pictures = asList(ev.image).map((i) => (typeof i === 'string' ? i : typeof (i as { url?: unknown })?.url === 'string' ? (i as { url: string }).url : undefined));
    const image = pictures.map((u) => imageHostOk(u, IMAGE_HOSTS)).find(Boolean);
    const offer = asList(ev.offers)[0] as { price?: unknown; priceCurrency?: unknown } | undefined;
    const amount = typeof offer?.price === 'number' ? offer.price : typeof offer?.price === 'string' ? Number(offer.price.replace(',', '.')) : Number.NaN;
    const price: Price | undefined =
      ev.isAccessibleForFree === true || amount === 0
        ? { free: true }
        : Number.isFinite(amount) && amount > 0
          ? { min: amount, max: amount, currency: typeof offer?.priceCurrency === 'string' ? offer.priceCurrency : 'EUR' }
          : priceOfText(typeof ev.description === 'string' ? ev.description : undefined);
    return { ...(image ? { image } : {}), ...(price ? { price } : {}) };
  }
  return {};
}

/** What the pages said, by event number: each asked once while the plugin runs. */
const details = new Map<string, Details>();
/** Each feed's last good events, for when it fails. */
const lastGood = new Map<string, RawEvent[]>();

/** Forgets both (tests). */
export function forgetMurcia(): void {
  details.clear();
  lastGood.clear();
}

function remember(id: string, d: Details): void {
  details.delete(id);
  details.set(id, d);
  while (details.size > KEEP_DETAILS) details.delete(details.keys().next().value!);
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 200);
const opts = (signal: AbortSignal | undefined) => (signal ? { signal } : {});

/** The pages of up to `max` events not looked up yet: those from today on, soonest first, then those already on. */
async function lookUp(http: HttpClient, events: RawEvent[], max: number, ask: AgendaAsk): Promise<void> {
  const today = instantOf(dayOf(ask.now), undefined, TZ);
  const order = (e: RawEvent) => (startOf(e) >= today ? startOf(e) : Number.MAX_SAFE_INTEGER);
  const todo = [...new Set(events.filter((e) => !e.cancelled && !details.has(e.id.split('@')[0]!)).sort((a, b) => order(a) - order(b)).map((e) => e.id.split('@')[0]!))];
  for (const id of todo.slice(0, Math.max(0, max))) {
    if (ask.signal?.aborted) break;
    try {
      const { data } = await http.text(pageUrl(id), { noCache: true, headers: { Accept: 'text/html' }, maxBytes: PAGE_BYTES, ...opts(ask.signal) });
      remember(id, parseEventPage(data));
    } catch (err) {
      ask.log?.(`murcia: page of ${id}: ${errorText(err)}`);
      // The site asked to wait: no more pages this read.
      if (err instanceof HttpError && err.retryAt) break;
      // A page that isn't there isn't asked again.
      if (err instanceof HttpError && err.status === 404) remember(id, {});
    }
  }
}

export const murcia: Provider = {
  id: 'murcia',
  credit: 'Ayuntamiento de Murcia (eventos.murcia.es)',
  short: 'eventos.murcia.es',
  hosts: [HOST],
  imageHosts: IMAGE_HOSTS,
  agendaMs: 6 * 3600_000,
  // Its events are placed at the centre: asked when the circle reaches it, and from anywhere in the municipality (its farthest pedanías are 20-odd km out).
  covers: (place, radiusKm) => km(place, MURCIA_CENTRE) <= radiusKm || reaches(place, 0, MUNICIPALITY),
  async agenda(http: HttpClient, ask: AgendaAsk): Promise<RawEvent[]> {
    // What the pages said last time, if this process hasn't seen them (a restart).
    for (const e of ask.previous ?? []) {
      const id = e.id.split('@')[0]!;
      if (e.provider === 'murcia' && (e.image || e.price) && !details.has(id)) remember(id, { ...(e.image ? { image: e.image } : {}), ...(e.price ? { price: e.price } : {}) });
    }
    const feeds = feedsFor(ask.categories);
    const lists: RawEvent[][] = [];
    let answered = 0;
    let asked = 0;
    let failure: unknown;
    for (const f of feeds) {
      if (ask.signal?.aborted) break;
      asked++;
      try {
        const { data } = await http.text(f.url, { headers: { Accept: 'text/calendar' }, maxBytes: FEED_BYTES, ...opts(ask.signal) });
        const events = parseMurciaCalendar(data, f.category, ask.now);
        lastGood.set(f.url, events);
        lists.push(events);
        answered++;
      } catch (err) {
        failure ??= err;
        ask.log?.(`murcia: ${f.name}: ${errorText(err)}`);
        // One feed down doesn't take the others; what it gave last time stays meanwhile.
        const was = lastGood.get(f.url);
        if (was) lists.push(was);
        // The site asked to wait: the other feeds would be refused too.
        if (err instanceof HttpError && err.retryAt) break;
      }
    }
    if (!answered) throw failure ?? new Error(`${HOST}: no feed asked`);
    const events = mergeFeeds(lists).filter((e) => e.date <= ask.to && (e.endDate ?? e.date) >= ask.from);
    await lookUp(http, events, Math.min(PAGES_PER_READ, MAX_REQUESTS - asked), ask);
    return events.map((e) => {
      const d = details.get(e.id.split('@')[0]!);
      return d ? { ...e, ...(d.image ? { image: d.image } : {}), ...(d.price ? { price: d.price } : {}) } : e;
    });
  },
};
