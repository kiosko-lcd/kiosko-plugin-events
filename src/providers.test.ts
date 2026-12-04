import { fixture } from './test-helpers.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTourismAgenda } from './providers/euskadi.ts';
import { imageHostOk, parseKulturklikPage, provincesFor, upcomingUrl } from './providers/kulturklik.ts';
import { eventsUrl, isDateOf, parseTicketmasterEvent, parseTicketmasterPage, withoutKey } from './providers/ticketmaster.ts';
import { HOSTS, IMAGE_HOSTS } from './providers/index.ts';

const BILBAO = { latitude: 43.263, longitude: -2.935 };

/* ---------- Kulturklik (real answers, recorded) ---------- */

test('Kulturklik: a real page of Bizkaia, every event in the plugin’s shape', () => {
  const page = parseKulturklikPage(fixture('kulturklik-upcoming-bizkaia'));
  assert.equal(page.events.length, 30);
  assert.equal(page.page, 1);
  assert.ok(page.pages > 1);
  assert.match(page.lastDay ?? '', /^\d{4}-\d{2}-\d{2}$/);
  for (const e of page.events) {
    assert.equal(e.provider, 'kulturklik');
    assert.ok(e.title.es || e.title.eu, e.id);
    assert.match(e.date, /^\d{4}-\d{2}-\d{2}$/);
    if (e.time) assert.match(e.time, /^\d{2}:\d{2}$/);
    if (e.endDate) assert.ok(e.endDate > e.date);
    assert.equal(e.tz, 'Europe/Madrid');
    if (e.image) assert.ok(IMAGE_HOSTS.includes(new URL(e.image).host) && e.image.startsWith('https://'));
  }
});

test('Kulturklik: a play, with its venue, town, place, time and price', () => {
  const e = parseKulturklikPage(fixture('kulturklik-upcoming-bizkaia')).events.find((x) => x.id === '2026052514100937')!;
  assert.equal(e.title.es, 'LAS FELLINI');
  assert.equal(e.category, 'theatre');
  assert.equal(e.date, '2026-12-04');
  assert.equal(e.time, '21:00');
  assert.equal(e.venue?.es, 'La Sinsorga, kulturgune feminista');
  assert.equal(e.town?.es, 'Bilbao');
  assert.ok(Math.abs(e.latitude! - 43.257) < 0.01);
  assert.deepEqual(e.price, { min: 10, max: 10, currency: 'EUR' });
});

test('Kulturklik: "(cancelado)" in the title is a cancelled event, and it leaves the title', () => {
  const e = parseKulturklikPage(fixture('kulturklik-upcoming-bizkaia')).events.find((x) => x.id === '2026060215211685')!;
  assert.equal(e.cancelled, true);
  assert.equal(e.title.es, 'CAMIN (4 de diciembre - Santana 27)');
  assert.deepEqual(e.price, { min: 25, max: 30, currency: 'EUR' });
});

test('Kulturklik: exhibitions run for days, free ones say so, concerts are concerts', () => {
  const events = parseKulturklikPage(fixture('kulturklik-upcoming-bizkaia')).events;
  const expo = events.find((x) => x.id === '2026090109115833')!;
  assert.equal(expo.category, 'exhibition');
  assert.equal(expo.date, '2026-11-18');
  assert.equal(expo.endDate, '2026-12-04');
  assert.equal(expo.price?.free, true);
  const jazz = events.find((x) => x.id === '2026111612562679')!;
  assert.equal(jazz.category, 'concert');
  assert.equal(jazz.price?.free, true);
  assert.equal(jazz.venue?.es, 'Bilborock');
});

test('Kulturklik: a search by name gives only what names it, as the plugin keeps it', () => {
  const page = parseKulturklikPage(fixture('kulturklik-search-bos'));
  assert.ok(page.events.length >= 5);
  assert.ok(page.events.every((e) => /Bilbao Orkestra Sinfonikoa/i.test(e.title.es ?? '')));
});

test('Kulturklik: the provinces a circle reaches, and the URL asked', () => {
  assert.deepEqual(provincesFor(BILBAO, 3).map((p) => p.code), [48]);
  // Llodio and Amurrio, in Araba, are 20 km away.
  assert.deepEqual(provincesFor(BILBAO, 25).map((p) => p.code), [48, 1]);
  assert.deepEqual(provincesFor({ latitude: 40.4168, longitude: -3.7038 }, 50), []);
  const u = new URL(upcomingUrl({ province: 48, type: 1, page: 2 }));
  assert.equal(u.host, 'api.euskadi.eus');
  assert.equal(u.searchParams.get('provinceNoraCode'), '48');
  assert.equal(u.searchParams.get('type'), '1');
  assert.equal(u.searchParams.get('_page'), '2');
  assert.equal(u.searchParams.get('_elements'), '100');
});

test('pictures only over https and from the declared hosts', () => {
  assert.equal(imageHostOk('https://opendata.euskadi.eus/x.jpg', ['opendata.euskadi.eus']), 'https://opendata.euskadi.eus/x.jpg');
  assert.equal(imageHostOk('http://opendata.euskadi.eus/x.jpg', ['opendata.euskadi.eus']), undefined);
  assert.equal(imageHostOk('https://evil.example/x.jpg', ['opendata.euskadi.eus']), undefined);
  assert.equal(imageHostOk('javascript:alert(1)', ['opendata.euskadi.eus']), undefined);
});

/* ---------- Euskadi's tourism agenda (real answer, recorded) ---------- */

test('tourism agenda: fiestas with their days, towns and places', () => {
  const events = parseTourismAgenda(fixture('euskadi-tourism-agenda'));
  assert.equal(events.length, 30);
  const ardoaraba = events.find((e) => e.title.es === 'Ardoaraba 2026')!;
  assert.equal(ardoaraba.provider, 'euskadi');
  assert.equal(ardoaraba.date, '2026-12-04');
  assert.equal(ardoaraba.endDate, '2026-12-08');
  assert.equal(ardoaraba.town?.es, 'Vitoria-Gasteiz');
  assert.ok(Math.abs(ardoaraba.latitude! - 42.85) < 0.01);
  assert.equal(ardoaraba.category, 'festival');
});

test('tourism agenda: one held in several towns is placed in its territory, without a point', () => {
  const events = parseTourismAgenda(fixture('euskadi-tourism-agenda'));
  const cup = events.find((e) => e.title.es === 'Donosti Cup')!;
  assert.equal(cup.town?.es, 'Gipuzkoa');
  assert.equal(cup.latitude, undefined);
  assert.equal(cup.category, 'sport');
  assert.equal(events.find((e) => e.title.es === 'Mercado de Antaño de Artziniega')?.category, 'fair');
});

/* ---------- Ticketmaster (its documentation's examples: no key to record real answers) ---------- */

test('Ticketmaster (documentation example): a search page, its event in the plugin’s shape', () => {
  const [e, ...rest] = parseTicketmasterPage(fixture('ticketmaster-docs-events'));
  assert.equal(rest.length, 0);
  assert.equal(e!.id, 'vvG1VZKS5pr1qy');
  assert.equal(e!.title.en, 'WGC Cadillac Championship - Sunday Ticket');
  assert.equal(e!.category, 'sport');
  assert.equal(e!.date, '2016-03-06');
  // timeTBA: no time.
  assert.equal(e!.time, undefined);
  assert.equal(e!.venue?.en, 'Trump National Doral');
  assert.equal(e!.town?.en, 'Miami');
  assert.equal(e!.onSaleAt, Date.parse('2015-10-02T11:00:00Z'));
  assert.ok(e!.image?.startsWith('https://s1.ticketm.net/'));
});

test('Ticketmaster (documentation example): an event’s details, with its time, price and performer', () => {
  const e = parseTicketmasterEvent(fixture('ticketmaster-docs-event') as never)!;
  assert.equal(e.title.en, 'Radiohead');
  assert.equal(e.category, 'concert');
  assert.equal(e.time, '19:30');
  assert.equal(e.startsAt, Date.parse('2016-07-27T23:30:00Z'));
  assert.deepEqual(e.price, { min: 80, max: 80, currency: 'USD' });
  assert.deepEqual(e.performers, ['Radiohead']);
  assert.ok(isDateOf(e, 'radiohead'));
  assert.ok(!isDateOf(e, 'Radio'));
});

test('Ticketmaster: the documented fields for a cancelled date, a presale and a date to be announced', () => {
  const base = { id: 'x', name: 'Rosalía', dates: { start: { localDate: '2027-06-12', localTime: '21:00:00', dateTime: '2027-06-12T19:00:00Z' }, timezone: 'Europe/Madrid', status: { code: 'cancelled' } } };
  assert.equal(parseTicketmasterEvent(base as never)?.cancelled, true);
  const sale = parseTicketmasterEvent({ ...base, dates: { ...base.dates, status: { code: 'onsale' } }, sales: { public: { startDateTime: '2027-01-20T09:00:00Z' }, presales: [{ startDateTime: '2027-01-18T09:00:00Z' }] } } as never)!;
  assert.equal(sale.onSaleAt, Date.parse('2027-01-20T09:00:00Z'));
  assert.equal(sale.presaleAt, Date.parse('2027-01-18T09:00:00Z'));
  assert.equal(parseTicketmasterEvent({ ...base, dates: { start: { dateTBD: true } } } as never), undefined);
});

test('Ticketmaster: the key goes in the query only, and never in an error', () => {
  const u = new URL(eventsUrl({ key: 'SECRETKEY123', keyword: 'Rosalía', place: BILBAO, radiusKm: 25, from: '2026-12-04', to: '2026-12-17', size: 50 }));
  assert.equal(u.host, 'app.ticketmaster.com');
  assert.equal(u.searchParams.get('apikey'), 'SECRETKEY123');
  assert.equal(u.searchParams.get('keyword'), 'Rosalía');
  assert.equal(u.searchParams.get('unit'), 'km');
  assert.equal(u.searchParams.get('radius'), '25');
  assert.equal(u.searchParams.get('geoPoint')?.length, 7);
  assert.equal(u.searchParams.get('startDateTime'), '2026-12-04T00:00:00Z');
  const err = withoutKey(new Error(`fetch failed: ${u.href}`), 'SECRETKEY123');
  assert.ok(!err.message.includes('SECRETKEY123'));
  assert.match(withoutKey(Object.assign(new Error('HTTP 401 SECRETKEY123'), { status: 401 }), 'SECRETKEY123').message, /refused the key/);
});

test('the plugin contacts these hosts and no other', () => {
  assert.deepEqual([...HOSTS].sort(), ['api.euskadi.eus', 'app.ticketmaster.com', 'opendata.euskadi.eus', 's1.ticketm.net']);
});
