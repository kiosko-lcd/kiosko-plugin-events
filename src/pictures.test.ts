import { fakeFetch } from './test-helpers.ts';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { CanvasApi } from '@kiosko/sdk';
import { allowed, FAILED_MS, KEEP_FILES, forgetPictures, pictureOf, prune } from './pictures.ts';

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'kiosko-events-pictures-'));
  dirs.push(d);
  return d;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
beforeEach(() => forgetPictures());

const canvas = { createCanvas, loadImage } as unknown as CanvasApi;
const NOW = Date.UTC(2026, 11, 4, 17);
const URL_OK = 'https://opendata.euskadi.eus/contenidos/evento/1/es_def/images/a.jpg';

async function png(w: number, h: number): Promise<Buffer> {
  const c = createCanvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = '#4da3ff';
  g.fillRect(0, 0, w, h);
  return c.encode('png');
}

test('only over https, from the hosts the plugin declares', () => {
  assert.ok(allowed(URL_OK));
  assert.ok(allowed('https://s1.ticketm.net/dam/a/1/x_RETINA_PORTRAIT_16_9.jpg'));
  assert.ok(allowed('https://eventos.murcia.es/_files/_event/_162370/_header_img/_246059.jpe'));
  assert.ok(!allowed('http://opendata.euskadi.eus/a.jpg'));
  assert.ok(!allowed('https://example.org/a.jpg'));
  assert.ok(!allowed('file:///etc/passwd'));
  assert.ok(!allowed('not a url'));
});

test('downloaded once, kept in the cache folder, decoded at the size asked', async () => {
  const body = await png(800, 600);
  const f = fakeFetch([[/opendata\.euskadi\.eus/, () => new Response(body, { headers: { 'content-type': 'image/png' } })]]);
  const dir = tmp();
  const a = await pictureOf(URL_OK, { width: 400, height: 300 }, { dir, canvas, now: NOW, fetch: f.fetch });
  assert.ok(a && a.width > 0);
  const b = await pictureOf(URL_OK, { width: 400, height: 300 }, { dir, canvas, now: NOW, fetch: f.fetch });
  assert.ok(b);
  assert.equal(f.asked.length, 1);
  assert.match(f.asked[0]!.headers['user-agent'] ?? '', /^kiosko-plugin-events\/[\d.]+ Kiosko/);
  assert.equal(readdirSync(dir).filter((x) => x.endsWith('.img')).length, 1);
});

test('one that fails is not asked again for half a day; one from elsewhere is never asked', async () => {
  const f = fakeFetch([[/opendata\.euskadi\.eus/, () => new Response('gone', { status: 404 })]]);
  const dir = tmp();
  assert.equal(await pictureOf(URL_OK, { width: 400, height: 300 }, { dir, canvas, now: NOW, fetch: f.fetch }), null);
  assert.equal(await pictureOf(URL_OK, { width: 400, height: 300 }, { dir, canvas, now: NOW + 3600_000, fetch: f.fetch }), null);
  assert.equal(f.asked.length, 1);
  await pictureOf(URL_OK, { width: 400, height: 300 }, { dir, canvas, now: NOW + FAILED_MS + 1, fetch: f.fetch });
  assert.equal(f.asked.length, 2);
  assert.equal(await pictureOf('https://example.org/a.jpg', { width: 400, height: 300 }, { dir, canvas, now: NOW, fetch: f.fetch }), null);
  assert.equal(f.asked.length, 2);
});

test('the cache folder keeps the newest few', () => {
  const dir = tmp();
  for (let i = 0; i < KEEP_FILES + 5; i++) {
    const file = join(dir, `${String(i).padStart(3, '0')}.img`);
    writeFileSync(file, 'x');
    utimesSync(file, new Date(NOW - i * 60_000), new Date(NOW - i * 60_000));
  }
  prune(dir, NOW);
  const left = readdirSync(dir).sort();
  assert.equal(left.length, KEEP_FILES);
  assert.equal(left[0], '000.img');
});
