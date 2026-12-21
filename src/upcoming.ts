/**
 * `events/upcoming`: what's on, soonest first. Each row: the kind of event
 * (an icon), when ("20:30" today, "Sat 21:00", "12 Dec"), the title, and
 * the price and the venue as far as they fit whole; two lines on a tall
 * tile, with the town and how far it is. Coming up, today or this weekend,
 * filtered by kind, price, venue and words. What the user follows is marked
 * in the accent colour; what was cancelled, struck through.
 */
import { defineWidget, drawMore, listLayout, listOptions, t, type Graphics, type Infer, type RenderContext } from '@kiosko/sdk';
import { dayLabel, dayOf, dayRange, daysBetween } from './dates.ts';
import { demoEvents } from './demo.ts';
import { CANCELLED, POSTPONED, TODAY, TOMORROW, drawCategory, drawCredit, drawFacts, drawMessage, intlLocale, type Fact, kmText, priceText, problemOf, strike, untilDay, whenText } from './draw.ts';
import { L } from './i18n.ts';
import { filterFields, pickEvents, whenField, windowOf, type When } from './pick.ts';
import { SOURCE } from './source.ts';
import type { AgendaEvent, EventsData } from './types.ts';

export const NOTHING: Record<When, ReturnType<typeof L>> = {
  soon: L('Nothing on around you', 'No hay nada cerca', 'In deiner Nähe ist nichts los', '附近暂无活动', '附近暫無活動'),
  today: L('Nothing on today around you', 'Hoy no hay nada cerca', 'Heute ist in deiner Nähe nichts los', '今天附近没有活动', '今天附近沒有活動'),
  tomorrow: L('Nothing on tomorrow around you', 'Mañana no hay nada cerca', 'Morgen ist in deiner Nähe nichts los', '明天附近没有活动', '明天附近沒有活動'),
  weekend: L('Nothing on this weekend around you', 'No hay nada cerca este fin de semana', 'Dieses Wochenende ist in deiner Nähe nichts los', '本周末附近没有活动', '本週末附近沒有活動'),
};
const HEADER: Record<When, ReturnType<typeof L> | null> = {
  soon: null,
  today: L('Today', 'Hoy', 'Heute', '今天', '今天'),
  tomorrow: L('Tomorrow', 'Mañana', 'Morgen', '明天', '明天'),
  weekend: L('This weekend', 'Este fin de semana', 'Dieses Wochenende', '本周末', '本週末'),
};

export const upcomingOptions = t.object({
  when: whenField,
  ...filterFields,
  ...listOptions({ layouts: ['one-line', 'detailed'] }),
});

type Ctx = RenderContext<Infer<typeof upcomingOptions>, undefined>;

const statusOf = (ctx: Ctx, e: AgendaEvent) => (e.cancelled ? { text: ctx.t(CANCELLED), color: ctx.theme.colors.alert } : e.postponed ? { text: ctx.t(POSTPONED), color: ctx.theme.colors.warn } : null);

/** A row of the list: a day's heading (when the list is grouped by day) or an event. */
type Item = { day: string } | { e: AgendaEvent };

/** The day an event is listed under: its own, or today for what is already on. */
const dayOfEvent = (e: AgendaEvent, today: string) => (e.date < today ? today : e.date);

/** "today", "tomorrow", "sat, 6 dec". */
function dayHeading(ctx: Ctx, day: string, now: number): string {
  const d = daysBetween(dayOf(now), day);
  return d === 0 ? ctx.t(TODAY) : d === 1 ? ctx.t(TOMORROW) : dayLabel(day, intlLocale(ctx.locale));
}

/**
 * When, in the row's own column. Where the day is said above it (under a
 * day's heading, or in a list of today's or tomorrow's) only the time, or
 * nothing for an all-day event; elsewhere the day too.
 */
function rowWhen(ctx: Ctx, e: AgendaEvent, day: string | null): string {
  if (day === null) return whenText(ctx, e, ctx.now);
  return e.timed && e.date >= day ? ctx.fmt.time(e.start) : '';
}

/** "until 14 Dec", beside the title, for what is already on by the day the list is about (today, unless it's tomorrow's). */
function untilText(ctx: Ctx, e: AgendaEvent, day: string | null): string | null {
  return e.date < (day ?? dayOf(ctx.now)) ? untilDay(ctx, e) : null;
}

function drawRow(g: Graphics, ctx: Ctx, e: AgendaEvent, row: { x: number; y: number; w: number; h: number }, s: { text: number; detail: number; whenW: number }, detailed: boolean, day: string | null): void {
  const { kit, theme } = ctx;
  const off = e.cancelled || e.postponed;
  const lineH = detailed ? row.h * 0.52 : row.h;
  const cy = row.y + lineH / 2;
  const base = (size: number) => cy + size * 0.36;
  const iconS = Math.round(Math.min(lineH * 0.8, s.text * 1.15));
  const iconBox = detailed ? Math.min(row.h * 0.62, iconS * 1.35) : iconS;
  drawCategory(g, e.category, row.x + iconBox / 2, detailed ? row.y + row.h / 2 : cy, iconBox, e.follows ? theme.colors.accent : off ? theme.colors.inkFaint : theme.colors.inkDim);
  const gap = Math.round(s.text * 0.55);
  const x0 = row.x + iconBox + gap;
  const right = row.x + row.w;
  const status = statusOf(ctx, e);
  const when = rowWhen(ctx, e, day);
  const until = untilText(ctx, e, day);
  const price = priceText(ctx, e.price);
  const bold = { size: s.text, family: theme.fonts.sansBold };
  const titleFont = { size: s.text, family: detailed ? theme.fonts.sansBold : theme.fonts.sans, color: off ? theme.colors.inkFaint : theme.colors.ink };
  // The title keeps room for about seven letters; whatever would take it goes, whole.
  const minTitle = s.text * 4.5;

  if (!detailed) {
    // [icon] [when] title … venue · price
    if (when) kit.drawTracked(g, when, x0, base(s.text), { ...bold, color: off ? theme.colors.inkFaint : theme.colors.ink });
    const tx = x0 + (s.whenW ? s.whenW + gap : 0);
    let end = right;
    const small = { size: Math.round(s.text * 0.8), family: theme.fonts.sans };
    const extras = [
      status ?? (price ? { text: price, color: e.price?.free ? theme.colors.ok : theme.colors.inkDim } : null),
      until ? { text: until, color: theme.colors.inkDim } : null,
      e.venue && row.w >= 620 ? { text: e.venue, color: theme.colors.inkFaint, yields: true } : null,
    ].filter((x): x is { text: string; color: string; yields?: boolean } => !!x);
    // The venue only beside a title it leaves whole: what's on reads before where.
    const titleW = kit.measureTracked(g, e.title, titleFont);
    for (const x of extras) {
      const w = kit.measureTracked(g, x.text, small);
      if (end - w - gap < tx + (x.yields ? titleW : minTitle)) continue;
      kit.drawTracked(g, x.text, end, base(small.size), { ...small, color: x.color, align: 'right' });
      end -= w + gap;
    }
    const title = kit.truncate(g, e.title, Math.max(0, end - tx), titleFont);
    kit.drawTracked(g, title, tx, base(s.text), titleFont);
    if (e.cancelled) strike(g, tx, cy, kit.measureTracked(g, title, titleFont), s.text, theme.colors.inkFaint);
    return;
  }

  // Detailed: the title and, right, when; under them, the venue, the town, how far, the price.
  const whenShown = status?.text ?? (when || until || '');
  const ww = whenShown ? kit.measureTracked(g, whenShown, bold) + gap : 0;
  if (whenShown) kit.drawTracked(g, whenShown, right, base(s.text), { ...bold, color: status ? status.color : until && !when ? theme.colors.inkDim : theme.colors.ink, align: 'right' });
  const title = kit.truncate(g, e.title, Math.max(0, right - ww - x0), titleFont);
  kit.drawTracked(g, title, x0, base(s.text), titleFont);
  if (e.cancelled) strike(g, x0, cy, kit.measureTracked(g, title, titleFont), s.text, theme.colors.inkFaint);
  const facts: Fact[] = [];
  const town = e.town ? { text: e.town, color: theme.colors.inkDim } : undefined;
  // The venue, or the town where it doesn't fit; the town after it too, unless the venue's name has it.
  if (e.venue) facts.push({ text: e.venue, color: theme.colors.inkDim, ...(town && e.venue.includes(town.text) ? { alt: town } : {}) });
  if (town && !(e.venue ?? '').includes(town.text)) facts.push(town);
  if (e.km !== undefined) facts.push({ text: kmText(ctx.locale, e.km), color: theme.colors.inkFaint });
  if (price) facts.push({ text: price, color: e.price?.free ? theme.colors.ok : theme.colors.inkDim });
  if (status && when) facts.push({ text: when, color: theme.colors.inkFaint });
  drawFacts(g, ctx, facts, x0, row.y + lineH + (row.h - lineH) * 0.45 + s.detail * 0.36, right, s.detail);
}

const SIZES = { 'one-line': { min: 26, max: 54 }, detailed: { min: 52, max: 104 } };
const auto = (b: { w: number; h: number }, n: number) => (b.h / n >= 64 && b.w >= 220 ? ('detailed' as const) : ('one-line' as const));

function render(g: Graphics, ctx: Ctx): void {
  const { box, kit, theme, options, now } = ctx;
  const data = ctx.sources[SOURCE] as EventsData | undefined;
  const why = problemOf(ctx, data);
  if (why) return drawMessage(g, ctx, why);
  const all = pickEvents(data, options, now);
  if (!all.length) return drawMessage(g, ctx, ctx.t(NOTHING[options.when]));

  let top = box.y;
  // Today, tomorrow or this weekend: say which days, where there's room.
  const header = HEADER[options.when];
  if (header && box.h >= 150) {
    const size = Math.max(11, Math.min(20, Math.round(box.h * 0.06)));
    const win = windowOf(options.when, now);
    const locale = intlLocale(ctx.locale);
    const days = win.from === win.to ? dayLabel(win.from, locale) : dayRange(win.from, win.to, locale);
    const font = { size, family: theme.fonts.sansBold, color: theme.colors.inkDim, ink: true };
    kit.drawTracked(g, kit.truncate(g, `${ctx.t(header)} · ${days}`, box.w, font), box.x, top + size, font);
    top += Math.round(size * 1.7);
  }
  // The credit the sources ask for, under the rows (on a tile tall enough to have a footer at all).
  const footSize = Math.max(10, Math.min(15, Math.round(box.h * 0.045)));
  const footH = box.h >= 120 && data?.credits.length ? Math.round(footSize * 1.6) : 0;
  const list = { x: box.x, y: top, w: box.w, h: box.y + box.h - top - footH };

  // A long bar gets columns (soonest first, down then across), so the rows can be big enough to read across the room.
  const columns = list.w >= 900 && list.w / list.h > 2.4 ? Math.max(1, Math.min(3, Math.floor(list.w / 560))) : 1;
  const colGap = columns > 1 ? Math.round(list.w * 0.03) : 0;
  const col = { ...list, w: (list.w - colGap * (columns - 1)) / columns };

  // Grouped under each day's heading when there's room for a few rows and more than one day.
  const today = dayOf(now);
  const days = new Set(all.map((e) => dayOfEvent(e, today)));
  const flat = listLayout(col, Math.ceil(all.length / columns), options, { sizes: SIZES, auto });
  const grouped = options.when !== 'today' && options.when !== 'tomorrow' && days.size > 1 && flat.rows.length >= 4;
  // The day the rows' times are on, when it's said above them: each heading's, or the whole list's.
  const oneDay = options.when === 'today' || options.when === 'tomorrow' ? windowOf(options.when, now).from : null;
  const shownDay = grouped ? today : oneDay;
  const items: Item[] = [];
  if (grouped) {
    let last = '';
    for (const e of all) {
      const d = dayOfEvent(e, today);
      if (d !== last) items.push({ day: (last = d) });
      items.push({ e });
    }
  } else items.push(...all.map((e) => ({ e })));
  const plan = grouped ? listLayout(col, Math.ceil(items.length / columns), options, { sizes: SIZES, auto }) : flat;
  const rows = plan.rows.length;
  // The rows of each column; one that starts in the middle of a day repeats its heading. A heading never ends a column.
  const cols: Item[][] = [[]];
  let day = '';
  for (const it of items) {
    if ('day' in it) day = it.day;
    let c = cols[cols.length - 1]!;
    const full = c.length >= rows || ('day' in it && c.length >= rows - 1);
    if (full) {
      if (cols.length === columns) break;
      cols.push((c = []));
      if (grouped && 'e' in it) c.push({ day });
    }
    c.push(it);
  }
  for (const c of cols) while (c.length && 'day' in c[c.length - 1]!) c.pop();
  const events = cols.flat().flatMap((it) => ('e' in it ? [it.e] : []));
  const detailed = plan.layout === 'detailed';
  const text = Math.round(Math.max(11, detailed ? plan.rowH * 0.32 : plan.textSize));
  const detail = Math.round(Math.max(10, detailed ? plan.rowH * 0.24 : plan.detailSize));
  const whenW = detailed ? 0 : Math.max(0, ...events.map((e) => kit.measureTracked(g, rowWhen(ctx, e, shownDay), { size: text, family: theme.fonts.sansBold })));
  cols.forEach((c, ci) => {
    const dx = ci * (col.w + colGap);
    c.forEach((it, i) => {
      const r = { ...plan.rows[i]!, x: plan.rows[i]!.x + dx };
      if ('day' in it) {
        const size = Math.max(10, Math.round(Math.min(text * 0.8, r.h * 0.5)));
        // By its ink: a "J" (JUE) paints left of its start, past the tile's edge.
        const font = { size, family: theme.fonts.sansBold, color: theme.colors.inkDim, smallCaps: true, ink: true };
        kit.drawTracked(g, kit.truncate(g, dayHeading(ctx, it.day, now), r.w, font), r.x, r.y + r.h * 0.62 + size * 0.36, font);
        return;
      }
      drawRow(g, ctx, it.e, r, { text, detail, whenW }, detailed, shownDay);
      const next = c[i + 1];
      if (next && 'e' in next) {
        g.fillStyle = theme.colors.surfaceEdge;
        g.fillRect(r.x, r.y + r.h - 0.5, r.w, 1);
      }
    });
  });
  // "+N more" under the last column.
  const more = plan.more && { ...plan.more, x: plan.more.x + (cols.length - 1) * (col.w + colGap), w: col.w };
  drawMore(g, ctx, { hidden: all.length - events.length, more }, { indent: 0 });
  if (footH && data) drawCredit(g, ctx, data.credits, { x: box.x, y: box.y + box.h - footH, w: box.w, h: footH }, footSize);
}

export const upcoming = defineWidget<typeof upcomingOptions, undefined>({
  id: 'upcoming',
  name: L('What’s on', 'Agenda', 'Was ist los', '近期活动', '近期活動'),
  description: L(
    'Concerts, theatre, dance and plans around your place, soonest first: when, what, where and how much, with an icon for each kind. Coming up, today or this weekend; only the kinds, venues, words or prices you want.',
    'Conciertos, teatro, danza y planes cerca de tu lugar, lo más próximo primero: cuándo, qué, dónde y cuánto cuesta, con un icono para cada tipo. Próximamente, hoy o este fin de semana; solo los tipos, salas, palabras o precios que quieras.',
    'Konzerte, Theater, Tanz und Ausflüge in deiner Nähe, das Nächste zuerst: wann, was, wo und wie teuer, mit einem Symbol für jede Art. Demnächst, heute oder dieses Wochenende; nur die Arten, Orte, Wörter oder Preise, die du willst.',
    '你所在位置附近的音乐会、戏剧、舞蹈和其他活动，最近的排在前面：时间、内容、地点和价格，每种类型配有图标。可选即将举行、今天或本周末；只显示你想要的类型、场馆、关键词或价位。',
    '你所在位置附近的音樂會、戲劇、舞蹈和其他活動，最近的排在前面：時間、內容、地點和價格，每種類型配有圖示。可選即將舉行、今天或本週末；只顯示你想要的類型、場館、關鍵字或價位。',
  ),
  icon: 'calendar-days',
  category: 'info',
  tags: ['events', 'agenda', 'concerts', 'theatre', 'what’s on', 'weekend', 'culture'],
  size: { min: { w: 240, h: 90 }, preferred: { w: 600, h: 320 } },
  sources: [SOURCE],
  options: upcomingOptions,
  redraw: 'minute',
  empty: ({ sources, options, now }) => {
    const data = sources[SOURCE] as EventsData | undefined;
    if (!data || data.notes.length || (!data.events.length && data.problems.length)) return false;
    return pickEvents(data, options, now).length === 0;
  },
  demo: ({ now, locale }) => ({ sources: { [SOURCE]: demoEvents(now, locale) } }),
  render: (g, ctx) => render(g, ctx as Ctx),
});
