/**
 * What every widget draws or writes the same way: the icon of each kind of
 * event (fonts have no emoji: canvas paths on a 24-unit grid, as Lucide's),
 * when an event is ("20:30", "Sat 19:00", "12 Dec", "until 14 Dec"), how
 * long until it ("3 h 20", "12 days"), its price ("Free", "15–34 €"), the
 * credit line the sources' licences ask for, and the messages for a widget
 * with nothing to show.
 */
import type { Graphics, RenderContext } from '@kiosko/sdk';
import { dayLabel, dayOf, daysBetween, weekdayLabel } from './dates.ts';
import { L } from './i18n.ts';
import { PROVIDERS } from './providers/index.ts';
import type { AgendaEvent, Category, EventsData, Price, ProviderId } from './types.ts';
import { numberFormat } from './intl.ts';

type Ctx = Pick<RenderContext<any, any>, 'kit' | 'theme' | 't' | 'fmt' | 'locale' | 'plural'>;

/** The locale Intl writes dates and money in for Kiosko's language. */
export const intlLocale = (locale: string) => (locale === 'zh-Hant' ? 'zh-TW' : locale === 'zh-Hans' ? 'zh-CN' : locale);

/** A kind of event, drawn in a box of side `s` centred at (cx, cy). */
export function drawCategory(g: Graphics, c: Category, cx: number, cy: number, s: number, color: string): void {
  g.save();
  g.translate(cx - s / 2, cy - s / 2);
  g.scale(s / 24, s / 24);
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = 2;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const line = (...pts: number[]) => {
    g.beginPath();
    g.moveTo(pts[0]!, pts[1]!);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i]!, pts[i + 1]!);
    g.stroke();
  };
  const circle = (x: number, y: number, r: number, fill = false) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    if (fill) g.fill();
    else g.stroke();
  };
  const rect = (x: number, y: number, w: number, h: number, r: number) => {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.stroke();
  };
  switch (c) {
    case 'concert':
      line(9, 18, 9, 5, 21, 3, 21, 16);
      circle(6, 18, 3);
      circle(18, 16, 3);
      break;
    case 'theatre':
      // A mask: wide brow, narrow chin, two eyes and a smile.
      g.beginPath();
      g.moveTo(4, 4.5);
      g.quadraticCurveTo(12, 1.5, 20, 4.5);
      g.lineTo(19.5, 12);
      g.quadraticCurveTo(18.5, 20.5, 12, 21.5);
      g.quadraticCurveTo(5.5, 20.5, 4.5, 12);
      g.closePath();
      g.stroke();
      line(7.5, 9, 10, 9.5);
      line(14, 9.5, 16.5, 9);
      g.beginPath();
      g.arc(12, 13, 3.5, 0.15 * Math.PI, 0.85 * Math.PI);
      g.stroke();
      break;
    case 'dance':
      circle(14, 4, 2);
      line(13, 8, 11, 14, 14, 17, 12, 22);
      line(5, 9, 12, 9.5, 19, 6);
      line(11, 14, 6, 18);
      break;
    case 'exhibition':
      rect(3, 3, 18, 18, 2);
      circle(9, 9, 2);
      line(21, 15, 16, 10, 5, 21);
      break;
    case 'kids':
      // A toy brick.
      rect(3, 10, 18, 10, 2);
      rect(5.5, 6, 5, 4, 1);
      rect(13.5, 6, 5, 4, 1);
      break;
    case 'festival':
      // A tent with its pennant.
      line(2, 21, 12, 6, 22, 21);
      line(2, 21, 22, 21);
      line(9, 21, 12, 15.5, 15, 21);
      line(12, 6, 12, 2);
      g.beginPath();
      g.moveTo(12, 2);
      g.lineTo(16, 3.25);
      g.lineTo(12, 4.5);
      g.fill();
      break;
    case 'film':
      rect(3, 3, 18, 18, 2);
      line(7, 3, 7, 21);
      line(17, 3, 17, 21);
      line(3, 12, 21, 12);
      line(3, 7.5, 7, 7.5);
      line(3, 16.5, 7, 16.5);
      line(17, 7.5, 21, 7.5);
      line(17, 16.5, 21, 16.5);
      break;
    case 'talk':
      rect(9, 2, 6, 12, 3);
      g.beginPath();
      g.moveTo(19, 10);
      g.lineTo(19, 12);
      g.arc(12, 12, 7, 0, Math.PI);
      g.lineTo(5, 10);
      g.stroke();
      line(12, 19, 12, 22);
      break;
    case 'fair':
      g.beginPath();
      g.moveTo(6, 2);
      g.lineTo(3, 6);
      g.lineTo(3, 20);
      g.quadraticCurveTo(3, 22, 5, 22);
      g.lineTo(19, 22);
      g.quadraticCurveTo(21, 22, 21, 20);
      g.lineTo(21, 6);
      g.lineTo(18, 2);
      g.closePath();
      g.stroke();
      line(3, 6, 21, 6);
      g.beginPath();
      g.arc(12, 10, 4, 0, Math.PI);
      g.stroke();
      break;
    case 'sport':
      g.beginPath();
      g.moveTo(7, 3);
      g.lineTo(17, 3);
      g.lineTo(17, 9);
      g.arc(12, 9, 5, 0, Math.PI);
      g.closePath();
      g.stroke();
      g.beginPath();
      g.moveTo(7, 5);
      g.lineTo(4, 5);
      g.quadraticCurveTo(4, 10, 7.5, 10.5);
      g.moveTo(17, 5);
      g.lineTo(20, 5);
      g.quadraticCurveTo(20, 10, 16.5, 10.5);
      g.stroke();
      line(12, 14, 12, 18);
      line(8, 21, 16, 21);
      line(9, 18, 15, 18);
      break;
    default:
      rect(3, 4, 18, 18, 2);
      line(3, 10, 21, 10);
      line(8, 2, 8, 6);
      line(16, 2, 16, 6);
  }
  g.restore();
}

export const TODAY = L('today', 'hoy', 'heute', '今天', '今天');
export const TOMORROW = L('tomorrow', 'mañana', 'morgen', '明天', '明天');
const UNTIL = L('until {day}', 'hasta el {day}', 'bis {day}', '至 {day}', '至 {day}');

/** "until 14 Dec": what is already on, by its last day. */
export const untilDay = (ctx: Ctx, e: AgendaEvent) => ctx.t(UNTIL).replace('{day}', dayLabel(e.endDate ?? e.date, intlLocale(ctx.locale), { weekday: false }));
const FREE = L('Free', 'Gratis', 'Frei', '免费', '免費');
export const CANCELLED = L('cancelled', 'cancelado', 'abgesagt', '已取消', '已取消');
export const POSTPONED = L('postponed', 'aplazado', 'verschoben', '已延期', '已延期');
const DAYS: Record<string, { one?: string; other: string }> = {
  en: { one: '{n} day', other: '{n} days' },
  es: { one: '{n} día', other: '{n} días' },
  de: { one: '{n} Tag', other: '{n} Tage' },
  'zh-Hans': { other: '{n} 天' },
  'zh-Hant': { other: '{n} 天' },
};

/**
 * When an event is, in two parts: the day ("today", "tomorrow", "Sat",
 * "12 Dec", "until 14 Dec" for what is already on) and the time, if known.
 * `long` writes days further than a week with their weekday.
 */
export function whenParts(ctx: Ctx, e: AgendaEvent, now: number, o: { long?: boolean } = {}): { day: string; time?: string } {
  const today = dayOf(now);
  const time = e.timed ? ctx.fmt.time(e.start) : undefined;
  const locale = intlLocale(ctx.locale);
  if (e.date < today) return { day: untilDay(ctx, e) };
  const d = daysBetween(today, e.date);
  const day = d === 0 ? ctx.t(TODAY) : d === 1 ? ctx.t(TOMORROW) : d < 7 ? (o.long ? dayLabel(e.date, locale) : weekdayLabel(e.date, locale)) : dayLabel(e.date, locale, { weekday: !!o.long });
  return { day, ...(time ? { time } : {}) };
}

const NOW = L('now', 'ahora', 'jetzt', '正在进行', '正在進行');
const ON_NOW = L('on now', 'en curso', 'läuft', '进行中', '進行中');

/**
 * How long until it starts: "3 h 20" today, then "tomorrow", "12 days";
 * "now" once a timed one has begun, "today" for one with no time, and
 * "on now" for what opened before today.
 */
export function countdown(ctx: Ctx, e: AgendaEvent, now: number): string {
  const today = dayOf(now);
  if (e.date < today) return ctx.t(ON_NOW);
  const d = daysBetween(today, e.date);
  if (e.timed) {
    const ms = e.start - now;
    if (ms <= 60_000) return ctx.t(NOW);
    if (d === 0 || ms < 12 * 3600_000) return ctx.fmt.duration(ms, { round: 'up' });
  }
  if (d === 0) return ctx.t(TODAY);
  if (d === 1) return ctx.t(TOMORROW);
  return ctx.plural(d, DAYS);
}

/** Money as the user's language writes it, a range as one ("15–34 €", "€15–34"). */
export function money(locale: string, currency: string, min: number, max: number): string {
  const frac = (n: number) => (Number.isInteger(n) ? 0 : 2);
  const digits = Math.max(frac(min), frac(max));
  try {
    const nf = numberFormat(locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
    if (min === max) return nf.format(min);
    const plain = numberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
    const parts = nf.formatToParts(max);
    const isNum = (t: string) => t === 'integer' || t === 'group' || t === 'decimal' || t === 'fraction';
    const first = parts.findIndex((p) => isNum(p.type));
    let last = first;
    while (last + 1 < parts.length && isNum(parts[last + 1]!.type)) last++;
    return [...parts.slice(0, first).map((p) => p.value), `${plain.format(min)}–${plain.format(max)}`, ...parts.slice(last + 1).map((p) => p.value)].join('');
  } catch {
    return min === max ? `${min} ${currency}` : `${min}–${max} ${currency}`;
  }
}

/** "Free", "12 €", "15–34 €"; nothing when the source didn't say. */
export function priceText(ctx: Ctx, p: Price | undefined): string | undefined {
  if (!p) return undefined;
  if (p.free) return ctx.t(FREE);
  if (p.min === undefined) return undefined;
  return money(intlLocale(ctx.locale), p.currency ?? 'EUR', p.min, p.max ?? p.min);
}

/**
 * The credit the sources ask for: "Kulturklik · Turismo Euskadi · Open Data
 * Euskadi · Ayuntamiento de Murcia (eventos.murcia.es) · Ticketmaster", and
 * a shorter one for a narrow tile.
 */
export function credits(ids: ProviderId[]): { long: string; short: string } {
  const basque = [ids.includes('kulturklik') ? 'Kulturklik' : '', ids.includes('euskadi') ? 'Turismo Euskadi' : ''].filter(Boolean);
  const murcia = ids.includes('murcia');
  const tm = ids.includes('ticketmaster') ? ['Ticketmaster'] : [];
  return {
    long: [...basque, ...(basque.length ? ['Open Data Euskadi'] : []), ...(murcia ? ['Ayuntamiento de Murcia (eventos.murcia.es)'] : []), ...tm].join(' · '),
    short: [...(ids.includes('kulturklik') ? ['Kulturklik'] : basque.length ? ['Open Data Euskadi'] : []), ...(murcia ? ['Ayto. de Murcia'] : []), ...tm].join(' · '),
  };
}

/** The credit line, right-aligned at the bottom of `box`, as long as it fits; returns its height (0 if none fits). */
export function drawCredit(g: Graphics, ctx: Ctx, ids: ProviderId[], box: { x: number; y: number; w: number; h: number }, size: number): number {
  const c = credits(ids);
  const font = { size, family: ctx.theme.fonts.sans, color: ctx.theme.colors.inkFaint, align: 'right' as const };
  for (const text of [c.long, c.short]) {
    if (!text) continue;
    if (ctx.kit.measureTracked(g, text, font) <= box.w) {
      ctx.kit.drawTracked(g, text, box.x + box.w, box.y + box.h - size * 0.35, font);
      return Math.round(size * 1.6);
    }
  }
  return 0;
}

/** "1.2 km", "12 km". */
export const kmText = (locale: string, km: number) => `${numberFormat(intlLocale(locale), { maximumFractionDigits: km < 10 ? 1 : 0 }).format(km)} km`;

/** One line of when: the time alone for today, "Sat 21:00", "tomorrow 12:00", "12 Dec", "until 14 Dec". */
export function whenText(ctx: Ctx, e: AgendaEvent, now: number): string {
  const w = whenParts(ctx, e, now);
  if (w.time && e.date === dayOf(now)) return w.time;
  return w.time ? `${w.day} ${w.time}` : w.day;
}

/** A line through a text that is off (a cancelled event). */
export function strike(g: Graphics, x: number, y: number, w: number, size: number, color: string): void {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = Math.max(1, size * 0.08);
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w, y);
  g.stroke();
  g.restore();
}

/** A fact of a row's second line, with a shorter form for when it doesn't fit. */
export interface Fact {
  text: string;
  color: string;
  alt?: Fact;
}

/**
 * Facts in a row, left to right, each one whole or not at all, with " · "
 * between them; returns where it ended.
 */
export function drawFacts(g: Graphics, ctx: Ctx, facts: Fact[], x0: number, y: number, maxX: number, size: number): number {
  const font = { size, family: ctx.theme.fonts.sans };
  const sep = ' · ';
  let x = x0;
  for (const first of facts) {
    const lead = x > x0 ? sep : '';
    // The fact, or its shorter form ("Zalla" for "Zalla Zine-Antzokia"), or nothing.
    const f = [first, first.alt].find((c): c is Fact => !!c && x + ctx.kit.measureTracked(g, lead + c.text, font) <= maxX);
    if (!f) continue;
    const w = ctx.kit.measureTracked(g, lead + f.text, font);
    if (lead) ctx.kit.drawTracked(g, lead, x, y, { ...font, color: ctx.theme.colors.inkFaint });
    ctx.kit.drawTracked(g, f.text, x + ctx.kit.measureTracked(g, lead, font), y, { ...font, color: f.color });
    x += w;
  }
  return x;
}

export const SET_PLACE = L(
  'Set your place in Settings to see what’s on around it',
  'Pon tu lugar en Ajustes para ver lo que hay cerca',
  'Lege deinen Ort in den Einstellungen fest, um zu sehen, was in der Nähe los ist',
  '在“设置”中设置你的位置，即可查看附近的活动',
  '在「設定」中設定你的位置，即可查看附近的活動',
);
export const NO_SOURCE_HERE = L(
  'No agenda covers your place yet: a Ticketmaster key in Settings → Data sources → Events adds concerts and shows anywhere',
  'Ninguna agenda cubre tu lugar aún: una clave de Ticketmaster en Ajustes → Fuentes de datos → Eventos añade conciertos y espectáculos en cualquier sitio',
  'Noch kein Kalender deckt deinen Ort ab: Ein Ticketmaster-Schlüssel unter Einstellungen → Datenquellen → Veranstaltungen bringt Konzerte und Shows überall',
  '目前没有日历覆盖你的位置：在“设置 → 数据源 → 活动”中填入 Ticketmaster 密钥，即可获取各地的音乐会和演出',
  '目前沒有日曆涵蓋你的位置：在「設定 → 資料來源 → 活動」中填入 Ticketmaster 金鑰，即可取得各地的音樂會和演出',
);
export const UNREACHABLE = L('Can’t reach {source} right now', 'Ahora no se puede consultar {source}', '{source} ist gerade nicht erreichbar', '暂时无法连接 {source}', '暫時無法連線 {source}');

/** Why a widget has nothing to show, when it is something to fix or wait for; undefined when there is simply nothing on. */
export function problemOf(ctx: Ctx, data: EventsData | undefined): string | undefined {
  if (!data) return undefined;
  if (data.notes.includes('no-place')) return ctx.t(SET_PLACE);
  if (data.notes.includes('no-source-here')) return ctx.t(NO_SOURCE_HERE);
  if (!data.events.length && data.problems.length) return ctx.t(UNREACHABLE).replace('{source}', [...new Set(data.problems.map((p) => PROVIDERS[p.provider].short))].join(', '));
  return undefined;
}

/**
 * A message in place of the list: wrapped on as many lines as the box
 * holds (a setup hint is a sentence; `drawEmpty` would cut it to one line).
 */
export function drawMessage(g: Graphics, ctx: Ctx & { box: { x: number; y: number; w: number; h: number } }, text: string): void {
  const { box, kit, theme } = ctx;
  const size = Math.max(10, Math.round(Math.min(30, box.h * 0.22, box.w * 0.075)));
  const font = { size, family: theme.fonts.sans, color: theme.colors.inkDim };
  const lineH = Math.round(size * 1.3);
  const lines = kit.wrapLines(g, text, box.w, Math.max(1, Math.floor(box.h / lineH)), font);
  lines.forEach((l, i) => kit.drawTracked(g, l, box.x, box.y + size * 1.05 + i * lineH, font));
}
