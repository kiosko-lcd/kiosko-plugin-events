/**
 * For the tests: the sources' real answers (src/fixtures, recorded by
 * scripts/capture.ts; Murcia's saved by hand and trimmed; Ticketmaster's are
 * its documentation's examples), and a `fetch` that serves them and keeps
 * what was asked.
 */
import { readFileSync } from 'node:fs';
import type { AgendaEvent } from './types.ts';

// The tests' days and times are Bilbao's, wherever they run (imported first by every test file that needs it).
process.env.TZ = 'Europe/Madrid';

export const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
/** A fixture that isn't JSON (an iCalendar feed, a page), by its file name. */
export const fixtureText = (file: string): string => readFileSync(new URL(`./fixtures/${file}`, import.meta.url), 'utf8');

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
/** An iCalendar answer as a server sends it: lines ended by CRLF. */
export const calendar = (body: string, status = 200) => new Response(body.replace(/\r?\n/g, '\r\n'), { status, headers: { 'content-type': 'text/calendar; charset=UTF-8' } });
export const html = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });

export interface Asked {
  url: URL;
  headers: Record<string, string>;
}

/**
 * A `fetch` that answers with the first route whose test matches the URL
 * (`host/path?query` as a string), 404 otherwise, recording each request.
 */
export function fakeFetch(routes: [RegExp, (url: URL) => Response][]) {
  const asked: Asked[] = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const h = init?.headers instanceof Headers ? Object.fromEntries(init.headers.entries()) : ((init?.headers ?? {}) as Record<string, string>);
    asked.push({ url, headers: Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v])) });
    const route = routes.find(([re]) => re.test(`${url.host}${url.pathname}${url.search}`));
    return route ? route[1](url) : json({ error: 'not found' }, 404);
  }) as typeof globalThis.fetch;
  return { fetch, asked };
}

/** An event for the widgets' tests, with what a test doesn't care about filled in. */
export function ev(key: string, o: Partial<AgendaEvent> & { start: number }): AgendaEvent {
  const d = new Date(o.start);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { key, title: key, category: 'concert', date, timed: true, sources: ['kulturklik'], venue: 'Bilborock', town: 'Bilbao', km: 1, ...o };
}

/** A local time, as `new Date(y, m - 1, d, h, min)`. */
export const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
