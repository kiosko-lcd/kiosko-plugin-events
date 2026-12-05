import { at, fixture, fixtureText } from './test-helpers.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { km } from './geo.ts';
import { contentLine, icsTime, parseCalendar, unescapeText, unfold } from './ics.ts';
import { parseTourismAgenda } from './providers/euskadi.ts';
import { imageHostOk, parseKulturklikPage, provincesFor, upcomingUrl } from './providers/kulturklik.ts';
import { FEEDS, feedsFor, KIND_ORDER, mergeFeeds, murcia, MURCIA_CENTRE, pageUrl, parseEventPage, parseMurciaCalendar, priceOfText, unquote, UPCOMING, venueOf } from './providers/murcia.ts';
import { eventsUrl, isDateOf, parseTicketmasterEvent, parseTicketmasterPage, withoutKey } from './providers/ticketmaster.ts';
import { HOSTS, IMAGE_HOSTS } from './providers/index.ts';
import { CATEGORIES } from './types.ts';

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

/* ---------- Murcia's agenda (real feeds and a page, saved on 5 December 2026) ---------- */

// Saturday 5 December 2026, 9:00 in Murcia.
const MURCIA_NOW = at(2026, 12, 5, 9);
const MURCIA = { latitude: 37.9922, longitude: -1.1307 };
const MOLINA = { latitude: 38.0545, longitude: -1.2077 };
const EL_PALMAR = { latitude: 37.9389, longitude: -1.1593 };
const CARTAGENA = { latitude: 37.6257, longitude: -0.9966 };
const feedOf = (file: string, kind: Parameters<typeof parseMurciaCalendar>[1]) => parseMurciaCalendar(fixtureText(file), kind, MURCIA_NOW);

test('iCalendar: folded lines, escapes, parameters, and what isn’t a calendar', () => {
  assert.deepEqual(unfold('SUMMARY:Concierto de\r\n  Navidad\r\n\tflamenca\r\nEND:VEVENT'), ['SUMMARY:Concierto de Navidadflamenca', 'END:VEVENT']);
  assert.equal(unescapeText(String.raw`a\, b\; c\\d\ne\Nf`), 'a, b; c\\d\ne\nf');
  assert.deepEqual(contentLine('DTSTART;TZID="Europe/Madrid";VALUE=DATE-TIME:20261212T200000'), { name: 'DTSTART', prop: { value: '20261212T200000', params: { TZID: 'Europe/Madrid', VALUE: 'DATE-TIME' } } });
  assert.equal(contentLine('<p>not a line</p>'), undefined);
  assert.deepEqual(parseCalendar('BEGIN:VCALENDAR\nEND:VCALENDAR'), []);
  // An error page served as 200 is no calendar, not an empty one.
  assert.equal(parseCalendar('<!DOCTYPE html><html><body>Not found</body></html>'), undefined);
  assert.throws(() => parseMurciaCalendar('<!DOCTYPE html><html></html>', 'concert', MURCIA_NOW), /not a calendar/);
});

test('Murcia: the next fifty, each in the plugin’s shape, at the venue’s day and time (its feeds are in UTC)', () => {
  const events = feedOf('murcia-upcoming.ics', 'other');
  assert.equal(events.length, 8);
  for (const e of events) {
    assert.equal(e.provider, 'murcia');
    assert.match(e.id, /^\d+$/);
    assert.equal(e.category, 'other');
    assert.equal(e.tz, 'Europe/Madrid');
    assert.equal(e.town?.es, 'Murcia');
    assert.deepEqual([e.latitude, e.longitude], [MURCIA_CENTRE.latitude, MURCIA_CENTRE.longitude]);
  }
  const ballet = events.find((e) => e.id === '162370')!;
  // 19:00 UTC is 20:00 in Murcia in winter (its page says "2026-12-09T20:00:00+01:00").
  assert.equal(ballet.date, '2026-12-09');
  assert.equal(ballet.time, '20:00');
  assert.equal(ballet.startsAt, Date.UTC(2026, 11, 9, 19));
  assert.equal(ballet.endDate, undefined);
  // Quotes around the whole title go; the venue is the place's first part.
  assert.equal(ballet.title.es, 'La Bella Durmiente');
  assert.equal(ballet.venue?.es, 'Teatro Romea');
  const raspa = events.find((e) => e.id === '163958')!;
  assert.equal(raspa.time, '22:00');
  assert.equal(raspa.venue?.es, 'Glorieta de España');
  // A place that only names the town is no venue.
  assert.equal(events.find((e) => e.id === '164145')?.venue, undefined);
});

test('Murcia: an event over several days gets its last one; summer time and the turn of the year in UTC', () => {
  const belenes = feedOf('murcia-upcoming.ics', 'other').find((e) => e.id === '164145')!;
  assert.equal(belenes.title.es, 'Ruta de los Belenes');
  assert.equal(belenes.date, '2026-12-07');
  assert.equal(belenes.time, '12:00');
  assert.equal(belenes.endDate, '2027-01-05');
  assert.deepEqual(icsTime({ value: '20270701T180000Z', params: {} }, 'Europe/Madrid'), { day: '2027-07-01', time: '20:00', at: Date.UTC(2027, 6, 1, 18) });
  // Late on New Year's Eve in UTC is already New Year's Day in Murcia.
  assert.deepEqual(icsTime({ value: '20261231T233000Z', params: {} }, 'Europe/Madrid'), { day: '2027-01-01', time: '00:30', at: Date.UTC(2026, 11, 31, 23, 30) });
  // A time in a zone of its own, a whole day, and nonsense.
  assert.equal(icsTime({ value: '20261212T200000', params: { TZID: 'Europe/Madrid' } }, 'Europe/Madrid')?.at, Date.UTC(2026, 11, 12, 19));
  assert.deepEqual(icsTime({ value: '20261212', params: { VALUE: 'DATE' } }, 'Europe/Madrid'), { day: '2026-12-12', at: Date.UTC(2026, 11, 11, 23) });
  assert.equal(icsTime({ value: '20261312T200000Z', params: {} }, 'Europe/Madrid'), undefined);
  assert.equal(icsTime(undefined, 'Europe/Madrid'), undefined);
});

test('Murcia: what has ended is left out, an exhibition still open stays (the feeds are padded with past events)', () => {
  const expo = feedOf('murcia-exposiciones.ics', 'exhibition');
  assert.deepEqual(expo.map((e) => e.id).sort(), ['163307', '163323', '163329']);
  const principito = expo.find((e) => e.id === '163307')!;
  assert.equal(principito.date, '2026-11-20');
  assert.equal(principito.endDate, '2027-01-10');
  // Yesterday's plays are gone; those to come stay.
  assert.deepEqual(feedOf('murcia-teatro.ics', 'theatre').map((e) => e.id), ['162375', '162383', '162675', '162717']);
  // Tonight's concert (22:00 to 23:00) stays until it ends.
  const music = fixtureText('murcia-musica.ics');
  assert.ok(parseMurciaCalendar(music, 'concert', at(2026, 12, 5, 22, 30)).some((e) => e.id === '163958'));
  assert.ok(!parseMurciaCalendar(music, 'concert', at(2026, 12, 5, 23, 30)).some((e) => e.id === '163958'));
  assert.ok(!parseMurciaCalendar(music, 'concert', MURCIA_NOW).some((e) => e.id === '161298'));
});

test('Murcia: texts unescaped, entities decoded, folded lines joined, a cancellation honoured', () => {
  const music = feedOf('murcia-musica.ics', 'concert');
  assert.equal(music.find((e) => e.id === '163665')?.title.es, 'Sones Navideños. Actuación de Christmas Jazz Band & José Blaya');
  assert.equal(music.find((e) => e.id === '162205')?.venue?.es, 'Auditorio Municipal Miguel Ángel Clares');
  // Not in its feeds so far, but iCalendar allows it: a folded line, \; \n \\, a status, an alarm inside.
  const made = String.raw`BEGIN:VCALENDAR
BEGIN:VEVENT
UID:20261212190000Z-900001@eventos.murcia.es
DTSTART:20261212T190000Z
DTEND:20261212T203000Z
SUMMARY:Jazz\; blues \\ y m
 ás\nen directo
LOCATION:Sala &quot;Mamba&quot;\, Calle Ejemplo\, Murcia
STATUS:CANCELLED
BEGIN:VALARM
SUMMARY:not the event
END:VALARM
END:VEVENT
END:VCALENDAR`.replace(/\n/g, '\r\n');
  const [e, ...rest] = parseMurciaCalendar(made, 'concert', MURCIA_NOW);
  assert.equal(rest.length, 0);
  assert.equal(e!.id, '900001');
  assert.equal(e!.title.es, 'Jazz; blues \\ y más en directo');
  assert.equal(e!.venue?.es, 'Sala "Mamba"');
  assert.equal(e!.cancelled, true);
  assert.equal(unquote("'Algas'. Dirección: Joaquín Lisón"), "'Algas'. Dirección: Joaquín Lisón");
  assert.equal(unquote('‘Navidad flamenca’'), 'Navidad flamenca');
  assert.equal(unquote("'A' y 'B'"), "'A' y 'B'");
  assert.equal(venueOf('Murcia, España'), undefined);
  assert.equal(venueOf('Auditorio y Centro de Artes Escénicas &#39;Sebastián Gálvez Arce&#39;, Calle Antonia Maymon, Beniaján, España'), "Auditorio y Centro de Artes Escénicas 'Sebastián Gálvez Arce'");
});

test('Murcia: the same event in two feeds is one, of the kind a fixed order says, whichever feed came first', () => {
  const upcoming = feedOf('murcia-upcoming.ics', 'other');
  const music = feedOf('murcia-musica.ics', 'concert');
  const merged = mergeFeeds([upcoming, music]);
  assert.equal(merged.length, new Set([...upcoming, ...music].map((e) => e.id)).size);
  assert.equal(merged.find((e) => e.id === '162205')?.category, 'concert');
  assert.equal(merged.find((e) => e.id === '163693')?.category, 'other');
  assert.ok(merged.every((e, i, a) => i === 0 || a[i - 1]!.startsAt! <= e.startsAt!), 'soonest first');
  // A play for children (in Teatro and, say, Infantil) is for children; a talk filed under Exposiciones too is a talk.
  const plays = feedOf('murcia-teatro.ics', 'theatre');
  const forKids = plays.filter((e) => e.id === '162383').map((e) => ({ ...e, category: 'kids' as const }));
  for (const lists of [[plays, forKids], [forKids, plays]]) {
    const m = mergeFeeds(lists);
    assert.equal(m.length, 4);
    assert.equal(m.find((e) => e.id === '162383')?.category, 'kids');
    assert.equal(m.find((e) => e.id === '162375')?.category, 'theatre');
  }
  const expo = feedOf('murcia-exposiciones.ics', 'exhibition');
  const talk = expo.filter((e) => e.id === '163323').map((e) => ({ ...e, category: 'talk' as const }));
  assert.equal(mergeFeeds([expo, talk]).find((e) => e.id === '163323')?.category, 'talk');
  assert.deepEqual([...KIND_ORDER].sort(), [...CATEGORIES].sort());
  // One number on two dates (never seen) stays two events, with keys of their own.
  const again = { ...music.find((e) => e.id === '162205')!, date: '2026-12-20', startsAt: Date.UTC(2026, 11, 20, 19) };
  const twice = mergeFeeds([music, [again]]).filter((e) => e.id.startsWith('162205'));
  assert.equal(twice.length, 2);
  assert.equal(new Set(twice.map((e) => e.id)).size, 2);
});

test('Murcia: a dozen feeds, those of the kinds asked; the next fifty only for everything', () => {
  assert.equal(FEEDS.length, 12);
  for (const f of [...FEEDS, UPCOMING]) assert.match(f.url, /^https:\/\/eventos\.murcia\.es\/ics\/(category\/\d+\/95|location\/espana)\/[a-z0-9-]+\.ics$/);
  assert.deepEqual(feedsFor(['concert']).map((f) => f.id), [39]);
  assert.deepEqual(feedsFor(['theatre', 'kids']).map((f) => f.id).sort((a, b) => a - b), [45, 55, 65]);
  assert.equal(feedsFor([]).length, FEEDS.length + 1);
  assert.equal(feedsFor([]).at(-1), UPCOMING);
  assert.equal(feedsFor(['other']).length, FEEDS.length + 1);
  assert.equal(pageUrl('162370'), 'https://eventos.murcia.es/162370.html');
});

test('Murcia: asked where the circle reaches the city, and from anywhere in the municipality; Molina de Segura counts', () => {
  assert.ok(murcia.covers(MURCIA, 1));
  assert.ok(Math.abs(km(MOLINA, MURCIA_CENTRE) - 9.7) < 0.5);
  assert.ok(murcia.covers(MOLINA, 25));
  assert.ok(murcia.covers(MOLINA, 10));
  // El Palmar is part of Murcia: asked even with a small circle.
  assert.ok(murcia.covers(EL_PALMAR, 2));
  // Cartagena, 40-odd km away: only a circle that reaches Murcia asks it.
  assert.ok(!murcia.covers(CARTAGENA, 25));
  assert.ok(murcia.covers(CARTAGENA, 45));
  assert.ok(!murcia.covers(BILBAO, 200));
  assert.ok(!murcia.covers({ latitude: 40.4168, longitude: -3.7038 }, 50));
});

test('Murcia: an event’s page gives its picture and its price from its JSON-LD, never from the rest of the page', () => {
  const page = fixtureText('murcia-event-162370.html');
  const d = parseEventPage(page);
  assert.equal(d.image, 'https://eventos.murcia.es/_files/_event/_162370/_header_img/_246059.jpe');
  assert.deepEqual(d.price, { min: 25, max: 45, currency: 'EUR' });
  // The page's inline data (the organiser's contact, another picture, another price) is never read.
  assert.ok(!/example\.org|600 000 000|_000000/.test(JSON.stringify(d)));
  assert.deepEqual(parseEventPage(page.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '')), {});
  // A picture from another host, or over http, is not taken; schema.org's other shapes are.
  const ld = (o: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(o)}</script></head></html>`;
  assert.deepEqual(parseEventPage(ld({ '@type': 'Event', image: 'https://cdn.example.org/a.jpg' })), {});
  assert.deepEqual(parseEventPage(ld({ '@type': 'Event', image: 'http://eventos.murcia.es/a.jpg' })), {});
  assert.deepEqual(parseEventPage(ld({ '@graph': [{ '@type': 'WebPage' }, { '@type': 'TheaterEvent', image: { '@type': 'ImageObject', url: 'https://eventos.murcia.es/a.jpg' }, isAccessibleForFree: true }] })), { image: 'https://eventos.murcia.es/a.jpg', price: { free: true } });
  assert.deepEqual(parseEventPage(ld({ '@type': 'Event', offers: { price: '12.50', priceCurrency: 'EUR' } })), { price: { min: 12.5, max: 12.5, currency: 'EUR' } });
  assert.deepEqual(parseEventPage('<script type="application/ld+json">{not json</script>'), {});
});

test('Murcia: a price only when a line of the description says it plainly, from its start', () => {
  assert.deepEqual(priceOfText(' Horarios y precios\n Miércoles 9 de diciembre de 2026 - 20h. \n Precio: 25/35/45 €\n'), { min: 25, max: 45, currency: 'EUR' });
  assert.deepEqual(priceOfText('Entrada libre hasta completar aforo.'), { free: true });
  assert.deepEqual(priceOfText('Horario: De 11:00 a 13:00 horas\n* Actividad gratuita con inscripción previa en esta web'), { free: true });
  assert.deepEqual(priceOfText('La entrada es gratuita.'), { free: true });
  assert.deepEqual(priceOfText('Precio: gratuito'), { free: true });
  // A day of the Christmas programme lists the other activities with their prices: none of them is this one's
  // (La Pandilla de Drilo's page, 5 December 2026).
  const programme = [
    'La programación de Navidad 2026-2027 ofrece más de 350 actividades y vuelve a transformar las calles, plazas y jardines del municipio.',
    'Sábado 5 de diciembre: 12.45 h. Actuación La Pandilla de Drilo. Glorieta de España. Mercadillo de Navidad.',
    '20h. Música. ‘Yo soy Eliseo’ Orfeón Arte y Lírica de Callosa de Segura. Venta de entradas en taquilla. Auditorio Algezares.',
    '22h. Concierto de El Raspa. Acceso libre. Glorieta de España. Escenario Talento Joven.',
  ].join('\n');
  assert.equal(priceOfText(programme), undefined);
  assert.deepEqual(priceOfText('Entradas: 8 €. Menores de 12 años, gratis.'), { min: 8, max: 8, currency: 'EUR' });
  assert.equal(priceOfText('Las entradas cuestan 10 euros en taquilla.'), undefined);
  assert.equal(priceOfText('Hay aparcamiento gratuito junto al auditorio.'), undefined);
  assert.equal(priceOfText('Precio: consultar en taquilla'), undefined);
  assert.equal(priceOfText(undefined), undefined);
});

test('the plugin contacts these hosts and no other', () => {
  assert.deepEqual([...HOSTS].sort(), ['api.euskadi.eus', 'app.ticketmaster.com', 'eventos.murcia.es', 'opendata.euskadi.eus', 's1.ticketm.net']);
});
