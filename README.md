# kiosko-plugin-events

What's on around you, on the panel: concerts, theatre, dance and plans for the coming days and this weekend, filtered by kind, venue, price and words; and the next dates of the artists you follow, with a countdown and an alert when one announces a date near you or its tickets go on sale. From the Basque Country's open agendas ([Kulturklik](https://www.kulturklik.euskadi.eus) and Euskadi's tourism agenda, through [Open Data Euskadi](https://opendata.euskadi.eus)) and the [Ayuntamiento de Murcia's agenda](https://eventos.murcia.es), with no key, and, anywhere, from [Ticketmaster](https://developer.ticketmaster.com) with a free key of your own.

A plugin for [Kiosko](https://github.com/kiosko-lcd/kiosko), the widget mosaic for small USB LCD panels.

![The Agenda template](docs/agenda.png)

## Install

In Kiosko, **Plugins → Install from npm** → `kiosko-plugin-events`, then restart Kiosko. Or from a terminal:

```sh
npm install --prefix ~/.config/kiosko/plugins kiosko-plugin-events
```

(macOS: `~/Library/Application Support/Kiosko/plugins`, Windows: `%APPDATA%\Kiosko\plugins`.)

Then **New page → Agenda** puts the three widgets together.

## Requirements

Your place in **Settings**. Around it, in **Settings → Data sources → Events**: how far (25 km by default), how many days ahead (14), what kinds of events, and the artists and shows you follow.

- **Basque Country and Navarre** (and the French Basque Country): nothing to sign up for. Kulturklik has the concerts, theatre, dance, exhibitions, films and children's shows of the whole region, in Spanish and Basque; the tourism agenda adds the fiestas, fairs and big festivals.
- **Murcia** (the municipality, its pedanías, and around it: Molina de Segura is 10 km from the centre): nothing to sign up for either. The city council's agenda has the concerts, plays, exhibitions, children's shows, talks and fiestas of the municipality, in Spanish. Its events come without a place of their own, so they are all placed at the city centre: the distance shown is to it, and "how far" counts from it.
- **Anywhere else**, or for more concerts and **ticket sale dates** here too: a free key from [developer.ticketmaster.com](https://developer.ticketmaster.com) (sign up, create an app, copy its *Consumer Key*) in the source's **Ticketmaster key** field. Without it, outside the Basque Country and Murcia the widgets say so.

## What it does on your machine

- **Internet**: `api.euskadi.eus` (Kulturklik), `opendata.euskadi.eus` (the tourism agenda and Kulturklik's pictures), `eventos.murcia.es` (Murcia's agenda: its calendar feeds, a few events' pages for their pictures, and the pictures), `app.ticketmaster.com` (only with your key) and `s1.ticketm.net` (Ticketmaster's pictures). Each is only asked where it has events. Nothing else; never your place's name, only its coordinates to Ticketmaster (rounded to about 150 m) and the province to Kulturklik; Murcia's agenda is asked the same whoever asks.
- **Files**: what it got, in its cache folder (RAM), so a restart asks nothing that isn't due; and which dates of your artists it has already seen (`seen.json` in its data folder), so it tells you only about new ones.
- **Your Ticketmaster key** is a secret field: masked in the editor, never logged, never in an error.

## Widgets

### What's on — `events/upcoming`

Soonest first, under each day's heading: the kind of event (an icon), the time, the title, the price and, on a wide tile, the venue; two lines on a tall tile, with the town and how far it is. **Coming up**, **today**, **tomorrow** or **this weekend** (Friday to Sunday; from Monday to Thursday, the coming one). Two of them in one tile take turns: today and tomorrow, each with letters as big as its own day allows. A play or a concert on a few days in a row shows at its next performance. Your artists' dates are marked in the accent colour; a cancelled one is struck through. On a long bar it spreads over columns, so the rows stay readable across the room.

Filters, each tile its own: only some **kinds** (concerts, theatre, dance, exhibitions, children, festivals, films, talks, fairs, sport), **only free**, **at most this price**, **venues or towns** (`Kafe Antzokia, Getxo` or `!Bilborock`, with the venues it has seen offered as you type) and **words in the title** (`jazz, flamenco` or `!taller`).

![What's on](docs/upcoming.png) ![This weekend](docs/upcoming-weekend.png)

![On a long bar](docs/upcoming-bar.png)

### Your artists — `events/artists`

The next dates of the artists and shows you follow, with how long until each ("1 h 18", "12 days"; "today" for one with no time), where, and **when their tickets go on sale** (Ticketmaster says; the agendas don't). As far as you'd travel for them (400 km by default, an option of the source). As a sale opens it takes its tile over for an hour. A season or an exhibition of theirs that opened before today stays out, unless the source's **Also what is already on** is on: their dates are what you want to know.

![Your artists](docs/artists.png)

### Spotlight — `events/spotlight`

One event at a time with its picture filling the tile: what, when and where, moving on every 15 seconds; on a touch screen, **a tap brings the next one**. Your artists first, then the soonest with a picture; one without a picture gets a poster of its kind. The same filters as *What's on*.

![Spotlight](docs/spotlight.png)

## Alerts

From the source, about the artists and shows you follow only, never the rest of the agenda:

- **New date**: one of your artists announces a date within your distance (info, for three days). Adding a name doesn't announce every date it already had: only dates that appear after the first search.
- **Tickets on sale tomorrow at 10:00**: from a day before the sale opens (info), when the source says when (Ticketmaster).
- **Tickets on sale now**: at the moment it opens, with a chime (warn, for three hours).

They come while a widget of the plugin is on an enabled screen. To have them **with no widget shown**, turn on **Watch for alerts without a widget** for the Events source in **Settings → Data sources**: it is off until you do, and then asks as little as when shown.

## Data source

`events/agenda`, read every half hour, but each question is only asked again when it is due: **Kulturklik every 12 hours** (the provinces your circle reaches, up to six pages of 100 events each), **the tourism agenda once a day** (and only downloaded if it changed: `If-Modified-Since`), **Murcia's agenda every 6 hours** (see below), **Ticketmaster every 6 hours**; **each artist** you follow every 12 hours at each source that searches by name, a dozen names at most per read. After a failure, half an hour, or what the service says (`Retry-After`), showing the last good events meanwhile. A change of place, distance, days or kinds is asked at once.

| Option | |
|---|---|
| Artists and shows you follow | Up to 30, as they are billed ("Rosalía", "Bilbao BBK Live"). |
| What to look for | Kinds of events; empty for everything. |
| How far, days ahead | 25 km, 14 days. |
| Also what is already on | Exhibitions and seasons that opened before today. |
| Your artists: how far you would travel | 400 km; 0 for anywhere. |
| Ticketmaster key | Optional, secret. |
| Event texts in | Spanish or Basque, by Kiosko's language by default (advanced). |
| Sources | Kulturklik, the tourism agenda, Murcia's agenda, Ticketmaster (advanced). |

The same event in two sources (a concert on Kulturklik and Ticketmaster) is shown once, with the facts of both: the same day, a start within an hour and a half, titles that share most of their words, and the same venue or town.

### Murcia's agenda

[eventos.murcia.es](https://eventos.murcia.es) publishes iCalendar feeds "para que puedas utilizarlos desde aplicaciones externas" (its [`/kml.html`](https://eventos.murcia.es/kml.html) page), one per category, and its `robots.txt` allows them. The plugin asks a dozen of them, those of the kinds you look for (Música; Teatro and Humor; Danza; Exposiciones; Infantil; Festivales and Festejos; Cine; Conferencia; Mercadillo; Deportes), **one after another**, and, when you look for everything, the next fifty events of every kind as well (visits, workshops…, as *Other*). Each feed lists its category's coming events padded up to fifty with recent past ones: only what hasn't ended is kept, an exhibition still open included. An event in two feeds is shown once, of the most telling kind (for children before theatre, a concert before the fiesta it is part of, *Exhibitions* last). Its times come in UTC and are shown at Murcia's.

The feeds have no pictures: the plugin reads them from the events' own pages, from the description they carry for search engines (schema.org's `Event`, in JSON-LD) and **nothing else of the page** (whose scripts also carry the organiser's contact). Up to five pages a read, the soonest events first, each asked once (remembered across restarts with the rest of the agenda): **15 requests a read at most**, every 6 hours, so the spotlight gets its pictures over the first reads. A price is taken only when a line of that description says it plainly ("Precio: 25/35/45 €", "Entrada libre hasta completar aforo"); the Christmas programme's descriptions list the other activities of the day with their own prices, so a price in the middle of a line is left alone, and many events show none.

A feed that fails doesn't take the others: the plugin shows what that feed gave last time (while it runs) and logs it; only when every feed fails does the widget say the agenda can't be reached. Not used: Molina de Segura's agenda (its legal notice doesn't allow reuse without permission) and Cartagena's.

## Tested against

- **The real Kulturklik API and tourism agenda** on 4 December 2026: Bizkaia's upcoming events, a search by name and the whole tourism agenda. Their answers are recorded in `src/fixtures` (`scripts/capture.ts`, six requests) and the tests read them.
- **Ticketmaster: not against the real API.** Without a key, its tests read the examples of its documentation (`src/fixtures/ticketmaster-docs-*.json`) and the fields it documents (sale dates, presales, cancellations). The first time it runs with a real key, check that **Your artists** shows the sale dates.
- **Murcia's real agenda** on 5 December 2026: one read as the plugin does it, everything asked (twelve feeds, the next fifty and two events' pages: 15 requests, one after another, with the plugin's User-Agent). 123 events not over yet, through May 2027; 63 in the next 14 days: concerts, plays, children's shows, dance, exhibitions, talks, sport, and the next fifty's visits and workshops. The two pages gave their pictures (JPEG, 460 × 200, decoded by the canvas) and one a price ("Actividad gratuita"); another's "Acceso libre" was the description's list of the day's other activities, which is why prices are only read from the start of a line. Recorded feeds and a page, trimmed, are in `src/fixtures` (`murcia-*`), saved by hand; the page's own inline data, which carries the organiser's contact, is replaced there by made-up values. **Not tried in a Kiosko sandbox**: What's on and the spotlight were painted from that read in the tests' renderer, not on a panel.
- **A Kiosko 0.2.28 sandbox** with Bilbao as the place: the three widgets painted from Kulturklik's and the tourism agenda's live answers, two artists followed (their searches answered 23 and 8 dates), the spotlight's pictures downloaded, and a *New date* alert raised for a date the plugin hadn't seen.

## Credits and licences

- **Kulturklik** and **Euskadi's tourism agenda** are open data of the Basque Government, published on [Open Data Euskadi](https://opendata.euskadi.eus) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The widgets credit them ("Kulturklik · Turismo Euskadi · Open Data Euskadi") under the rows when there is room.
- **Murcia's agenda** belongs to the Ayuntamiento de Murcia, which publishes its calendar feeds for use from other applications ([eventos.murcia.es/kml.html](https://eventos.murcia.es/kml.html)). **Its licence could not be checked**: the site's legal page needs JavaScript to show anything, and no open-data licence is stated next to the feeds. The plugin credits it as "Ayuntamiento de Murcia (eventos.murcia.es)" ("Ayto. de Murcia" on a narrow tile), asks it a few times a day and keeps nothing longer than the agenda needs (its cache, in RAM). If the Ayuntamiento asks for something else, it will be done.
- **Ticketmaster**: event content is its organisers' and Ticketmaster's, used through the [Discovery API](https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2/) under its [terms of use](https://developer.ticketmaster.com/support/terms-of-use/), with your own key; credited as "Ticketmaster" on what comes from it, and kept only as long as it is shown (hours).

## Development

```sh
npm test                                          # the tests, on the recorded answers
npm run check                                     # types
node --conditions=source scripts/screenshots.ts   # docs/*.png from the sample data
node --conditions=source scripts/capture.ts       # record the Basque answers again (six requests; don't loop it)
```

## License

MIT. The recorded answers in `src/fixtures` are their publishers' data (see NOTICE).
