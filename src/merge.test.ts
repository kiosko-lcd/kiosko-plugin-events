import { at, fixture } from './test-helpers.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instantOf, weekendOf } from './dates.ts';
import { byStart, dedupe, languageFor, toAgenda } from './merge.ts';
import { parseKulturklikPage } from './providers/kulturklik.ts';
import { cancellation, mentions, norm, parsePrice, parseTime } from './text.ts';
import type { RawEvent } from './types.ts';

const BILBAO = { latitude: 43.263, longitude: -2.935 };

test('prices as the agendas write them', () => {
  assert.deepEqual(parsePrice('Gratis'), { free: true });
  assert.deepEqual(parsePrice('Doan'), { free: true });
  assert.deepEqual(parsePrice('Entrada libre hasta completar aforo'), { free: true });
  assert.deepEqual(parsePrice('10 €'), { min: 10, max: 10, currency: 'EUR' });
  assert.deepEqual(parsePrice('9,40€-6,90€'), { min: 6.9, max: 9.4, currency: 'EUR' });
  assert.deepEqual(parsePrice('15€ / 34€'), { min: 15, max: 34, currency: 'EUR' });
  assert.equal(parsePrice('Abono 145 € (10 conciertos)'), undefined);
  assert.equal(parsePrice('Consultar'), undefined);
  assert.equal(parsePrice(''), undefined);
});

test('times, cancellations and names in titles', () => {
  assert.equal(parseTime('20:00'), '20:00');
  assert.equal(parseTime('18:00 - 18:30'), '18:00');
  assert.equal(parseTime('20.30h'), '20:30');
  assert.equal(parseTime('De lunes a viernes: 10:00-14:00'), undefined);
  assert.deepEqual(cancellation('(cancelado) CAMIN'), { title: 'CAMIN', cancelled: true });
  assert.deepEqual(cancellation('APLAZADO: Gatibu'), { title: 'Gatibu', postponed: true });
  assert.deepEqual(cancellation('Los Cancelados'), { title: 'Los Cancelados' });
  assert.ok(mentions('Bilbao Orkestra Sinfonikoa (BOS): "Beethoven 200"', 'bilbao orkestra sinfonikoa'));
  assert.ok(mentions('ROSALÍA - Lux Tour', 'Rosalia'));
  assert.ok(!mentions('Rosalinda en concierto', 'Rosalía'));
  assert.equal(norm('  Teatro  ARRIAGA '), norm('teatro arriaga'));
});

test('weekends and local times', () => {
  // Friday 4 December 2026: this weekend is 4–6; on Monday the 7th, the next one.
  assert.deepEqual(weekendOf(at(2026, 12, 4, 18)), { from: '2026-12-04', to: '2026-12-06' });
  assert.deepEqual(weekendOf(at(2026, 12, 6, 23)), { from: '2026-12-04', to: '2026-12-06' });
  assert.deepEqual(weekendOf(at(2026, 12, 7, 9)), { from: '2026-12-11', to: '2026-12-13' });
  assert.equal(instantOf('2026-12-04', '21:00', 'Europe/Madrid'), Date.parse('2026-12-04T20:00:00Z'));
  assert.equal(instantOf('2026-07-04', '21:00', 'Europe/Madrid'), Date.parse('2026-07-04T19:00:00Z'));
});

test('the texts in Basque or Spanish, by the option or by Kiosko’s language', () => {
  assert.equal(languageFor('auto', 'es'), 'es');
  assert.equal(languageFor('auto', 'eu'), 'eu');
  assert.equal(languageFor('auto', 'en'), 'es');
  assert.equal(languageFor('eu', 'es'), 'eu');
  const [e] = parseKulturklikPage(fixture('kulturklik-upcoming-bizkaia')).events.filter((x) => x.id === '2026112105014561');
  assert.equal(toAgenda(e!, { lang: 'eu', names: [] }).venue, 'Herriko taberna');
});

test('a real event, as the widgets get it: its start, its distance and whom it is a date of', () => {
  const raw = parseKulturklikPage(fixture('kulturklik-search-bos')).events[0]!;
  const e = toAgenda(raw, { lang: 'es', place: BILBAO, names: ['Bilbao Orkestra Sinfonikoa'] });
  assert.equal(e.key, `kulturklik:${raw.id}`);
  assert.equal(e.follows, 'Bilbao Orkestra Sinfonikoa');
  assert.ok(e.km !== undefined && e.km < 2);
  assert.equal(e.timed, true);
  assert.equal(new Date(e.start).toISOString().slice(0, 10), raw.date);
});

const raw = (o: Partial<RawEvent> & Pick<RawEvent, 'id' | 'provider'>): RawEvent => ({ title: { es: 'Gatibu' }, category: 'concert', date: '2026-12-12', time: '21:00', tz: 'Europe/Madrid', venue: { es: 'Bizkaia Arena (BEC)' }, town: { es: 'Barakaldo' }, latitude: 43.29, longitude: -2.99, ...o });

test('the same concert from two sources is one, with the facts of both', () => {
  const kk = raw({ id: '1', provider: 'kulturklik', title: { es: 'GATIBU: "Azken bira"' }, price: { min: 30, max: 30, currency: 'EUR' } });
  const tm = raw({ id: 'G5', provider: 'ticketmaster', title: { en: 'Gatibu - Azken Bira' }, venue: { en: 'Bizkaia Arena' }, time: '21:00', startsAt: Date.parse('2026-12-12T20:00:00Z'), onSaleAt: Date.parse('2026-09-01T08:00:00Z'), image: 'https://s1.ticketm.net/x.jpg' });
  const merged = dedupe([tm, kk].map((e) => toAgenda(e, { lang: 'es', place: BILBAO, names: [] })));
  assert.equal(merged.length, 1);
  const [e] = merged;
  // Kulturklik's words first; Ticketmaster's sale and picture kept.
  assert.equal(e!.key, 'kulturklik:1');
  assert.equal(e!.title, 'GATIBU: "Azken bira"');
  assert.deepEqual(e!.sources, ['kulturklik', 'ticketmaster']);
  assert.equal(e!.onSaleAt, Date.parse('2026-09-01T08:00:00Z'));
  assert.equal(e!.image, 'https://s1.ticketm.net/x.jpg');
  assert.equal(e!.price?.min, 30);
});

test('different events stay apart: another day, another time, another show at the same venue', () => {
  const base = raw({ id: '1', provider: 'kulturklik' });
  const others = [
    raw({ id: 'a', provider: 'ticketmaster', date: '2026-12-13' }),
    raw({ id: 'b', provider: 'ticketmaster', time: '12:00' }),
    raw({ id: 'c', provider: 'ticketmaster', title: { en: 'Berri Txarrak' } }),
  ];
  for (const o of others) assert.equal(dedupe([base, o].map((e) => toAgenda(e, { lang: 'es', names: [] }))).length, 2, o.id);
  // The same source never merges with itself: two sessions are two events.
  assert.equal(dedupe([base, raw({ id: '2', provider: 'kulturklik' })].map((e) => toAgenda(e, { lang: 'es', names: [] }))).length, 2);
});

test('soonest first', () => {
  const a = toAgenda(raw({ id: '1', provider: 'kulturklik', time: '20:00' }), { lang: 'es', names: [] });
  const b = toAgenda(raw({ id: '2', provider: 'kulturklik', time: '18:00' }), { lang: 'es', names: [] });
  assert.deepEqual([a, b].sort(byStart).map((e) => e.key), ['kulturklik:2', 'kulturklik:1']);
});
