/**
 * `events/spotlight`: one event at a time, with its picture filling the
 * tile: what it is, when and where, over the picture's lower part. It moves
 * on by itself every few seconds; on a touch screen, a tap brings the next
 * one. What the user follows comes first, then the soonest with a picture;
 * one without a picture gets a poster of its kind.
 */
import { defineWidget, t, type Graphics, type Image, type Infer, type RenderContext, type StateContext } from '@kiosko/sdk';
import { join } from 'node:path';
import { demoEvents } from './demo.ts';
import { CANCELLED, POSTPONED, credits, drawCategory, drawMessage, priceText, problemOf, whenParts } from './draw.ts';
import { L } from './i18n.ts';
import { pictureOf, prune } from './pictures.ts';
import { filterFields, pickEvents, whenField, type PickOptions } from './pick.ts';
import { SOURCE } from './source.ts';
import { NOTHING } from './upcoming.ts';
import type { AgendaEvent, EventsData } from './types.ts';

/** Events in the rotation, at most. */
export const MAX_SLIDES = 8;
/** What a tile is taken to be before its screen says (`ctx.size`). */
const FALLBACK = { width: 480, height: 270, zoom: 1 };

export const spotlightOptions = t.object({
  when: whenField,
  ...filterFields,
  rotateMs: t.duration({
    default: 15_000,
    min: 5_000,
    max: 600_000,
    label: L('Next one every', 'Siguiente cada', 'Nächste alle', '切换间隔', '切換間隔'),
  }),
});

type Options = Infer<typeof spotlightOptions>;
/** The pictures of the slides, by event key, at the tile's size. */
export interface SpotlightData {
  pictures: Record<string, Image>;
}
/** A tap's view: the slide it brought, and when (it shows from there on). */
export interface SpotlightView {
  key: string;
  at: number;
}
type Ctx = RenderContext<Options, SpotlightData>;

/** The events in the rotation: followed ones, then the soonest with a picture, then without, up to `MAX_SLIDES`. */
export function slidesOf(data: EventsData | undefined, o: PickOptions, now: number): AgendaEvent[] {
  const all = pickEvents(data, o, now).filter((e) => !e.cancelled);
  const rank = (e: AgendaEvent) => (e.follows ? 0 : e.image ? 1 : 2);
  return all
    .map((e, i) => ({ e, i }))
    .sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i)
    .slice(0, MAX_SLIDES)
    .map((x) => x.e)
    .sort((a, b) => a.start - b.start);
}

/** Which slide shows at `now`: the clock's turn, or from the one a tap brought. */
export function slideAt(slides: AgendaEvent[], rotateMs: number, now: number, view?: SpotlightView): number {
  const n = slides.length;
  if (!n) return -1;
  const from = view ? slides.findIndex((e) => e.key === view.key) : -1;
  if (from >= 0) return (from + Math.floor(Math.max(0, now - view!.at) / rotateMs)) % n;
  return Math.floor(now / rotateMs) % n;
}

/** `#rrggbb` (or `#rgb`) at `a` opacity; other colours as they are. */
export function alpha(color: string, a: number): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
}

function drawPicture(g: Graphics, img: Image, box: { x: number; y: number; w: number; h: number }): void {
  // Already cropped to the tile; a tile resized since is covered again.
  const s = Math.max(box.w / img.width, box.h / img.height);
  const w = img.width * s;
  const h = img.height * s;
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h);
  g.clip();
  g.drawImage(img, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);
  g.restore();
}

function render(g: Graphics, ctx: Ctx): void {
  const { box, kit, theme, options, now } = ctx;
  const data = ctx.sources[SOURCE] as EventsData | undefined;
  const why = problemOf(ctx, data);
  if (why) return drawMessage(g, ctx, why);
  const slides = slidesOf(data, options, now);
  const i = slideAt(slides, options.rotateMs, now, ctx.view as SpotlightView | undefined);
  const e = slides[i];
  if (!e) return drawMessage(g, ctx, ctx.t(NOTHING[options.when]));
  const picture = ctx.data?.pictures[e.key];
  const { bg, ink, inkDim, accent, surface } = theme.colors;

  if (picture) drawPicture(g, picture, box);
  else {
    // A poster: a wash of the accent and the kind's icon, big and quiet, at the top right.
    g.fillStyle = surface;
    g.fillRect(box.x, box.y, box.w, box.h);
    const wash = g.createLinearGradient(box.x, box.y, box.x + box.w, box.y + box.h);
    wash.addColorStop(0, alpha(accent, 0.28));
    wash.addColorStop(1, alpha(accent, 0.04));
    g.fillStyle = wash;
    g.fillRect(box.x, box.y, box.w, box.h);
    const s = Math.min(box.h * 0.62, box.w * 0.42);
    drawCategory(g, e.category, box.x + box.w - s * 0.62, box.y + s * 0.62, s, alpha(accent, 0.45));
  }

  // The words over the picture's lower part, on a veil of the background.
  const titleSize = Math.max(14, Math.min(60, Math.round(box.h * 0.12), Math.round(box.w * 0.11)));
  const metaSize = Math.max(11, Math.round(titleSize * 0.56));
  const footSize = Math.max(10, Math.round(titleSize * 0.42));
  const pad = Math.round(Math.max(8, titleSize * 0.55));
  const titleFont = { size: titleSize, family: theme.fonts.sansBold, color: ink };
  const lines = kit.wrapLines(g, e.title, box.w - pad * 2, box.h >= titleSize * 9 ? 3 : box.h >= titleSize * 6 ? 2 : 1, titleFont);
  const foot = box.h >= 140;
  const blockH = metaSize * 1.5 + lines.length * titleSize * 1.15 + (foot ? footSize * 1.9 : 0) + pad * 0.6;
  const veilTop = Math.max(box.y, box.y + box.h - blockH - pad * 2.5);
  const grad = g.createLinearGradient(0, veilTop, 0, box.y + box.h);
  grad.addColorStop(0, alpha(bg, 0));
  grad.addColorStop(0.45, alpha(bg, picture ? 0.78 : 0.4));
  grad.addColorStop(1, alpha(bg, picture ? 0.92 : 0.6));
  g.fillStyle = grad;
  g.fillRect(box.x, veilTop, box.w, box.y + box.h - veilTop);

  let y = box.y + box.h - blockH - pad * 0.2;
  // When and where, in the accent: "SAT 21:00 · BILBOROCK"; "postponed" in its place if so.
  const w = whenParts(ctx, e, now);
  const iconS = metaSize * 1.1;
  drawCategory(g, e.category, box.x + pad + iconS / 2, y + metaSize * 0.62, iconS, accent);
  const status = e.postponed ? ctx.t(POSTPONED) : e.cancelled ? ctx.t(CANCELLED) : '';
  const meta = [status || (w.time ? `${w.day} ${w.time}` : w.day), e.venue ?? e.town].filter(Boolean).join(' · ');
  const metaFont = { size: metaSize, family: theme.fonts.sansBold, color: status ? theme.colors.warn : accent };
  kit.drawTracked(g, kit.truncate(g, meta, box.w - pad * 2 - iconS * 1.4, metaFont), box.x + pad + iconS * 1.4, y + metaSize, metaFont);
  y += metaSize * 1.5;
  for (const l of lines) {
    kit.drawTracked(g, l, box.x + pad, y + titleSize * 0.92, titleFont);
    y += titleSize * 1.15;
  }
  if (foot) {
    // The price, which of how many, and the credit for the source.
    const fy = box.y + box.h - pad * 0.7;
    const footFont = { size: footSize, family: theme.fonts.sans, color: inkDim };
    let x = box.x + pad;
    const price = priceText(ctx, e.price);
    if (price) x += kit.drawTracked(g, price, x, fy, { ...footFont, color: e.price?.free ? theme.colors.ok : ink }) + footSize;
    if (slides.length > 1) {
      const r = Math.max(2, footSize * 0.22);
      for (let k = 0; k < slides.length; k++) {
        g.beginPath();
        g.arc(x + r + k * r * 3.2, fy - footSize * 0.34, r, 0, Math.PI * 2);
        g.fillStyle = k === i ? ink : alpha(inkDim, 0.6);
        g.fill();
      }
    }
    const credit = credits(e.sources);
    const room = box.x + box.w - pad - (x + slides.length * Math.max(2, footSize * 0.22) * 3.2 + footSize);
    for (const c of [credit.long, credit.short]) {
      if (c && kit.measureTracked(g, c, footFont) <= room) {
        kit.drawTracked(g, c, box.x + box.w - pad, fy, { ...footFont, align: 'right' });
        break;
      }
    }
  }
  // On a touch screen, a hint that a tap brings the next one.
  if (ctx.touch && slides.length > 1) {
    const s = Math.max(10, titleSize * 0.5);
    const cx = box.x + box.w - pad - s * 0.3;
    const cy = box.y + box.h * 0.4;
    g.save();
    g.strokeStyle = alpha(ink, 0.75);
    g.lineWidth = Math.max(2, s * 0.16);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(cx - s * 0.3, cy - s * 0.55);
    g.lineTo(cx + s * 0.25, cy);
    g.lineTo(cx - s * 0.3, cy + s * 0.55);
    g.stroke();
    g.restore();
  }
}

const slidesFor = (ctx: StateContext<Options, unknown>) => slidesOf(ctx.sources[SOURCE] as EventsData | undefined, ctx.options, ctx.now);

export const spotlight = defineWidget<typeof spotlightOptions, SpotlightData, SpotlightView>({
  id: 'spotlight',
  name: L('Spotlight', 'Destacado', 'Im Rampenlicht', '焦点活动', '焦點活動'),
  description: L(
    'One event at a time with its picture: what, when and where, moving on every few seconds; on a touch screen, a tap brings the next. Your artists come first.',
    'Un evento cada vez con su imagen: qué, cuándo y dónde, pasando al siguiente cada pocos segundos; en una pantalla táctil, al tocar pasa al siguiente. Tus artistas, primero.',
    'Eine Veranstaltung nach der anderen mit Bild: was, wann und wo, alle paar Sekunden die nächste; auf einem Touchscreen bringt ein Tippen die nächste. Deine Künstler zuerst.',
    '每次展示一个带图片的活动：内容、时间和地点，每隔几秒切换；在触摸屏上轻点即可切换到下一个。优先显示你关注的艺人。',
    '每次展示一個帶圖片的活動：內容、時間和地點，每隔幾秒切換；在觸控螢幕上輕點即可切換到下一個。優先顯示你關注的藝人。',
  ),
  icon: 'image',
  category: 'info',
  tags: ['events', 'agenda', 'concerts', 'poster', 'photo', 'culture'],
  size: { min: { w: 240, h: 135 }, preferred: { w: 480, h: 300 } },
  chrome: 'bare',
  sources: [SOURCE],
  options: spotlightOptions,
  fetchSize: true,
  intervalMs: 20 * 60_000,
  timeoutMs: 90_000,
  async fetch(ctx) {
    const data = ctx.sources[SOURCE] as EventsData | undefined;
    const size = ctx.size ?? FALLBACK;
    const px = { width: Math.max(16, Math.round(size.width * size.zoom)), height: Math.max(16, Math.round(size.height * size.zoom)) };
    const dir = join(ctx.cacheDir, 'pictures');
    prune(dir, ctx.now);
    const pictures: Record<string, Image> = {};
    for (const e of slidesOf(data, ctx.options, ctx.now)) {
      if (ctx.signal.aborted) break;
      if (!e.image) continue;
      const img = await pictureOf(e.image, px, { dir, canvas: ctx.canvas, now: ctx.now, signal: ctx.signal, log: ctx.log });
      if (img) pictures[e.key] = img;
    }
    return { pictures };
  },
  redraw: ({ options }) => ({ everyMs: Math.max(5_000, options.rotateMs) }),
  viewMs: 3_600_000,
  tap: (ctx) => {
    const slides = slidesFor(ctx);
    if (slides.length < 2) return { pass: true };
    const i = slideAt(slides, ctx.options.rotateMs, ctx.now, ctx.view);
    return { view: { key: slides[(i + 1) % slides.length]!.key, at: ctx.now } };
  },
  empty: (ctx) => {
    const data = ctx.sources[SOURCE] as EventsData | undefined;
    if (!data || data.notes.length || (!data.events.length && data.problems.length)) return false;
    return slidesFor(ctx).length === 0;
  },
  demo: ({ now, locale }) => ({ sources: { [SOURCE]: demoEvents(now, locale) }, data: { pictures: {} } }),
  render: (g, ctx) => render(g, ctx as Ctx),
});
