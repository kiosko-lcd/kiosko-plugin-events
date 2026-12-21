import { at, ev } from './test-helpers.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderWidget, tapWidget, widgetState } from '@kiosko/sdk/testing';
import { ADD_ARTISTS, artists, pickFollowed } from './artists.ts';
import { demoEvents } from './demo.ts';
import { addDays, dayOf } from './dates.ts';
import { countdown, credits, money } from './draw.ts';
import { isOver, matchWords, nextShow, pickEvents, windowOf } from './pick.ts';
import { SOURCE } from './source.ts';
import { slideAt, slidesOf, spotlight } from './spotlight.ts';
import type { EventsData } from './types.ts';
import { NOTHING, upcoming } from './upcoming.ts';

// Friday 4 December 2026, 18:12 in Bilbao.
const NOW = at(2026, 12, 4, 18, 12);
const demo = (locale = 'es') => demoEvents(NOW, locale);
const sources = (d: EventsData) => ({ [SOURCE]: d });
const H = 3600_000;
/** Intl puts a no-break space before the euro sign. */
const sp = (t: string) => t.replace(/\u00a0/g, ' ');

const base = (o: Partial<EventsData> = {}): EventsData => ({ place: { latitude: 43.263, longitude: -2.935 }, radiusKm: 25, events: [], followed: [], artists: [], credits: ['kulturklik'], problems: [], notes: [], fetchedAt: NOW, ...o });

test('every widget paints its demo at its sizes, inside its box, in each language', () => {
  for (const w of [upcoming, artists, spotlight]) {
    for (const size of [w.size!.min!, w.size!.preferred!, { w: 1200, h: 300 }, { w: 300, h: 600 }]) {
      for (const locale of ['en', 'es', 'de', 'zh-Hans', 'zh-Hant']) {
        const r = renderWidget(w, { now: NOW, locale, size });
        assert.equal(r.error, undefined, `${w.id} ${size.w}×${size.h} ${locale}`);
        assert.equal(r.outside, 0, `${w.id} ${size.w}×${size.h} ${locale}: ${r.outside} px outside`);
      }
    }
  }
});

test('what’s on: grouped by day, the time, the title, the price; the credit the sources ask for', () => {
  const r = renderWidget(upcoming, { now: NOW, locale: 'es', size: { w: 600, h: 320 } });
  r.texts = r.texts.map(sp);
  assert.ok(r.texts.includes('hoy'));
  assert.ok(r.texts.includes('19:30'));
  assert.ok(r.texts.includes('Luna Garai: «Itsasoa»'));
  assert.ok(r.texts.includes('18–22 €'));
  assert.ok(r.texts.includes('cancelado'));
  assert.ok(r.texts.includes('Kulturklik · Turismo Euskadi · Open Data Euskadi'));
});

test('the credit Murcia’s agenda asks for, long and short, with the others', () => {
  assert.deepEqual(credits(['murcia']), { long: 'Ayuntamiento de Murcia (eventos.murcia.es)', short: 'Ayto. de Murcia' });
  assert.deepEqual(credits(['murcia', 'ticketmaster']), { long: 'Ayuntamiento de Murcia (eventos.murcia.es) · Ticketmaster', short: 'Ayto. de Murcia · Ticketmaster' });
  const events = [ev('murcia:162370', { start: NOW + 2 * H, title: 'La Bella Durmiente', sources: ['murcia'], venue: 'Teatro Romea', town: 'Murcia', km: 0 })];
  const wide = renderWidget(upcoming, { now: NOW, locale: 'es', size: { w: 600, h: 320 }, sources: sources(base({ credits: ['murcia'], events })) });
  assert.ok(wide.texts.includes('Ayuntamiento de Murcia (eventos.murcia.es)'), wide.texts.join(' | '));
  const narrow = renderWidget(upcoming, { now: NOW, locale: 'es', size: { w: 240, h: 320 }, sources: sources(base({ credits: ['murcia'], events })) });
  assert.ok(narrow.texts.includes('Ayto. de Murcia'), narrow.texts.join(' | '));
});

test('this weekend: Friday to Sunday, said above the list', () => {
  const r = renderWidget(upcoming, { now: NOW, locale: 'en', size: { w: 600, h: 400 }, options: { when: 'weekend' } });
  assert.ok(r.texts.some((t) => t.startsWith('This weekend · ')), r.texts.join(' | '));
  assert.ok(!r.texts.includes('Stand-up comedy night'));
  assert.deepEqual(windowOf('weekend', at(2026, 12, 7, 9)), { from: '2026-12-11', to: '2026-12-13' });
  assert.deepEqual(windowOf('weekend', at(2026, 12, 5, 9)), { from: '2026-12-05', to: '2026-12-06' });
});

test('tomorrow: only the next day, said above the list; nothing on it is said so', () => {
  assert.deepEqual(windowOf('tomorrow', at(2026, 12, 31, 23, 30)), { from: '2027-01-01', to: '2027-01-01' });
  const d = demo('en');
  const next = addDays(dayOf(NOW), 1);
  const picked = pickEvents(d, { when: 'tomorrow' }, NOW);
  assert.ok(picked.length > 0);
  assert.ok(picked.every((e) => e.date <= next && (e.endDate ?? e.date) >= next), picked.map((e) => e.date).join(' '));
  const r = renderWidget(upcoming, { now: NOW, locale: 'en', size: { w: 600, h: 400 }, options: { when: 'tomorrow' } });
  assert.ok(r.texts.some((t) => t.startsWith('Tomorrow · ')), r.texts.join(' | '));
  assert.match(renderWidget(upcoming, { now: NOW, locale: 'en', size: { w: 600, h: 400 }, options: { when: 'tomorrow' }, sources: sources(base()) }).texts.join(' '), new RegExp((NOTHING.tomorrow as Record<string, string>).en!));
});

test('a list of one day says the day above it: the rows, only the time; a run, that day\'s performance', () => {
  const run = ev('run', { start: at(2026, 12, 4, 19, 30), endDate: '2026-12-06' });
  const gig = ev('gig', { start: at(2026, 12, 5, 11) });
  const expo = ev('expo', { start: at(2026, 11, 20), timed: false, endDate: '2026-12-20' });
  const d = base({ events: [run, gig, expo] });
  assert.deepEqual(pickEvents(d, { when: 'tomorrow' }, NOW).map((e) => [e.key, e.start]), [['expo', expo.start], ['gig', gig.start], ['run', at(2026, 12, 5, 19, 30)]]);
  assert.deepEqual(pickEvents(d, { when: 'today' }, NOW).map((e) => [e.key, e.start]), [['expo', expo.start], ['run', at(2026, 12, 4, 19, 30)]]);
  for (const size of [{ w: 600, h: 400 }, { w: 900, h: 200 }]) {
    const texts = renderWidget(upcoming, { now: NOW, locale: 'es', size, options: { when: 'tomorrow' }, sources: sources(d) }).texts.map(sp);
    const all = texts.join(' | ');
    assert.ok(texts.includes('11:00') && texts.includes('19:30'), all);
    assert.ok(!texts.some((t) => /^mañana\b/.test(t)), all);
    assert.ok(texts.some((t) => t.startsWith('hasta el ')), all);
    const today = renderWidget(upcoming, { now: NOW, locale: 'es', size, options: { when: 'today' }, sources: sources(d) }).texts.map(sp);
    assert.ok(today.includes('19:30') && !today.includes('hoy'), today.join(' | '));
  }
});

test('one line: the venue only beside a title it leaves whole', () => {
  const long = ev('long', { title: 'Inauguración del Gran Árbol de Navidad', venue: 'Centro de Visitantes de Monteagudo', start: at(2026, 12, 5, 19) });
  const short = ev('short', { title: 'Coro', venue: 'Plaza Circular', start: at(2026, 12, 5, 20) });
  const texts = renderWidget(upcoming, { now: NOW, locale: 'es', size: { w: 800, h: 160 }, options: { when: 'tomorrow', layout: 'one-line' }, sources: sources(base({ events: [long, short] })) }).texts;
  assert.ok(texts.includes(long.title) && !texts.includes(long.venue!), texts.join(' | '));
  assert.ok(texts.includes('Plaza Circular'), texts.join(' | '));
});

test('the filters: kind, free, price, venue or town, words', () => {
  const d = demo('en');
  const titles = (o: Parameters<typeof pickEvents>[1]) => pickEvents(d, o, NOW).map((e) => e.title);
  assert.ok(titles({ when: 'soon', categories: ['kids'] }).every((t) => /Puppets|Storytelling/.test(t)));
  assert.ok(pickEvents(d, { when: 'soon', onlyFree: true }, NOW).every((e) => e.price?.free));
  assert.ok(pickEvents(d, { when: 'soon', maxPrice: 15 }, NOW).every((e) => e.price?.free || (e.price?.min ?? 0) <= 15));
  assert.deepEqual([...new Set(pickEvents(d, { when: 'soon', venues: ['Bilborock'] }, NOW).map((e) => e.venue))], ['Bilborock']);
  assert.deepEqual([...new Set(pickEvents(d, { when: 'soon', venues: ['Getxo'] }, NOW).map((e) => e.town))], ['Getxo']);
  assert.ok(!pickEvents(d, { when: 'soon', venues: ['!Bilborock'] }, NOW).some((e) => e.venue === 'Bilborock'));
  assert.ok(matchWords('Jazz jam session', ['JAZZ']));
  assert.ok(matchWords('Teatro: «Ñaque»', ['naque']));
  assert.ok(!matchWords('Children’s workshop', ['!workshop']));
  assert.ok(matchWords('Anything', []));
});

test('what started a while ago leaves the list; what is on for days stays until its last', () => {
  const d = base({
    events: [
      ev('a', { start: NOW - 2 * H }),
      ev('b', { start: NOW - 30 * 60_000 }),
      ev('c', { start: at(2026, 12, 1), date: '2026-12-01', endDate: '2026-12-08', timed: false }),
    ],
  });
  assert.deepEqual(pickEvents(d, { when: 'soon' }, NOW).map((e) => e.key), ['c', 'b']);
});

test('a run on a few days, at the same hour: shown at its next performance, over after its last', () => {
  const run = ev('run', { start: at(2026, 12, 3, 19, 30), endDate: '2026-12-05' });
  const today = nextShow(run, NOW);
  assert.equal(today.date, '2026-12-04');
  assert.equal(today.start, at(2026, 12, 4, 19, 30));
  const tomorrow = nextShow(run, at(2026, 12, 4, 21, 30));
  assert.equal(tomorrow.start, at(2026, 12, 5, 19, 30));
  assert.ok(!isOver(run, at(2026, 12, 5, 20)));
  assert.ok(isOver(run, at(2026, 12, 5, 21, 30)));
  // Under today's heading in the list, soonest first.
  const d = base({ events: [ev('later', { start: at(2026, 12, 4, 21) }), run] });
  assert.deepEqual(pickEvents(d, { when: 'today' }, NOW).map((e) => [e.key, e.date]), [['run', '2026-12-04'], ['later', '2026-12-04']]);
  // A season keeps its first day: it's on, not on again each day.
  const season = ev('season', { start: at(2026, 10, 1, 19, 30), endDate: '2027-06-11' });
  assert.equal(nextShow(season, NOW), season);
});

test('the countdown: hours today, then days; today, tomorrow or on now for what has no time', () => {
  const ctx = {
    t: (x: unknown) => (typeof x === 'string' ? x : (x as Record<string, string>).es),
    plural: (n: number, forms: Record<string, { other: string }>) => forms.es!.other.replace('{n}', String(n)),
    fmt: { duration: (ms: number) => `${Math.ceil(ms / 60_000)} min` },
  } as unknown as Parameters<typeof countdown>[0];
  const untimed = (date: string, endDate?: string) => ev(date, { start: at(...(date.split('-').map(Number) as [number, number, number])), date, timed: false, ...(endDate ? { endDate } : {}) });
  assert.equal(countdown(ctx, ev('a', { start: NOW + 78 * 60_000 }), NOW), '78 min');
  assert.equal(countdown(ctx, ev('b', { start: NOW - 5 * 60_000 }), NOW), 'ahora');
  assert.equal(countdown(ctx, untimed('2026-12-04'), NOW), 'hoy');
  // Not "today" for tomorrow's, though tomorrow's midnight is a few hours away.
  assert.equal(countdown(ctx, untimed('2026-12-05'), NOW), 'mañana');
  assert.equal(countdown(ctx, untimed('2026-12-01', '2026-12-08'), NOW), 'en curso');
  assert.equal(countdown(ctx, ev('c', { start: at(2026, 12, 16, 20) }), NOW), '12 días');
});

test('your artists: a venue that doesn’t fit gives way to its town; the day said once', () => {
  const d = base({ artists: ['X'], followed: [ev('z', { follows: 'X', start: at(2026, 12, 4), timed: false, endDate: '2026-12-07', venue: 'Zalla Zine-Antzokia Kultur Etxea Aretoa', town: 'Zalla', km: 20 })] });
  const texts = renderWidget(artists, { now: NOW, locale: 'es', sources: sources(d), size: { w: 260, h: 140 } }).texts;
  assert.ok(texts.includes('Zalla'), texts.join(' | '));
  assert.equal(texts.filter((t) => t === 'hoy').length, 1, texts.join(' | '));
});

test('messages: no place, no agenda here, a source down, nothing on', () => {
  const r = (d: EventsData, options = {}) => renderWidget(upcoming, { now: NOW, locale: 'en', sources: sources(d), options }).texts.join(' ');
  assert.match(r(base({ notes: ['no-place'] })), /Set your place in Settings/);
  assert.match(r(base({ notes: ['no-source-here'] })), /Ticketmaster key/);
  assert.match(r(base({ problems: [{ provider: 'kulturklik', message: 'HTTP 503' }] })), /Can’t reach Kulturklik/);
  assert.match(r(base(), { when: 'today' }), new RegExp((NOTHING.today as Record<string, string>).en!));
  // Empty only when there is truly nothing (not when it has something to say).
  assert.equal(widgetState(upcoming, 'empty', { now: NOW, sources: sources(base()) }), true);
  assert.equal(widgetState(upcoming, 'empty', { now: NOW, sources: sources(base({ notes: ['no-place'] })) }), false);
  assert.equal(widgetState(upcoming, 'empty', { now: NOW, sources: sources(demo()) }), false);
});

test('your artists: each one’s next date with its countdown, and when its tickets go on sale', () => {
  const r = renderWidget(artists, { now: NOW, locale: 'es', size: { w: 480, h: 400 }, options: { perArtist: 2 } });
  assert.ok(r.texts.includes('Luna Garai'));
  assert.ok(r.texts.includes('1 h 18'), r.texts.join(' | '));
  assert.ok(r.texts.includes('2 días'));
  // Whole or short, as the panel's font leaves room after the date.
  assert.ok(r.texts.some((t) => /^(a la )?venta mañana 10:00$/.test(sp(t))), r.texts.join(' | '));
  assert.deepEqual(pickFollowed(demo(), { perArtist: 1 }, NOW).map((e) => e.follows), ['Luna Garai', 'Ibai Ensemble']);
  assert.equal(pickFollowed(demo(), { perArtist: 0 }, NOW).length, 4);
});

test('your artists: asks for names when there are none; takes the tile over as a sale opens', () => {
  const none = renderWidget(artists, { now: NOW, locale: 'en', sources: sources(base()) });
  assert.match(none.texts.join(' '), new RegExp((ADD_ARTISTS as Record<string, string>).en!.slice(0, 20)));
  const sale = at(2026, 12, 5, 10);
  const d = base({ artists: ['Luna Garai'], followed: [ev('tm:1', { start: at(2027, 2, 6, 21), follows: 'Luna Garai', onSaleAt: sale, sources: ['ticketmaster'] })] });
  assert.equal(widgetState(artists, 'urgent', { now: NOW, sources: sources(d) }), false);
  assert.equal(widgetState(artists, 'urgent', { now: sale - 5 * 60_000, sources: sources(d) }), true);
  assert.equal(widgetState(artists, 'urgent', { now: sale + 2 * H, sources: sources(d) }), false);
  assert.equal(widgetState(artists, 'empty', { now: NOW, sources: sources(base({ artists: ['Nobody'] })) }), true);
});

test('spotlight: followed first, rotates by itself, a tap brings the next and it goes on from there', async () => {
  const d = demo('en');
  const slides = slidesOf(d, { when: 'soon' }, NOW);
  assert.ok(slides.length > 2);
  assert.ok(!slides.some((e) => e.cancelled));
  assert.ok(slides.some((e) => e.follows));
  const rotate = 15_000;
  const i = slideAt(slides, rotate, NOW);
  assert.equal(slideAt(slides, rotate, NOW + rotate), (i + 1) % slides.length);
  const r = await tapWidget(spotlight, { fx: 0.5, fy: 0.5 }, { now: NOW, locale: 'en', options: { rotateMs: rotate } });
  const view = r?.view as { key: string; at: number };
  assert.equal(view.key, slides[(i + 1) % slides.length]!.key);
  assert.equal(slideAt(slides, rotate, NOW + 1000, view), (i + 1) % slides.length);
  assert.equal(slideAt(slides, rotate, NOW + rotate + 1, view), (i + 2) % slides.length);
  // Painted with what the tap chose, and a hint on a touch screen.
  const shown = renderWidget(spotlight, { now: NOW + 1000, locale: 'en', view, touch: true });
  assert.ok(shown.texts.includes(slides[(i + 1) % slides.length]!.title) || shown.texts.some((t) => slides[(i + 1) % slides.length]!.title.startsWith(t.replace(/…$/, ''))));
  // One slide: the tap is not for it.
  const one = base({ events: [ev('only', { start: NOW + H })] });
  assert.deepEqual(await tapWidget(spotlight, { fx: 0.5, fy: 0.5 }, { now: NOW, sources: sources(one) }), { pass: true });
});

test('prices in the user’s language', () => {
  assert.equal(sp(money('es', 'EUR', 15, 34)), '15–34 €');
  assert.equal(sp(money('en', 'EUR', 15, 34)), '€15–34');
  assert.equal(sp(money('es', 'EUR', 6.9, 9.4)), '6,90–9,40 €');
  assert.equal(sp(money('en', 'USD', 80, 80)), '$80');
});
