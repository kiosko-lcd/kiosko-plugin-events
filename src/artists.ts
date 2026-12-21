/**
 * `events/artists`: the next dates of the artists and shows the user
 * follows, with how long until each ("3 h 20", "12 days"), where it is, and
 * when its tickets go on sale when the source says (Ticketmaster). Near the
 * moment the sale opens, it takes its tile over (the alert says it too).
 */
import { defineWidget, drawMore, listLayout, listOptions, t, type Graphics, type Infer, type RenderContext, type StateContext } from '@kiosko/sdk';
import { dayOf, daysBetween } from './dates.ts';
import { demoEvents } from './demo.ts';
import { CANCELLED, POSTPONED, countdown, drawCategory, drawCredit, drawFacts, drawMessage, type Fact, kmText, priceText, strike, whenParts } from './draw.ts';
import { L } from './i18n.ts';
import { byStart } from './merge.ts';
import { isOver, nextShow } from './pick.ts';
import { PRIORITY } from './providers/index.ts';
import { SOURCE } from './source.ts';
import type { AgendaEvent, EventsData } from './types.ts';

const MIN = 60_000;
/** Takes its tile over from this long before a followed sale opens… */
export const URGENT_BEFORE_MS = 10 * MIN;
/** …until this long after. */
export const URGENT_AFTER_MS = 60 * MIN;

export const ADD_ARTISTS = L(
  'Add the artists and shows you follow in Settings → Data sources → Events',
  'Añade los artistas y espectáculos que sigues en Ajustes → Fuentes de datos → Eventos',
  'Füge die Künstler und Shows, denen du folgst, unter Einstellungen → Datenquellen → Veranstaltungen hinzu',
  '在“设置 → 数据源 → 活动”中添加你关注的艺人和节目',
  '在「設定 → 資料來源 → 活動」中新增你關注的藝人和節目',
);
export const NO_DATES = L('No dates announced for your artists', 'Tus artistas no tienen fechas anunciadas', 'Deine Künstler haben keine Termine angekündigt', '你关注的艺人暂无演出日期', '你關注的藝人暫無演出日期');
const ON_SALE = L('on sale {when}', 'a la venta {when}', 'Vorverkauf {when}', '{when}开售', '{when}開賣');
const ON_SALE_NOW = L('on sale now', 'ya a la venta', 'jetzt im Verkauf', '已开售', '已開賣');
/** The same, short, beside the name on a one-line row. */
const ON_SALE_SHORT = L('sale {when}', 'venta {when}', 'VVK {when}', '{when}开售', '{when}開賣');

export const artistsOptions = t.object({
  perArtist: t.integer({
    default: 1,
    min: 0,
    max: 10,
    label: L('Dates of each', 'Fechas de cada uno', 'Termine pro Künstler', '每位艺人的场次', '每位藝人的場次'),
    help: L('Their next ones. 0: all.', 'Las próximas. 0: todas.', 'Die nächsten. 0: alle.', '最近的几场。0：全部。', '最近的幾場。0：全部。'),
  }),
  ...listOptions({ layouts: ['one-line', 'detailed'] }),
});

type Options = Infer<typeof artistsOptions>;
type Ctx = RenderContext<Options, undefined>;

/** The dates shown: the next ones of each name, soonest first. */
export function pickFollowed(data: EventsData | undefined, o: Pick<Options, 'perArtist'>, now: number): AgendaEvent[] {
  const count = new Map<string, number>();
  return (data?.followed ?? [])
    .map((e) => nextShow(e, now))
    .filter((e) => !isOver(e, now))
    .sort(byStart)
    .filter((e) => {
    const n = count.get(e.follows ?? '') ?? 0;
    if (o.perArtist && n >= o.perArtist) return false;
    count.set(e.follows ?? '', n + 1);
    return true;
  });
}

/** A followed sale opening about now. */
export const saleNow = (e: AgendaEvent, now: number) => !e.cancelled && e.onSaleAt !== undefined && now >= e.onSaleAt - URGENT_BEFORE_MS && now < e.onSaleAt + URGENT_AFTER_MS;

/** "on sale Tue 10:00", "on sale now"; nothing once it's been on sale a while, or when nobody said. */
function saleText(ctx: Ctx, e: AgendaEvent, now: number, short = false): { text: string; color: string } | null {
  const at = e.onSaleAt;
  if (at === undefined || e.cancelled) return null;
  if (now >= at) return now < at + 24 * 60 * MIN ? { text: ctx.t(ON_SALE_NOW), color: ctx.theme.colors.warn } : null;
  const d = daysBetween(dayOf(now), dayOf(at));
  const when = whenParts(ctx, { ...e, date: dayOf(at), start: at, timed: true }, now);
  return { text: ctx.t(short ? ON_SALE_SHORT : ON_SALE).replace('{when}', d > 60 ? when.day : `${when.day} ${when.time}`), color: ctx.theme.colors.accent };
}

function drawRow(g: Graphics, ctx: Ctx, e: AgendaEvent, row: { x: number; y: number; w: number; h: number }, s: { text: number; detail: number }, detailed: boolean): void {
  const { kit, theme, now } = ctx;
  const off = e.cancelled || e.postponed;
  const lineH = detailed ? row.h * 0.52 : row.h;
  const cy = row.y + lineH / 2;
  const base = (size: number) => cy + size * 0.36;
  const iconS = Math.round(Math.min(lineH * 0.8, s.text * 1.15));
  drawCategory(g, e.category, row.x + iconS / 2, cy, iconS, off ? theme.colors.inkFaint : theme.colors.accent);
  const gap = Math.round(s.text * 0.55);
  const x0 = row.x + iconS + gap;
  const right = row.x + row.w;
  // Right: how long until it, or what happened to it.
  const status = e.cancelled ? { text: ctx.t(CANCELLED), color: theme.colors.alert } : e.postponed ? { text: ctx.t(POSTPONED), color: theme.colors.warn } : { text: countdown(ctx, e, now), color: theme.colors.accent };
  const bold = { size: s.text, family: theme.fonts.sansBold };
  const sw = kit.measureTracked(g, status.text, bold);
  kit.drawTracked(g, status.text, right, base(s.text), { ...bold, color: status.color, align: 'right' });
  const nameFont = { size: s.text, family: theme.fonts.sansBold, color: off ? theme.colors.inkFaint : theme.colors.ink };
  const when = whenParts(ctx, e, now, { long: true });
  const sale = saleText(ctx, e, now);
  let end = right - sw - gap;
  if (!detailed) {
    // [icon] name … town · on sale … countdown
    const small = { size: Math.round(s.text * 0.8), family: theme.fonts.sans };
    // Each extra in its first form that fits whole: the sale (long, then short), the town (or else the venue).
    const dim = theme.colors.inkDim;
    const extras = [
      [sale, saleText(ctx, e, now, true)],
      row.w >= 420 ? [e.town ? { text: e.town, color: dim } : null, e.venue ? { text: e.venue, color: dim } : null] : [],
    ].map((forms) => forms.filter((x): x is { text: string; color: string } => !!x));
    for (const forms of extras) {
      for (const x of forms) {
        const w = kit.measureTracked(g, x.text, small);
        if (end - w - gap < x0 + s.text * 4.5) continue;
        kit.drawTracked(g, x.text, end, base(small.size), { ...small, color: x.color, align: 'right' });
        end -= w + gap;
        break;
      }
    }
  }
  // The name smaller rather than cut, down to two thirds; cut only past that.
  const who = e.follows ?? e.title;
  const fit = { ...nameFont, size: kit.fitSize(g, who, Math.max(1, end - x0), nameFont, Math.round(s.text * 0.66)) };
  const name = kit.truncate(g, who, Math.max(0, end - x0), fit);
  kit.drawTracked(g, name, x0, base(s.text), fit);
  if (e.cancelled) strike(g, x0, cy, kit.measureTracked(g, name, fit), fit.size, theme.colors.inkFaint);
  if (!detailed) return;
  // Under it: when, where, how far, the sale, the price.
  // The day, unless the countdown on the right already says it ("today").
  const facts: Fact[] = when.time || when.day !== status.text ? [{ text: when.time ? `${when.day} ${when.time}` : when.day, color: theme.colors.ink }] : [];
  // The sale whole, or short ("venta mañana 10:00") rather than left out after a long date.
  const saleShort = saleText(ctx, e, now, true);
  if (sale) facts.push({ ...sale, ...(saleShort ? { alt: saleShort } : {}) });
  const town = e.town ? { text: e.town, color: theme.colors.inkDim } : undefined;
  // The venue, or the town where it doesn't fit; the town after it too, unless the venue's name has it.
  if (e.venue) facts.push({ text: e.venue, color: theme.colors.inkDim, ...(town && e.venue.includes(town.text) ? { alt: town } : {}) });
  if (town && !(e.venue ?? '').includes(town.text)) facts.push(town);
  if (e.km !== undefined && e.km >= 30) facts.push({ text: kmText(ctx.locale, e.km), color: theme.colors.inkFaint });
  const price = priceText(ctx, e.price);
  if (price) facts.push({ text: price, color: theme.colors.inkDim });
  drawFacts(g, ctx, facts, x0, row.y + lineH + (row.h - lineH) * 0.45 + s.detail * 0.36, right, s.detail);
}

function render(g: Graphics, ctx: Ctx): void {
  const { box, theme, options, now } = ctx;
  const data = ctx.sources[SOURCE] as EventsData | undefined;
  if (!data) return;
  if (!data.artists.length) return drawMessage(g, ctx, ctx.t(ADD_ARTISTS));
  const all = pickFollowed(data, options, now);
  if (!all.length) return drawMessage(g, ctx, ctx.t(NO_DATES));
  const footSize = Math.max(10, Math.min(15, Math.round(box.h * 0.045)));
  const used = new Set(all.flatMap((e) => e.sources));
  const footH = box.h >= 120 ? Math.round(footSize * 1.6) : 0;
  const plan = listLayout({ ...box, h: box.h - footH }, all.length, options, {
    sizes: { 'one-line': { min: 26, max: 54 }, detailed: { min: 52, max: 104 } },
    auto: (b, n) => (b.h / n >= 64 && b.w >= 220 ? 'detailed' : 'one-line'),
  });
  const detailed = plan.layout === 'detailed';
  const text = Math.round(Math.max(11, detailed ? plan.rowH * 0.32 : plan.textSize));
  const detail = Math.round(Math.max(10, detailed ? plan.rowH * 0.24 : plan.detailSize));
  plan.rows.forEach((r, i) => {
    const e = all[i];
    if (!e) return;
    drawRow(g, ctx, e, r, { text, detail }, detailed);
    if (i < plan.rows.length - 1) {
      g.fillStyle = theme.colors.surfaceEdge;
      g.fillRect(r.x, r.y + r.h - 0.5, r.w, 1);
    }
  });
  drawMore(g, ctx, plan, { indent: 0 });
  if (footH) drawCredit(g, ctx, PRIORITY.filter((id) => used.has(id)), { x: box.x, y: box.y + box.h - footH, w: box.w, h: footH }, footSize);
}

const followedOf = (ctx: StateContext<Options, unknown>) => pickFollowed(ctx.sources[SOURCE] as EventsData | undefined, ctx.options, ctx.now);

export const artists = defineWidget<typeof artistsOptions, undefined>({
  id: 'artists',
  name: L('Your artists', 'Tus artistas', 'Deine Künstler', '你的艺人', '你的藝人'),
  description: L(
    'The next dates of the artists and shows you follow, with a countdown to each, where it is, and when its tickets go on sale; it takes the tile over as a sale opens.',
    'Las próximas fechas de los artistas y espectáculos que sigues, con la cuenta atrás de cada una, dónde es y cuándo salen a la venta las entradas; ocupa la tesela cuando abre una venta.',
    'Die nächsten Termine der Künstler und Shows, denen du folgst, mit Countdown, Ort und Vorverkaufsbeginn; wenn ein Vorverkauf startet, übernimmt es die Kachel.',
    '你关注的艺人和节目的下一场演出：倒计时、地点和开票时间；开票时会占据该格子。',
    '你關注的藝人和節目的下一場演出：倒數、地點和開賣時間；開賣時會佔據該方格。',
  ),
  icon: 'ticket',
  category: 'info',
  tags: ['events', 'concerts', 'artists', 'tour', 'tickets', 'countdown'],
  size: { min: { w: 240, h: 90 }, preferred: { w: 480, h: 240 } },
  sources: [SOURCE],
  options: artistsOptions,
  redraw: 'minute',
  urgent: (ctx) => followedOf(ctx).some((e) => saleNow(e, ctx.now)),
  empty: (ctx) => {
    const data = ctx.sources[SOURCE] as EventsData | undefined;
    return !!data && data.artists.length > 0 && followedOf(ctx).length === 0;
  },
  // Two of each in the gallery, so the sale of the second shows.
  demo: ({ now, locale }) => ({ sources: { [SOURCE]: demoEvents(now, locale) }, options: { perArtist: 2 } }),
  render: (g, ctx) => render(g, ctx as Ctx),
});
