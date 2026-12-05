/**
 * What a widget shows of the source's agenda: its own filters (when, what
 * kind, free or how much, which venues, which words), the same in the list
 * and in the spotlight, so a tile can be "free things for kids this weekend"
 * while another shows every concert.
 */
import { filterPatterns, matchFilter, t } from '@kiosko/sdk';
import { CATEGORIES, CATEGORY_NAMES } from './categories.ts';
import { addDays, dayOf, daysBetween, instantOf, weekendOf } from './dates.ts';
import { byStart } from './merge.ts';
import { L } from './i18n.ts';
import { LONG_RUN_DAYS, SOURCE } from './source.ts';
import { norm } from './text.ts';
import type { AgendaEvent, Category, EventsData } from './types.ts';

/** A timed event with no end is taken as over this long after it starts. */
export const STARTED_FOR_MS = 90 * 60_000;

export const WHEN = ['soon', 'today', 'tomorrow', 'weekend'] as const;
export type When = (typeof WHEN)[number];

export const whenField = t.enum(WHEN, {
  default: 'soon',
  label: L('When', 'Cuándo', 'Wann', '时间', '時間'),
  labels: {
    soon: L('Coming up', 'Próximamente', 'Demnächst', '即将举行', '即將舉行'),
    today: L('Today', 'Hoy', 'Heute', '今天', '今天'),
    tomorrow: L('Tomorrow', 'Mañana', 'Morgen', '明天', '明天'),
    weekend: L('This weekend', 'Este fin de semana', 'Dieses Wochenende', '本周末', '本週末'),
  },
  help: L(
    'This weekend: Friday to Sunday (the coming one from Monday to Thursday).',
    'Este fin de semana: de viernes a domingo (el próximo, de lunes a jueves).',
    'Dieses Wochenende: Freitag bis Sonntag (von Montag bis Donnerstag das kommende).',
    '本周末：周五至周日（周一至周四时指即将到来的周末）。',
    '本週末：週五至週日（週一至週四時指即將到來的週末）。',
  ),
});

export const filterFields = {
  categories: t.list(t.enum(CATEGORIES, { labels: CATEGORY_NAMES }), {
    label: L('Only these kinds', 'Solo estos tipos', 'Nur diese Arten', '仅这些类型', '僅這些類型'),
    help: L('Empty: every kind the source looks for.', 'Vacío: todos los que busca la fuente.', 'Leer: alle, nach denen die Quelle sucht.', '留空：数据源查找的全部类型。', '留空：資料來源查找的全部類型。'),
  }),
  onlyFree: t.boolean({ default: false, label: L('Only free ones', 'Solo gratis', 'Nur kostenlose', '仅免费活动', '僅免費活動') }),
  maxPrice: t.number({
    default: 0,
    min: 0,
    max: 1000,
    step: 1,
    unit: '€',
    label: L('At most this price', 'Como mucho este precio', 'Höchstens dieser Preis', '最高价格', '最高價格'),
    help: L(
      'By the cheapest ticket. 0: any price. What the source gives no price for is still shown.',
      'Por la entrada más barata. 0: cualquier precio. Lo que la fuente no pone precio se sigue mostrando.',
      'Nach dem günstigsten Ticket. 0: jeder Preis. Was ohne Preis in der Quelle steht, wird trotzdem gezeigt.',
      '按最低票价计算。0：不限价格。数据源未注明价格的活动仍会显示。',
      '依最低票價計算。0：不限價格。資料來源未註明價格的活動仍會顯示。',
    ),
  }),
  venues: t.filter({
    choices: { source: SOURCE, list: 'venues' },
    label: L('Venues or towns', 'Salas o municipios', 'Spielstätten oder Orte', '场馆或城镇', '場館或城鎮'),
    help: L(
      'Only these ("Kafe Antzokia", "Getxo"), or all but some ("!Bilborock"). Empty: all.',
      'Solo estas («Kafe Antzokia», «Getxo»), o todas menos algunas («!Bilborock»). Vacío: todas.',
      'Nur diese („Kafe Antzokia“, „Getxo“) oder alle außer einigen („!Bilborock“). Leer: alle.',
      '仅这些（“Kafe Antzokia”、“Getxo”），或排除某些（“!Bilborock”）。留空：全部。',
      '僅這些（「Kafe Antzokia」、「Getxo」），或排除某些（「!Bilborock」）。留空：全部。',
    ),
  }),
  keywords: t.filter({
    label: L('Words in the title', 'Palabras del título', 'Wörter im Titel', '标题关键词', '標題關鍵字'),
    help: L(
      'Only what has one of these words ("jazz", "flamenco"), or not ("!workshop"). Empty: all.',
      'Solo lo que tenga alguna de estas palabras («jazz», «flamenco»), o que no («!taller»). Vacío: todo.',
      'Nur, was eines dieser Wörter enthält („Jazz“, „Flamenco“), oder nicht („!Workshop“). Leer: alles.',
      '仅显示标题含这些词的活动（“jazz”、“flamenco”），或排除（“!workshop”）。留空：全部。',
      '僅顯示標題含這些詞的活動（「jazz」、「flamenco」），或排除（「!workshop」）。留空：全部。',
    ),
  }),
};

export interface PickOptions {
  when: When;
  categories?: string[];
  onlyFree?: boolean;
  maxPrice?: number;
  venues?: string[] | string;
  keywords?: string[] | string;
}

/** Whether the title has the words: "jazz" anywhere in it, accents and case aside; "!taller" not. */
export function matchWords(title: string, filter: string[] | string | undefined): boolean {
  const patterns = filterPatterns(filter);
  if (!patterns.length) return true;
  const text = ` ${norm(title)} `;
  const has = (p: string) => {
    const w = norm(p.replace(/\*/g, ' '));
    return !!w && text.includes(w);
  };
  const includes = patterns.filter((p) => !p.startsWith('!'));
  const excludes = patterns.filter((p) => p.startsWith('!')).map((p) => p.slice(1));
  if (excludes.some(has)) return false;
  return !includes.length || includes.some(has);
}

/** The first and last day `when` covers. */
export function windowOf(when: When, now: number): { from: string; to: string } {
  const today = dayOf(now);
  if (when === 'today') return { from: today, to: today };
  if (when === 'tomorrow') {
    const next = addDays(today, 1);
    return { from: next, to: next };
  }
  if (when === 'weekend') {
    const w = weekendOf(now);
    return { from: w.from < today ? today : w.from, to: w.to };
  }
  return { from: today, to: '9999-12-31' };
}

/** The local hour of a timed event ("19:30"). */
const hourOf = (at: number) => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** A timed event on a few days (a play on Thursday and Friday at 19:30): one performance each day, at the same hour. */
const isRun = (e: AgendaEvent) => e.timed && !!e.endDate && e.endDate > e.date && daysBetween(e.date, e.endDate) <= LONG_RUN_DAYS;

/**
 * The event as its next performance: a run whose first one has passed, as
 * today's or a later day's at the same hour, while there is one. Anything
 * else as it is.
 */
export function nextShow(e: AgendaEvent, now: number): AgendaEvent {
  if (!isRun(e) || e.start + STARTED_FOR_MS >= now) return e;
  const hour = hourOf(e.start);
  for (let day = dayOf(now); day <= e.endDate!; day = addDays(day, 1)) {
    const start = instantOf(day, hour);
    if (start + STARTED_FOR_MS >= now) return { ...e, date: day, start };
  }
  return e;
}

/**
 * A run in a window that starts on a later day (tomorrow's, the weekend's):
 * as its first performance in it, not today's.
 */
export function showFrom(e: AgendaEvent, day: string): AgendaEvent {
  if (!isRun(e) || e.date >= day || day > e.endDate!) return e;
  return { ...e, date: day, start: instantOf(day, hourOf(e.start)) };
}

/** Over: past its last day, or a timed event whose last performance started long enough ago. */
export function isOver(e: AgendaEvent, now: number): boolean {
  if ((e.endDate ?? e.date) < dayOf(now)) return true;
  if (!e.timed) return false;
  if (!e.endDate) return e.start + STARTED_FOR_MS < now;
  return isRun(e) && instantOf(e.endDate, hourOf(e.start)) + STARTED_FOR_MS < now;
}

/** The events a widget shows with these options, soonest first. */
export function pickEvents(data: EventsData | undefined, o: PickOptions, now: number): AgendaEvent[] {
  if (!data) return [];
  const win = windowOf(o.when, now);
  const kinds = (o.categories ?? []) as Category[];
  return data.events
    .map((e) => (win.from > dayOf(now) ? showFrom(nextShow(e, now), win.from) : nextShow(e, now)))
    .filter((e) => {
    if (isOver(e, now)) return false;
    if (e.date > win.to || (e.endDate ?? e.date) < win.from) return false;
    if (kinds.length && !kinds.includes(e.category)) return false;
    if (o.onlyFree && !e.price?.free) return false;
    if (o.maxPrice && !e.price?.free && e.price?.min !== undefined && e.price.min > o.maxPrice) return false;
    // One with neither venue nor town passes only a filter of exclusions.
    if (!matchFilter([e.venue, e.town].filter((v): v is string => !!v), o.venues)) return false;
    return matchWords(e.title, o.keywords);
  })
    .sort(byStart);
}
