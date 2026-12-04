/**
 * The pictures of the README and the store (docs/*.png), painted by Kiosko's
 * own compositor with the sample data (an evening and a weekend in Bilbao,
 * made-up performers), at the sizes panels have; and the «Agenda» template
 * as a whole page.
 *
 *   node --conditions=source scripts/screenshots.ts
 */
import { writeFileSync } from 'node:fs';
import { Registry, composePage, composeWidget, normalize } from '@kiosko/core';
import { themeById } from '@kiosko/sdk';
import core from '@kiosko/plugin-core';
import plugin from '../src/index.ts';

const registry = new Registry();
registry.add(core);
registry.add(plugin);
const cfg = normalize({ locale: 'en', theme: 'midnight', location: { latitude: 43.263, longitude: -2.935, name: 'Bilbao' } });
const theme = themeById('midnight');
// A Friday evening.
const now = Date.parse('2026-12-04T18:12:00');

const shots: [string, string, number, number, Record<string, unknown>?, string?][] = [
  ['upcoming.png', 'upcoming', 600, 320, undefined, 'What’s on'],
  ['upcoming-weekend.png', 'upcoming', 480, 480, { when: 'weekend', layout: 'detailed' }],
  ['upcoming-bar.png', 'upcoming', 1880, 440],
  ['upcoming-small.png', 'upcoming', 320, 240],
  ['artists.png', 'artists', 480, 300, undefined, 'Your artists'],
  ['artists-small.png', 'artists', 320, 160],
  ['spotlight.png', 'spotlight', 480, 300],
];
for (const [file, w, width, height, options, title] of shots) {
  const r = composeWidget({ cfg, registry, theme, type: `events/${w}`, width, height, now, ...(options ? { options } : {}), ...(title ? { title } : {}) });
  writeFileSync(new URL(`../docs/${file}`, import.meta.url), r.canvas.toBuffer('image/png'));
  console.log(`docs/${file}`);
}

// The «Agenda» template, wide, on a 1280×480 panel.
const [agenda] = plugin.templates!;
const GRID = 100;
const page = {
  id: 'agenda',
  name: 'Agenda',
  grid: { cols: GRID, rows: GRID, gap: 0, padding: 0 },
  gravity: 'none' as const,
  background: { color: theme.colors.bg },
  tiles: agenda!.wide.map((t, i) => ({
    id: `t${i}`,
    x: Math.round(t.x * GRID),
    y: Math.round(t.y * GRID),
    w: Math.round(t.w * GRID),
    h: Math.round(t.h * GRID),
    rotateMs: 0,
    chrome: t.chrome ?? ('auto' as const),
    widgets: t.widgets.slice(0, 1).map((x, j) => (typeof x === 'string' ? { id: `w${i}${j}`, type: `events/${x}`, options: {} } : { id: `w${i}${j}`, type: `events/${x[0]}`, options: x[1] })),
  })),
};
const r = composePage({ cfg, screen: { width: 1280, height: 480, pixelShift: { enabled: false, amplitude: 0, periodMs: 1 } }, page: page as never, theme, registry, now, working: true, dataOf: () => undefined, sourcesOf: () => ({}), preview: true, demo: true, noShift: true });
writeFileSync(new URL('../docs/agenda.png', import.meta.url), r.canvas.toBuffer('image/png'));
console.log('docs/agenda.png');
