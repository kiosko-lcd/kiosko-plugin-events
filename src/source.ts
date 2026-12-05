/**
 * `events/agenda`: what's on around the user's place for the next days, from
 * every source that covers it, merged; and the next dates of the artists and
 * shows the user follows, with the alerts about them.
 *
 * Light on the services. Kiosko reads the source every half hour, but each
 * question is only asked again when it is due:
 *
 * - each provider's agenda: Kulturklik every 12 h, Murcia's agenda and
 *   Ticketmaster every 6 h, the tourism agenda once a day (and only
 *   downloaded if it changed); at once when the place, the radius, the days
 *   or the kinds change;
 * - each followed name, at each provider that searches by name: every 12 h,
 *   at most a dozen names a read (the rest, half an hour later);
 * - after a failure: in half an hour, or when the service said to come back,
 *   showing the last good events meanwhile.
 *
 * What it got is kept in its cache folder (RAM), so a restart asks nothing
 * that isn't due; what it has seen of the followed names (for "new date"
 * alerts), in its data folder.
 */
import { createHttp, defineSource, HttpError, locationOptions, placeOf, t, type HttpClient, type Infer, type Location } from '@kiosko/sdk';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CATEGORIES, CATEGORY_NAMES, DEFAULT_CATEGORIES } from './categories.ts';
import { addDays, dayOf, daysBetween } from './dates.ts';
import { demoEvents } from './demo.ts';
import { L } from './i18n.ts';
import { byStart, dedupe, languageFor, toAgenda, type TextLanguage } from './merge.ts';
import { PRIORITY, PROVIDERS } from './providers/index.ts';
import type { Provider } from './providers/provider.ts';
import { norm } from './text.ts';
import { PROVIDER_IDS, type AgendaEvent, type Category, type EventsData, type Problem, type ProviderId, type RawEvent } from './types.ts';
import { AGENT } from './version.ts';
import { watchAlerts } from './watch.ts';

export const SOURCE = 'events/agenda';

const MIN = 60_000;
const HOUR = 60 * MIN;
/** Each followed name, at each provider. */
export const ARTIST_MS = 12 * HOUR;
/** After a failure. */
export const RETRY_MS = 30 * MIN;
/** Followed names searched in one read, at most. */
export const NAMES_PER_READ = 12;
export const MAX_ARTISTS = 30;
/** An event running longer than this is a season or an exhibition: shown when it opens, or with `includeOngoing`. */
export const LONG_RUN_DAYS = 4;
/** What the widgets get, at most. */
export const MAX_EVENTS = 400;
export const MAX_FOLLOWED = 120;
/** Between two questions to Ticketmaster (it allows five a second). */
const TM_GAP_MS = 300;

export const sourceOptions = t.object({
  artists: t.list(
    t.string({ placeholder: 'Rosalía', label: L('Artist or show', 'Artista o espectáculo', 'Künstler oder Show', '艺人或节目', '藝人或節目') }),
    {
      max: MAX_ARTISTS,
      label: L('Artists and shows you follow', 'Artistas y espectáculos que sigues', 'Künstler und Shows, denen du folgst', '你关注的艺人和节目', '你關注的藝人和節目'),
      help: L(
        'As they are billed ("Rosalía", "Bilbao BBK Live"). Their next dates go on the Your artists widget, with an alert when one announces a date near you or its tickets go on sale.',
        'Como aparecen en los carteles («Rosalía», «Bilbao BBK Live»). Sus próximas fechas van al widget Tus artistas, con un aviso cuando anuncian una fecha cerca o salen a la venta sus entradas.',
        'So, wie sie auf Plakaten stehen („Rosalía“, „Bilbao BBK Live“). Ihre nächsten Termine erscheinen im Widget „Deine Künstler“, mit einem Hinweis, wenn sie einen Termin in deiner Nähe ankündigen oder der Vorverkauf beginnt.',
        '按海报上的写法（“Rosalía”、“Bilbao BBK Live”）。他们的下一场演出会显示在“你的艺人”小组件中；在你附近宣布新日期或开票时会提醒你。',
        '依海報上的寫法（「Rosalía」、「Bilbao BBK Live」）。他們的下一場演出會顯示在「你的藝人」小工具中；在你附近宣布新日期或開賣時會提醒你。',
      ),
    },
  ),
  categories: t.list(t.enum(CATEGORIES, { labels: CATEGORY_NAMES }), {
    default: DEFAULT_CATEGORIES,
    label: L('What to look for', 'Qué buscar', 'Wonach suchen', '查找哪些活动', '查找哪些活動'),
    help: L('Empty: everything the sources have (talks, workshops, fairs…).', 'Vacío: todo lo que tengan las fuentes (charlas, talleres, ferias…).', 'Leer: alles, was die Quellen haben (Vorträge, Workshops, Märkte …).', '留空：数据源中的全部活动（讲座、工作坊、集市……）。', '留空：資料來源中的全部活動（講座、工作坊、市集……）。'),
  }),
  radiusKm: t.integer({ default: 25, min: 1, max: 200, unit: 'km', label: L('How far from your place', 'A qué distancia de tu lugar', 'Wie weit von deinem Ort', '距你所在位置的范围', '距你所在位置的範圍') }),
  days: t.integer({ default: 14, min: 1, max: 60, label: L('Days ahead', 'Días por delante', 'Tage voraus', '未来天数', '未來天數') }),
  includeOngoing: t.boolean({
    default: false,
    label: L('Also what is already on', 'También lo que ya está en marcha', 'Auch, was schon läuft', '也包括已在进行中的', '也包括已在進行中的'),
    help: L(
      'Exhibitions and seasons that opened before today and run for more than four days. Off: what starts from today on, and short runs.',
      'Exposiciones y temporadas que empezaron antes de hoy y duran más de cuatro días. Apagado: lo que empieza de hoy en adelante y lo que dura poco.',
      'Ausstellungen und Spielzeiten, die vor heute begonnen haben und länger als vier Tage laufen. Aus: was ab heute beginnt, und kurze Reihen.',
      '今天之前已开幕且持续四天以上的展览和演出季。关闭：仅显示从今天起开始的活动和短期活动。',
      '今天之前已開幕且持續四天以上的展覽和演出季。關閉：僅顯示從今天起開始的活動和短期活動。',
    ),
  }),
  artistsKm: t.integer({
    default: 400,
    min: 0,
    max: 5000,
    unit: 'km',
    label: L('Your artists: how far you would travel', 'Tus artistas: hasta dónde viajarías', 'Deine Künstler: wie weit du fahren würdest', '你的艺人：愿意去多远', '你的藝人：願意去多遠'),
    help: L('Their dates farther than this are left out. 0: anywhere.', 'Sus fechas más lejos que esto se dejan fuera. 0: en cualquier sitio.', 'Termine, die weiter weg sind, werden weggelassen. 0: überall.', '超出此距离的演出不显示。0：不限。', '超出此距離的演出不顯示。0：不限。'),
  }),
  ticketmasterKey: t.string({
    secret: true,
    label: L('Ticketmaster key (optional)', 'Clave de Ticketmaster (opcional)', 'Ticketmaster-Schlüssel (optional)', 'Ticketmaster 密钥（可选）', 'Ticketmaster 金鑰（選用）'),
    help: L(
      'Free at developer.ticketmaster.com (the "Consumer Key"). Adds the concerts and shows Ticketmaster sells, anywhere, and when their tickets go on sale.',
      'Gratis en developer.ticketmaster.com (la «Consumer Key»). Añade los conciertos y espectáculos que vende Ticketmaster, en cualquier sitio, y cuándo salen a la venta sus entradas.',
      'Kostenlos auf developer.ticketmaster.com (der „Consumer Key“). Fügt die Konzerte und Shows hinzu, die Ticketmaster verkauft, überall, und wann der Vorverkauf beginnt.',
      '在 developer.ticketmaster.com 免费获取（“Consumer Key”）。加入 Ticketmaster 售票的各地音乐会和演出，以及开票时间。',
      '在 developer.ticketmaster.com 免費取得（「Consumer Key」）。加入 Ticketmaster 售票的各地音樂會和演出，以及開賣時間。',
    ),
  }),
  language: t.enum(['auto', 'es', 'eu'] as const, {
    default: 'auto',
    advanced: true,
    label: L('Event texts in', 'Textos de los eventos en', 'Texte der Veranstaltungen auf', '活动文字使用', '活動文字使用'),
    help: L('When a source has them in Spanish and Basque.', 'Cuando una fuente los tiene en castellano y en euskera.', 'Wenn eine Quelle sie auf Spanisch und Baskisch hat.', '当数据源同时提供西班牙语和巴斯克语时。', '當資料來源同時提供西班牙語和巴斯克語時。'),
    labels: {
      auto: L('By Kiosko’s language', 'Según el idioma de Kiosko', 'Nach Kioskos Sprache', '按 Kiosko 的语言', '依 Kiosko 的語言'),
      es: L('Spanish', 'Castellano', 'Spanisch', '西班牙语', '西班牙語'),
      eu: L('Basque', 'Euskera', 'Baskisch', '巴斯克语', '巴斯克語'),
    },
  }),
  providers: t.list(
    t.enum(PROVIDER_IDS, {
      labels: {
        kulturklik: L('Kulturklik (Basque Country and Navarre)', 'Kulturklik (Euskadi y Navarra)', 'Kulturklik (Baskenland und Navarra)', 'Kulturklik（巴斯克地区和纳瓦拉）', 'Kulturklik（巴斯克地區和納瓦拉）'),
        euskadi: L('Basque tourism agenda (fiestas)', 'Agenda turística de Euskadi (fiestas)', 'Tourismuskalender Baskenland (Feste)', '巴斯克旅游日历（节庆）', '巴斯克旅遊日曆（節慶）'),
        murcia: L('Murcia city council’s agenda', 'Agenda del Ayuntamiento de Murcia', 'Veranstaltungskalender der Stadt Murcia', '穆尔西亚市政府活动日历', '穆爾西亞市政府活動日曆'),
        ticketmaster: L('Ticketmaster (with a key)', 'Ticketmaster (con clave)', 'Ticketmaster (mit Schlüssel)', 'Ticketmaster（需密钥）', 'Ticketmaster（需金鑰）'),
      },
    }),
    { default: [...PROVIDER_IDS], advanced: true, label: L('Sources', 'Fuentes', 'Quellen', '数据源', '資料來源'), help: L('Each is only asked where it has events.', 'Cada una solo se consulta donde tiene eventos.', 'Jede wird nur dort gefragt, wo sie Termine hat.', '每个数据源只在其覆盖的地区查询。', '每個資料來源只在其涵蓋的地區查詢。') },
  ),
  ...locationOptions(),
});

export type SourceOptions = Infer<typeof sourceOptions>;

/* ---------- what it keeps between reads ---------- */

interface Asked {
  /** What was asked (place, radius, days, kinds): asked again at once when it changes. */
  sig: string;
  at: number;
  nextAt: number;
  events: RawEvent[];
  error?: string;
}

interface Kept {
  agenda: Partial<Record<ProviderId, Asked>>;
  /** By `provider|name`. */
  artists: Record<string, Asked>;
}

interface Seen {
  /** By `provider|name`: when that name was first searched there with success. */
  names: Record<string, number>;
  /** By a followed date (name, day, town): when it was first seen, and whether it was new then. */
  dates: Record<string, { at: number; announced: boolean }>;
}

let kept: Kept | null = null;
let seen: Seen | null = null;
let shared: HttpClient | null = null;

/** Forgets what was read (a new process, the tests). */
export function forgetEvents(): void {
  kept = null;
  seen = null;
}

/** The shared client; one of its own for a `fetch` given (the tests), on their clock. */
const httpOf = (fetchImpl: typeof fetch | undefined, now: number) => (fetchImpl ? createHttp({ agent: AGENT, fetch: fetchImpl, now: () => now }) : (shared ??= createHttp({ agent: AGENT })));

function readJson<T>(file: string | undefined): T | undefined {
  if (!file) return undefined;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch {
    return undefined;
  }
}

function writeJson(dir: string | undefined, name: string, value: unknown): void {
  if (!dir) return;
  try {
    mkdirSync(dir, { recursive: true });
    const file = join(dir, name);
    writeFileSync(`${file}.tmp`, JSON.stringify(value));
    renameSync(`${file}.tmp`, file);
  } catch {
    /* a read-only or full disk: it only costs asking again */
  }
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true });
  });

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 200);
const retryAt = (err: unknown, now: number) => Math.max(now + RETRY_MS, err instanceof HttpError && err.retryAt ? err.retryAt : 0);

/** The key a followed date is remembered by: the same whichever source lists it. */
export const dateKey = (e: AgendaEvent) => `${norm(e.follows ?? e.title)}|${e.date}|${norm(e.town ?? e.venue ?? '')}`;

export interface ReadEvents {
  options: SourceOptions;
  now: number;
  location?: Location;
  locale: string;
  cacheDir?: string;
  dataDir?: string;
  signal?: AbortSignal;
  fetch?: typeof fetch;
  log?: (msg: string) => void;
}

/** What is due is asked, the rest kept, and it all merged (see the top of this file). */
export async function readEvents(o: ReadEvents): Promise<EventsData> {
  const opt = o.options;
  const http = httpOf(o.fetch, o.now);
  kept ??= readJson<Kept>(o.cacheDir && join(o.cacheDir, 'kept.json')) ?? { agenda: {}, artists: {} };
  seen ??= readJson<Seen>(o.dataDir && join(o.dataDir, 'seen.json')) ?? { names: {}, dates: {} };
  const k = kept;
  const s = seen;
  let seenChanged = false;

  const place = placeOf(opt, o.location);
  const today = dayOf(o.now);
  const to = addDays(today, Math.max(1, opt.days) - 1);
  const categories = (opt.categories ?? []) as Category[];
  const key = opt.ticketmasterKey?.trim() || undefined;
  const enabled = (opt.providers?.length ? opt.providers : PROVIDER_IDS).map((id) => PROVIDERS[id as ProviderId]).filter((p): p is Provider => !!p);
  const usable = enabled.filter((p) => !p.needsKey || key);
  const names = [...new Map((opt.artists ?? []).map((n) => n.trim()).filter(Boolean).map((n) => [norm(n), n] as const)).values()].slice(0, MAX_ARTISTS);
  const problems: Problem[] = [];
  const notes: EventsData['notes'] = [];
  const asked: Provider[] = [];

  /* The agenda around the place. */
  if (!place) notes.push('no-place');
  else {
    const covering = usable.filter((p) => p.covers(place, opt.radiusKm));
    if (!covering.length) notes.push('no-source-here');
    const sig = JSON.stringify([place.latitude.toFixed(3), place.longitude.toFixed(3), opt.radiusKm, today, to, [...categories].sort()]);
    for (const p of covering) {
      asked.push(p);
      const was = k.agenda[p.id];
      if (was && was.sig === sig && was.nextAt > o.now) {
        if (was.error) problems.push({ provider: p.id, message: was.error });
        continue;
      }
      if (o.signal?.aborted) break;
      try {
        const events = await p.agenda(http, { place, radiusKm: opt.radiusKm, from: today, to, categories, now: o.now, ...(key ? { key } : {}), ...(was?.events.length ? { previous: was.events } : {}), ...(o.signal ? { signal: o.signal } : {}), ...(o.log ? { log: o.log } : {}) });
        k.agenda[p.id] = { sig, at: o.now, nextAt: o.now + p.agendaMs, events };
      } catch (err) {
        const message = errorText(err);
        o.log?.(`${p.id}: ${message}`);
        problems.push({ provider: p.id, message });
        // The last good events stay while the place is the same.
        k.agenda[p.id] = { sig, at: was?.at ?? 0, nextAt: retryAt(err, o.now), events: was?.sig === sig ? was.events : [], error: message };
      }
      if (p.id === 'ticketmaster') await sleep(TM_GAP_MS, o.signal);
    }
    for (const id of Object.keys(k.agenda) as ProviderId[]) if (!covering.some((p) => p.id === id)) delete k.agenda[id];
  }

  /* The followed names, a dozen at most each read, the longest due first. */
  const searchers = usable.filter((p) => p.artist);
  const artistSig = JSON.stringify([place?.latitude.toFixed(2), place?.longitude.toFixed(2), opt.artistsKm]);
  const due = names
    .flatMap((n) => searchers.map((p) => ({ n, p, id: `${p.id}|${norm(n)}` })))
    .filter(({ id }) => {
      const was = k.artists[id];
      return !was || was.sig !== artistSig || was.nextAt <= o.now;
    })
    .sort((a, b) => (k.artists[a.id]?.nextAt ?? 0) - (k.artists[b.id]?.nextAt ?? 0))
    .slice(0, NAMES_PER_READ);
  for (const { n, p, id } of due) {
    if (o.signal?.aborted) break;
    const was = k.artists[id];
    try {
      const events = await p.artist!(http, { name: n, ...(place ? { place } : {}), radiusKm: opt.artistsKm, from: today, now: o.now, ...(key ? { key } : {}), ...(o.signal ? { signal: o.signal } : {}) });
      k.artists[id] = { sig: artistSig, at: o.now, nextAt: o.now + ARTIST_MS, events };
      if (s.names[id] === undefined) {
        s.names[id] = o.now;
        seenChanged = true;
      }
    } catch (err) {
      const message = errorText(err);
      o.log?.(`${p.id} “${n}”: ${message}`);
      k.artists[id] = { sig: artistSig, at: was?.at ?? 0, nextAt: retryAt(err, o.now), events: was?.events ?? [], error: message };
    }
    if (p.id === 'ticketmaster') await sleep(TM_GAP_MS, o.signal);
  }
  const wanted = new Set(names.flatMap((n) => searchers.map((p) => `${p.id}|${norm(n)}`)));
  for (const id of Object.keys(k.artists)) if (!wanted.has(id)) delete k.artists[id];
  for (const [id, a] of Object.entries(k.artists)) if (a.error && !problems.some((p) => id.startsWith(`${p.provider}|`))) problems.push({ provider: id.split('|')[0] as ProviderId, message: a.error });

  /* Merged, in the language chosen. */
  const lang = languageFor(opt.language as TextLanguage, o.locale);
  const toA = (e: RawEvent) => toAgenda(e, { lang, ...(place ? { place } : {}), names });
  const raw = Object.values(k.agenda).flatMap((a) => a?.events ?? []);
  const events = dedupe(raw.map(toA))
    .filter((e) => {
      const last = e.endDate ?? e.date;
      if (last < today || e.date > to) return false;
      if (e.date < today && daysBetween(e.date, last) > LONG_RUN_DAYS && !opt.includeOngoing) return false;
      if (categories.length && !categories.includes(e.category)) return false;
      return e.km !== undefined && e.km <= opt.radiusKm;
    })
    .sort(byStart)
    .slice(0, MAX_EVENTS);

  const fromSearches = Object.values(k.artists).flatMap((a) => a.events);
  const followed = dedupe([...fromSearches, ...raw].map(toA).filter((e) => e.follows))
    .filter((e) => {
      const last = e.endDate ?? e.date;
      if (last < today) return false;
      // A season or an exhibition already open is in the agenda, not news: their dates are.
      if (e.date < today && daysBetween(e.date, last) > LONG_RUN_DAYS && !opt.includeOngoing) return false;
      return !opt.artistsKm || e.km === undefined || e.km <= opt.artistsKm;
    })
    .sort(byStart)
    .slice(0, MAX_FOLLOWED)
    .map((e) => {
      const dk = dateKey(e);
      let mark = s.dates[dk];
      if (!mark) {
        // New to the plugin: an announcement only if every source that lists it had searched that name before this read.
        const announced = e.sources.every((src) => {
          const first = s.names[`${src}|${norm(e.follows!)}`];
          return first !== undefined && first < o.now;
        });
        mark = s.dates[dk] = { at: o.now, announced };
        seenChanged = true;
      }
      return { ...e, seenAt: mark.at, ...(mark.announced ? { announced: true } : {}) };
    });
  // Dates long past are forgotten (not one still listed: a season that opened months ago is still on).
  const listed = new Set(followed.map(dateKey));
  for (const [dk, v] of Object.entries(s.dates)) {
    const day = dk.split('|')[1] ?? '';
    if (listed.has(dk)) continue;
    if (day < addDays(today, -7) || o.now - v.at > 400 * 24 * HOUR) {
      delete s.dates[dk];
      seenChanged = true;
    }
  }

  writeJson(o.cacheDir, 'kept.json', k);
  if (seenChanged) writeJson(o.dataDir, 'seen.json', s);

  // Every source asked here, and those the followed dates come from.
  const credited = new Set<ProviderId>([...asked.map((p) => p.id), ...followed.flatMap((e) => e.sources)]);
  return {
    ...(place ? { place: { latitude: place.latitude, longitude: place.longitude, ...(place.name ? { name: place.name } : {}) } } : {}),
    radiusKm: opt.radiusKm,
    events,
    followed,
    artists: names,
    credits: PRIORITY.filter((id) => credited.has(id)),
    problems,
    notes,
    fetchedAt: o.now,
  };
}

export const agendaSource = defineSource({
  id: 'agenda',
  name: L('Events', 'Eventos', 'Veranstaltungen', '活动', '活動'),
  description: L(
    'What’s on around your place for the next days, from Kulturklik and Euskadi’s tourism agenda (Basque Country and Navarre) and Murcia city council’s agenda (Murcia), with no key, and from Ticketmaster (anywhere, with a free key), merged; and the next dates of the artists and shows you follow. Each source is asked a few times a day.',
    'Lo que hay cerca de tu lugar en los próximos días, de Kulturklik y la agenda turística de Euskadi (Euskadi y Navarra) y de la agenda del Ayuntamiento de Murcia (Murcia), sin clave, y de Ticketmaster (en cualquier sitio, con una clave gratuita), unificado; y las próximas fechas de los artistas y espectáculos que sigues. Cada fuente se consulta unas pocas veces al día.',
    'Was in den nächsten Tagen in deiner Nähe los ist, aus Kulturklik und dem baskischen Tourismuskalender (Baskenland und Navarra) und dem Veranstaltungskalender der Stadt Murcia (Murcia), ohne Schlüssel, und von Ticketmaster (überall, mit einem kostenlosen Schlüssel), zusammengeführt; und die nächsten Termine der Künstler und Shows, denen du folgst. Jede Quelle wird nur ein paarmal am Tag gefragt.',
    '你所在位置附近未来几天的活动，来自 Kulturklik 和巴斯克旅游日历（巴斯克地区和纳瓦拉）、穆尔西亚市政府活动日历（穆尔西亚），均无需密钥，以及 Ticketmaster（各地，需免费密钥），合并去重；还有你关注的艺人和节目的下一场演出。每个数据源每天只查询几次。',
    '你所在位置附近未來幾天的活動，來自 Kulturklik 和巴斯克旅遊日曆（巴斯克地區和納瓦拉）、穆爾西亞市政府活動日曆（穆爾西亞），均無需金鑰，以及 Ticketmaster（各地，需免費金鑰），合併去重；還有你關注的藝人和節目的下一場演出。每個資料來源每天只查詢幾次。',
  ),
  options: sourceOptions,
  intervalMs: 30 * MIN,
  minIntervalMs: 10 * MIN,
  timeoutMs: 2 * MIN,
  background: true,
  async read(ctx) {
    return readEvents({
      options: ctx.options as SourceOptions,
      now: ctx.now,
      locale: ctx.locale,
      cacheDir: ctx.cacheDir,
      dataDir: ctx.dataDir,
      signal: ctx.signal,
      log: ctx.log,
      ...(ctx.location ? { location: ctx.location } : {}),
    });
  },
  alerts: ({ data, now }) => watchAlerts(data, now),
  demo: ({ now, locale }) => demoEvents(now, locale),
  choices: {
    venues: (data) => {
      const count = new Map<string, { n: number; town?: string }>();
      for (const e of data.events) if (e.venue) count.set(e.venue, { n: (count.get(e.venue)?.n ?? 0) + 1, ...(e.town ? { town: e.town } : {}) });
      return [...count.entries()].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0])).slice(0, 80).map(([value, v]) => ({ value, ...(v.town ? { group: v.town } : {}) }));
    },
  },
});
