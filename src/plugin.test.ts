import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Field } from '@kiosko/sdk';
import plugin from './index.ts';
import { VERSION } from './version.ts';

const json = (file: string) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));

test('one version everywhere: package.json, the manifest, the plugin and its User-Agent', () => {
  const pkg = json('package.json');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(plugin.version, pkg.version);
  assert.equal(json('kiosko-manifest.json').version, pkg.version);
  assert.equal(VERSION, pkg.version);
  assert.equal(pkg.kiosko.id, plugin.id);
  assert.equal(pkg.kiosko.sdk, plugin.sdk);
  assert.deepEqual(pkg.kiosko.languages, plugin.languages);
});

test('it contacts the Basque open data, Murcia’s agenda, Ticketmaster and their pictures’ hosts, nothing else', () => {
  assert.deepEqual(plugin.permissions, { network: ['api.euskadi.eus', 'opendata.euskadi.eus', 'eventos.murcia.es', 'app.ticketmaster.com', 's1.ticketm.net'] });
  assert.deepEqual(plugin.languages, ['en', 'es', 'de', 'zh-Hant', 'zh-Hans']);
});

test('the Ticketmaster key is a secret field; the source watches for alerts only when the user says', () => {
  const [source] = plugin.sources ?? [];
  assert.equal(source?.background, true);
  const props = (source!.options as { props: Record<string, Field & { secret?: boolean }> }).props;
  assert.equal(props.ticketmasterKey?.secret, true);
  assert.equal(props.artists?.kind, 'list');
});

test('the Agenda template is made of the plugin’s own widgets', () => {
  const ids = new Set((plugin.widgets ?? []).map((w) => w.id));
  const [agenda] = plugin.templates ?? [];
  assert.equal(agenda?.id, 'agenda');
  for (const layout of [agenda!.wide, agenda!.square ?? [], agenda!.tall ?? []]) {
    for (const tile of layout) for (const w of tile.widgets) assert.ok(ids.has(typeof w === 'string' ? w : w[0]), JSON.stringify(w));
    const area = layout.reduce((a, t) => a + t.w * t.h, 0);
    assert.ok(Math.abs(area - 1) < 1e-9, `covers the page: ${area}`);
  }
});

test('demo data names no real place on the network: no domain in it', () => {
  const text = JSON.stringify([...(plugin.widgets ?? []).map((w) => w.demo?.({ options: {} as never, now: 0, locale: 'en' })), ...(plugin.sources ?? []).map((s) => s.demo?.({ now: 0, locale: 'en' }))]);
  assert.deepEqual([...text.matchAll(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi)].map((m) => m[0]), []);
});
