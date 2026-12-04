/**
 * Sample data for the gallery, the editor and the pictures in docs/: an
 * evening and a weekend in Bilbao, at real venues, with made-up performers
 * (none of them is announcing anything). Laid out from `now`, so it always
 * looks like what's on next.
 */
import { addDays, dayOf, weekendOf } from './dates.ts';
import type { AgendaEvent, Category, EventsData, Price, ProviderId } from './types.ts';

const MIN = 60_000;
const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (at: number) => `${pad(new Date(at).getHours())}:${pad(new Date(at).getMinutes())}`;

interface Sample {
  title: Record<'en' | 'es', string>;
  category: Category;
  venue: string;
  town: string;
  km: number;
  price?: Price;
  follows?: string;
  cancelled?: boolean;
  onSaleInMs?: number;
}

const eur = (min: number, max = min): Price => ({ min, max, currency: 'EUR' });

function event(key: string, s: Sample, start: number, locale: string, timed = true): AgendaEvent {
  const en = !locale.startsWith('es');
  return {
    key: `demo:${key}`,
    title: en ? s.title.en : s.title.es,
    category: s.category,
    date: dayOf(start),
    ...(timed ? { time: hhmm(start) } : {}),
    start,
    timed,
    venue: s.venue,
    town: s.town,
    km: s.km,
    ...(s.price ? { price: s.price } : {}),
    sources: ['kulturklik'],
    ...(s.cancelled ? { cancelled: true } : {}),
    ...(s.follows ? { follows: s.follows } : {}),
  };
}

/** A local day and time from `now`'s day: `days` later, at `h:m`. */
const at = (now: number, days: number, h: number, m = 0) => {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, h, m).getTime();
};
const atDay = (day: string, h: number, m = 0) => {
  const [y, mo, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(y, mo - 1, d, h, m).getTime();
};

export function demoEvents(now: number, locale: string): EventsData {
  // Tonight: an hour and two and a half from now, on the half hour.
  const soon = Math.ceil(now / (30 * MIN)) * 30 * MIN;
  const we = weekendOf(now);
  const sat = addDays(we.from, 1);
  const sun = addDays(we.from, 2);
  const events: AgendaEvent[] = [
    event('1', { title: { en: 'Luna Garai: “Itsasoa”', es: 'Luna Garai: «Itsasoa»' }, category: 'concert', venue: 'Kafe Antzokia', town: 'Bilbao', km: 0.6, price: eur(18, 22), follows: 'Luna Garai' }, soon + 60 * MIN, locale),
    event('2', { title: { en: 'The House of Bernarda Alba', es: 'La casa de Bernarda Alba' }, category: 'theatre', venue: 'Teatro Arriaga', town: 'Bilbao', km: 0.9, price: eur(15, 30) }, soon + 90 * MIN, locale),
    event('3', { title: { en: 'Jazz jam session', es: 'Jam session de jazz' }, category: 'concert', venue: 'Bilborock', town: 'Bilbao', km: 1.2, price: { free: true }, cancelled: true }, soon + 150 * MIN, locale),
    event('4', { title: { en: 'Puppets in the square: “Txotxongiloak”', es: 'Títeres en la plaza: «Txotxongiloak»' }, category: 'kids', venue: 'Plaza Nueva', town: 'Bilbao', km: 0.8, price: { free: true } }, at(now, 1, 12), locale),
    event('5', { title: { en: 'Los Faros + guests', es: 'Los Faros + invitados' }, category: 'concert', venue: 'Bilborock', town: 'Bilbao', km: 1.2, price: eur(12) }, atDay(we.from, 21), locale),
    event('6', { title: { en: '“Ur”, contemporary dance', es: '«Ur», danza contemporánea' }, category: 'dance', venue: 'Teatro Campos Elíseos', town: 'Bilbao', km: 1.4, price: eur(20) }, atDay(sat, 20), locale),
    event('7', { title: { en: 'Christmas fair', es: 'Feria de Navidad' }, category: 'festival', venue: 'Muxikebarri', town: 'Getxo', km: 11.3, price: { free: true } }, atDay(sat, 11), locale, false),
    event('8', { title: { en: 'Ibai Ensemble: Mozart and Franck', es: 'Ibai Ensemble: Mozart y Franck' }, category: 'concert', venue: 'Palacio Euskalduna', town: 'Bilbao', km: 1.8, price: eur(15, 34), follows: 'Ibai Ensemble' }, atDay(sun, 19), locale),
    event('9', { title: { en: 'Storytelling in Basque', es: 'Cuentacuentos en euskera' }, category: 'kids', venue: 'Clara Campoamor library', town: 'Barakaldo', km: 7.5, price: { free: true } }, atDay(sun, 11, 30), locale),
    event('10', { title: { en: 'Stand-up comedy night', es: 'Noche de monólogos' }, category: 'theatre', venue: 'Teatro Campos Elíseos', town: 'Bilbao', km: 1.4, price: eur(15) }, atDay(addDays(sun, 4), 20, 30), locale),
  ].sort((a, b) => a.start - b.start);
  const madrid = at(now, 61, 21);
  const followed: AgendaEvent[] = [
    events.find((e) => e.key === 'demo:1')!,
    events.find((e) => e.key === 'demo:8')!,
    {
      ...event('11', { title: { en: 'Luna Garai — Itsasoa tour', es: 'Luna Garai — gira Itsasoa' }, category: 'concert', venue: 'Movistar Arena', town: 'Madrid', km: 323, price: eur(35, 60), follows: 'Luna Garai' }, madrid, locale),
      sources: ['ticketmaster'] as ProviderId[],
      onSaleAt: at(now, 1, 10),
    },
    {
      ...event('12', { title: { en: 'Ibai Ensemble', es: 'Ibai Ensemble' }, category: 'concert', venue: 'Kursaal', town: 'Donostia / San Sebastián', km: 79, price: eur(20, 40), follows: 'Ibai Ensemble' }, at(now, 23, 20), locale),
    },
  ].sort((a, b) => a.start - b.start);
  return {
    place: { latitude: 43.263, longitude: -2.935, name: 'Bilbao' },
    radiusKm: 25,
    events,
    followed,
    artists: ['Luna Garai', 'Ibai Ensemble'],
    credits: ['kulturklik', 'euskadi'],
    problems: [],
    notes: [],
    fetchedAt: now,
  };
}
