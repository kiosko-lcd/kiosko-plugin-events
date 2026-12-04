import { at, fakeFetch, fixture, json } from './test-helpers.ts';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validate } from '@kiosko/sdk';
import { renderWidget } from '@kiosko/sdk/testing';
import { artists, pickFollowed } from './artists.ts';
import { forgetTourism } from './providers/euskadi.ts';
import { ARTIST_MS, forgetEvents, readEvents, SOURCE, sourceOptions, type SourceOptions } from './source.ts';
import { watchAlerts } from './watch.ts';

const BILBAO = { latitude: 43.263, longitude: -2.935, name: 'Bilbao' };
const NOW = at(2026, 12, 4, 12);
const KEY = 'TESTKEY0123456789';
const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'kiosko-events-test-'));
  dirs.push(d);
  return d;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

beforeEach(() => {
  forgetEvents();
  forgetTourism();
});

const options = (o: Partial<SourceOptions> = {}) => validate(sourceOptions, o).value as SourceOptions;

type Page = { items: unknown[]; totalPages: number; currentPage: number };
const bizkaia = fixture('kulturklik-upcoming-bizkaia') as Page;
const bos = fixture('kulturklik-search-bos') as Page;
const tourism = fixture('euskadi-tourism-agenda');
const empty = (page: number) => ({ totalItems: 0, totalPages: 0, currentPage: page, items: [] });

/** Kulturklik and the tourism agenda as they answered; Bizkaia's first page, nothing after it. */
function basque(o: { search?: Page; kulturklik?: (url: URL) => Response; tourism?: (url: URL) => Response } = {}) {
  return fakeFetch([
    [/^api\.euskadi\.eus\/culture\/events\/v1\.0\/events\/upcoming\?.*name=/, () => json(o.search ?? bos)],
    [/^api\.euskadi\.eus\/culture\/events\/v1\.0\/events\/upcoming\?/, o.kulturklik ?? ((u) => json(u.searchParams.get('provinceNoraCode') === '48' && u.searchParams.get('_page') === '1' ? bizkaia : empty(Number(u.searchParams.get('_page')))))],
    [/^opendata\.euskadi\.eus\/.*agenda\.json/, o.tourism ?? (() => json(tourism, 200, { 'last-modified': 'Thu, 03 Dec 2026 06:00:00 GMT' }))],
    [/^app\.ticketmaster\.com\//, () => json(fixture('ticketmaster-docs-events'))],
  ]);
}

test('Bilbao: Kulturklik for Bizkaia and Araba, the tourism agenda, no Ticketmaster without a key', async () => {
  const f = basque();
  const data = await readEvents({ options: options(), now: NOW, location: BILBAO, locale: 'es', fetch: f.fetch });
  const hosts = f.asked.map((a) => `${a.url.host}${a.url.searchParams.get('provinceNoraCode') ? `#${a.url.searchParams.get('provinceNoraCode')}` : ''}`);
  assert.ok(hosts.includes('api.euskadi.eus#48'));
  assert.ok(hosts.includes('api.euskadi.eus#1'));
  assert.ok(hosts.includes('opendata.euskadi.eus'));
  assert.ok(!hosts.some((h) => h.includes('ticketmaster')));
  assert.ok(f.asked.length <= 6, `${f.asked.length} requests`);
  // Every request says who asks, and nothing about the user.
  for (const a of f.asked) assert.match(a.headers['user-agent'] ?? '', /^kiosko-plugin-events\/\d/);
  assert.deepEqual(data.notes, []);
  assert.deepEqual(data.credits, ['kulturklik', 'euskadi']);
  assert.ok(data.events.length >= 8, `${data.events.length} events`);
  for (const e of data.events) {
    assert.ok(e.km !== undefined && e.km <= 25, `${e.title}: ${e.km} km`);
    assert.ok(['concert', 'theatre', 'dance', 'festival', 'kids', 'fair'].includes(e.category), e.category);
  }
  // Within 25 km: Leioa's play; not Durango's or Elorrio's (30-odd km).
  assert.ok(data.events.some((e) => e.town === 'Leioa'));
  assert.ok(!data.events.some((e) => e.town === 'Durango' || e.town === 'Elorrio'));
  // Soonest first.
  assert.ok(data.events.every((e, i, a) => i === 0 || a[i - 1]!.start <= e.start));
});

test('what isn’t due isn’t asked again; a new radius is asked at once, the tourism agenda only if it changed', async () => {
  const f = basque({ tourism: (u) => json(tourism, 200, { 'last-modified': 'Thu, 03 Dec 2026 06:00:00 GMT' }) });
  const dir = tmp();
  await readEvents({ options: options(), now: NOW, location: BILBAO, locale: 'es', cacheDir: dir, fetch: f.fetch });
  const first = f.asked.length;
  await readEvents({ options: options(), now: NOW + 30 * 60_000, location: BILBAO, locale: 'es', cacheDir: dir, fetch: f.fetch });
  assert.equal(f.asked.length, first);
  // After a restart, from what was kept in the cache folder.
  forgetEvents();
  await readEvents({ options: options(), now: NOW + 60 * 60_000, location: BILBAO, locale: 'es', cacheDir: dir, fetch: f.fetch });
  assert.equal(f.asked.length, first);
  // A smaller circle: asked again, the tourism agenda with If-Modified-Since.
  const g = basque({ tourism: () => new Response(null, { status: 304 }) });
  const data = await readEvents({ options: options({ radiusKm: 5 }), now: NOW + 90 * 60_000, location: BILBAO, locale: 'es', cacheDir: dir, fetch: g.fetch });
  const t = g.asked.find((a) => a.url.host === 'opendata.euskadi.eus');
  assert.ok(t, 'the tourism agenda was asked');
  assert.equal(t.headers['if-modified-since'], 'Thu, 03 Dec 2026 06:00:00 GMT');
  assert.deepEqual(data.problems, []);
  assert.ok(data.events.every((e) => e.km! <= 5));
});

test('a source that fails: its last events stay, it says so, and it isn’t asked before it said', async () => {
  const dir = tmp();
  await readEvents({ options: options(), now: NOW, location: BILBAO, locale: 'es', cacheDir: dir, fetch: basque().fetch });
  const ok = await readEvents({ options: options(), now: NOW, location: BILBAO, locale: 'es', cacheDir: dir, fetch: basque().fetch });
  const down = basque({ kulturklik: () => json({ error: 'busy' }, 503, { 'retry-after': '7200' }) });
  const later = NOW + 13 * 3600_000;
  const data = await readEvents({ options: options(), now: later, location: BILBAO, locale: 'es', cacheDir: dir, fetch: down.fetch });
  assert.ok(data.problems.some((p) => p.provider === 'kulturklik'));
  assert.equal(data.events.filter((e) => e.sources.includes('kulturklik')).length, ok.events.filter((e) => e.sources.includes('kulturklik') && (e.endDate ?? e.date) >= '2026-12-05').length);
  const asked = down.asked.length;
  await readEvents({ options: options(), now: later + 3600_000, location: BILBAO, locale: 'es', cacheDir: dir, fetch: down.fetch });
  assert.equal(down.asked.length, asked, 'asked again before Retry-After');
});

test('Ticketmaster: asked with the key, which never shows in the data, the problems or the log', async () => {
  const lines: string[] = [];
  const f = fakeFetch([[/^app\.ticketmaster\.com\//, () => json({ fault: { faultstring: `Invalid ApiKey ${KEY}` } }, 401)]]);
  const data = await readEvents({ options: options({ ticketmasterKey: KEY, providers: ['ticketmaster'], artists: ['Radiohead'] }), now: NOW, location: BILBAO, locale: 'es', fetch: f.fetch, log: (m) => lines.push(m) });
  assert.ok(f.asked.length >= 1);
  assert.ok(f.asked.every((a) => a.url.searchParams.get('apikey') === KEY));
  assert.ok(data.problems.some((p) => p.provider === 'ticketmaster' && /refused the key/.test(p.message)));
  assert.ok(!JSON.stringify(data).includes(KEY));
  assert.ok(!lines.join('\n').includes(KEY));
});

test('Ticketmaster: its documented answer, placed and timed (an example far from Bilbao, so kept out by distance)', async () => {
  const f = fakeFetch([[/^app\.ticketmaster\.com\//, () => json(fixture('ticketmaster-docs-events'))]]);
  const data = await readEvents({ options: options({ ticketmasterKey: KEY, providers: ['ticketmaster'] }), now: Date.UTC(2016, 2, 1), location: BILBAO, locale: 'en', fetch: f.fetch });
  const u = f.asked[0]!.url;
  assert.equal(u.searchParams.get('radius'), '25');
  assert.equal(u.searchParams.get('unit'), 'km');
  assert.deepEqual(data.credits, ['ticketmaster']);
  assert.deepEqual(data.events, []);
});

test('no place: it says so and asks nothing; a place no agenda covers, without a key: it says so', async () => {
  const f = basque();
  const none = await readEvents({ options: options(), now: NOW, locale: 'es', fetch: f.fetch });
  assert.deepEqual(none.notes, ['no-place']);
  assert.equal(f.asked.length, 0);
  const madrid = await readEvents({ options: options(), now: NOW, location: { latitude: 40.4168, longitude: -3.7038 }, locale: 'es', fetch: f.fetch });
  assert.deepEqual(madrid.notes, ['no-source-here']);
  assert.equal(f.asked.length, 0);
});

test('followed names: their dates, and only a date that appears later is an announcement', async () => {
  const dir = tmp();
  const name = 'Bilbao Orkestra Sinfonikoa';
  const first = { ...bos, items: bos.items.slice(0, -1) };
  const a = await readEvents({ options: options({ artists: [name] }), now: NOW, location: BILBAO, locale: 'es', cacheDir: dir, dataDir: dir, fetch: basque({ search: first }).fetch });
  assert.ok(a.followed.length >= 3);
  assert.ok(a.followed.every((e) => e.follows === name));
  // What it found the first time it looked is not news.
  assert.ok(a.followed.every((e) => !e.announced));
  assert.deepEqual(watchAlerts(a, NOW).filter((x) => x.id.startsWith('new-')), []);
  // Half a day later, one more date.
  const later = NOW + ARTIST_MS + 60_000;
  const f = basque({ search: bos });
  const b = await readEvents({ options: options({ artists: [name] }), now: later, location: BILBAO, locale: 'es', cacheDir: dir, dataDir: dir, fetch: f.fetch });
  assert.ok(f.asked.some((x) => x.url.searchParams.get('name') === name));
  const news = b.followed.filter((e) => e.announced);
  assert.equal(news.length, 1);
  const alerts = watchAlerts(b, later).filter((x) => x.id.startsWith('new-'));
  assert.equal(alerts.length, 1);
  assert.match(JSON.stringify(alerts[0]!.title), /Bilbao Orkestra Sinfonikoa/);
  // Remembered in the data folder: a restart doesn't announce it again, nor forget it was new.
  forgetEvents();
  const c = await readEvents({ options: options({ artists: [name] }), now: later + 60_000, location: BILBAO, locale: 'es', cacheDir: dir, dataDir: dir, fetch: basque({ search: bos }).fetch });
  assert.deepEqual(c.followed.filter((e) => e.announced).map((e) => e.key), news.map((e) => e.key));
});

test('followed, on the recorded search: a concert on two days at its next one, the open season left out', async () => {
  const name = 'Bilbao Orkestra Sinfonikoa';
  const data = await readEvents({ options: options({ artists: [name] }), now: NOW, location: BILBAO, locale: 'es', fetch: basque().fetch });
  // «Temporada 2026-2027» runs from October to June: the agenda's, not news.
  assert.ok(!data.followed.some((e) => /Temporada/.test(e.title)));
  // «Compositores y organistas», 3 and 4 December at 19:30: at noon on the 4th, tonight's.
  const next = pickFollowed(data, { perArtist: 1 }, NOW)[0]!;
  assert.match(next.title, /Compositores y organistas/);
  assert.equal(next.start, at(2026, 12, 4, 19, 30));
  const texts = renderWidget(artists, { now: NOW, locale: 'es', sources: { [SOURCE]: data }, size: { w: 480, h: 300 } }).texts;
  assert.ok(texts.includes('7 h 30'), texts.join(' | '));
  assert.ok(!texts.includes('ahora') && !texts.includes('en curso'), texts.join(' | '));
  assert.ok(!pickFollowed(data, { perArtist: 0 }, at(2026, 12, 4, 21, 30)).some((e) => /Compositores/.test(e.title)));
  // Asked for, the season is there.
  forgetEvents();
  const all = await readEvents({ options: options({ artists: [name], includeOngoing: true }), now: NOW, location: BILBAO, locale: 'es', fetch: basque().fetch });
  assert.ok(all.followed.some((e) => /Temporada/.test(e.title)));
});
