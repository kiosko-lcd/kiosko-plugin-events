import { at, ev } from './test-helpers.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceAlerts } from '@kiosko/sdk/testing';
import { demoEvents } from './demo.ts';
import { agendaSource } from './source.ts';
import type { EventsData } from './types.ts';
import { ANNOUNCED_FOR_MS, HEADS_UP_MS, ON_SALE_FOR_MS, watchAlerts } from './watch.ts';

const NOW = at(2026, 12, 4, 18);
const H = 3600_000;

const data = (followed: EventsData['followed']): EventsData => ({ radiusKm: 25, events: [], followed, artists: ['Luna Garai'], credits: ['kulturklik'], problems: [], notes: [], fetchedAt: NOW });

test('quiet when nothing is new and no sale is near', () => {
  assert.deepEqual(watchAlerts(data([ev('kulturklik:1', { start: NOW + 10 * 24 * H, follows: 'Luna Garai', seenAt: NOW - 30 * 24 * H })]), NOW), []);
  assert.deepEqual(watchAlerts(undefined, NOW), []);
});

test('a new date: for three days, with who, where and when', () => {
  const e = ev('ticketmaster:G5', { title: 'Luna Garai — Itsasoa tour', start: at(2027, 2, 6, 21), follows: 'Luna Garai', town: 'Madrid', venue: 'Movistar Arena', sources: ['ticketmaster'], seenAt: NOW - H, announced: true });
  const [a, ...rest] = watchAlerts(data([e]), NOW);
  assert.equal(rest.length, 0);
  assert.equal(a!.id, 'new-ticketmaster_G5');
  assert.equal(a!.level, 'info');
  assert.equal((a!.title as Record<string, string>).es, 'Nueva fecha: Luna Garai');
  assert.match((a!.text as Record<string, string>).es!, /^Madrid · sáb, 6 feb 21:00 · Movistar Arena$/);
  assert.equal(a!.expiresAt, NOW - H + ANNOUNCED_FOR_MS);
  assert.deepEqual(watchAlerts(data([e]), NOW - H + ANNOUNCED_FOR_MS + 1), []);
  // Not for one that was cancelled, nor for one already past.
  assert.deepEqual(watchAlerts(data([{ ...e, cancelled: true }]), NOW), []);
});

test('tickets on sale: the day before, then at the moment, for three hours', () => {
  const sale = at(2026, 12, 5, 10);
  const e = ev('ticketmaster:X', { start: at(2027, 2, 6, 21), follows: 'Luna Garai', sources: ['ticketmaster'], onSaleAt: sale, seenAt: NOW - 30 * 24 * H });
  assert.deepEqual(watchAlerts(data([e]), sale - HEADS_UP_MS - 1), []);
  const [soon] = watchAlerts(data([e]), NOW);
  assert.equal(soon!.id, 'soon-ticketmaster_X');
  assert.equal((soon!.title as Record<string, string>).es, 'Entradas a la venta mañana a las 10:00');
  assert.equal(soon!.expiresAt, sale);
  const [now] = watchAlerts(data([e]), sale + 60_000);
  assert.equal(now!.id, 'sale-ticketmaster_X');
  assert.equal(now!.level, 'warn');
  assert.equal(now!.sound, 'chime');
  assert.equal(now!.expiresAt, sale + ON_SALE_FOR_MS);
  assert.deepEqual(watchAlerts(data([e]), sale + ON_SALE_FOR_MS + 1), []);
});

test('the source raises them from its data alone, with its demo too', () => {
  const now = at(2026, 12, 4, 18);
  const alerts = sourceAlerts(agendaSource, { now, locale: 'es' });
  // The demo's Madrid date goes on sale tomorrow at 10:00.
  assert.deepEqual(alerts.map((a) => a.id), ['soon-demo_11']);
  assert.deepEqual(watchAlerts(demoEvents(now, 'es'), now).map((a) => a.id), ['soon-demo_11']);
});
