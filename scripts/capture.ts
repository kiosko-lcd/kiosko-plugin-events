/**
 * Records the real answers the parser tests read (src/fixtures), trimmed to
 * a few dozen events each so the repository stays small: Kulturklik's
 * upcoming events in Bizkaia and a search by name, and Euskadi's tourism
 * agenda. Six requests, once; run it again when a source changes its shape:
 *
 *   node --conditions=source scripts/capture.ts
 *
 * Ticketmaster's fixtures are the examples of its documentation
 * (developer.ticketmaster.com, Discovery API v2), kept as they are there:
 * without a key, nothing of it can be recorded.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { upcomingUrl } from '../src/providers/kulturklik.ts';
import { TOURISM_AGENDA } from '../src/providers/euskadi.ts';
import { USER_AGENT } from '../src/version.ts';

const dir = join(import.meta.dirname, '..', 'src', 'fixtures');
const KEEP = 30;

async function get(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  // The tourism agenda has raw line breaks inside its strings.
  return JSON.parse((await res.text()).replace(/[\u0000-\u001f]+/g, ' '));
}

function save(name: string, value: unknown): void {
  writeFileSync(join(dir, name), `${JSON.stringify(value, null, 1)}\n`);
  console.log(`✓ ${name}`);
}

type Page = { items: unknown[] } & Record<string, unknown>;

// The first page of Bizkaia's upcoming events: the first 30 of them.
const bizkaia = (await get(upcomingUrl({ province: 48, page: 1 }))) as Page;
save('kulturklik-upcoming-bizkaia.json', { ...bizkaia, items: bizkaia.items.slice(0, KEEP) });

// A search by name, as the plugin does for a followed artist.
const search = (await get(upcomingUrl({ name: 'Bilbao Orkestra Sinfonikoa', page: 1, size: 50 }))) as Page;
save('kulturklik-search-bos.json', { ...search, items: search.items.slice(0, KEEP) });

// The tourism agenda: the first 30, and every one held in more than one town (a few).
const tourism = (await get(TOURISM_AGENDA)) as Record<string, unknown>[];
const several = tourism.filter((e) => String(e.municipalitycode ?? '').trim().includes(' '));
save('euskadi-tourism-agenda.json', [...new Set([...tourism.slice(0, KEEP), ...several.slice(0, 5)])]);
