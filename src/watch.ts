/**
 * The alerts, made from the source's data alone (Kiosko asks them every few
 * seconds): about the artists and shows the user follows, never about the
 * rest of the agenda.
 *
 * - **A new date** near enough (`artistsKm`): a date the plugin saw for the
 *   first time after it had already searched that name once (adding a name
 *   doesn't announce every date it already had), for three days.
 * - **Tickets on sale tomorrow** (or later today): from a day before the
 *   public sale starts, when the source says when (Ticketmaster).
 * - **Tickets on sale now**: from the moment the sale starts, for three hours.
 *
 * Each with an id of its own, so "Seen" hides that one and the next comes.
 */
import type { Alert, Localized } from '@kiosko/sdk';
import { dayLabel } from './dates.ts';
import { L } from './i18n.ts';
import { PROVIDERS } from './providers/index.ts';
import type { AgendaEvent, EventsData } from './types.ts';
import { dateFormat } from './intl.ts';

const HOUR = 3600_000;
export const ANNOUNCED_FOR_MS = 72 * HOUR;
export const HEADS_UP_MS = 24 * HOUR;
export const ON_SALE_FOR_MS = 3 * HOUR;

const LOCALES: Record<string, string> = { en: 'en', es: 'es', de: 'de', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' };

/** A text in each language, made by `f` from that language's locale. */
const each = (f: (lang: string, locale: string) => string): Localized => Object.fromEntries(Object.entries(LOCALES).map(([lang, locale]) => [lang, f(lang, locale)])) as Localized;

const T = {
  newDate: L('New date: {who}', 'Nueva fecha: {who}', 'Neuer Termin: {who}', '新日期：{who}', '新日期：{who}'),
  soon: L('Tickets on sale {when}', 'Entradas a la venta {when}', 'Tickets ab {when}', '门票将于{when}开售', '門票將於{when}開賣'),
  now: L('Tickets on sale now', 'Entradas ya a la venta', 'Tickets jetzt im Verkauf', '门票已开售', '門票已開賣'),
  today: L('today at {time}', 'hoy a las {time}', 'heute um {time}', '今天 {time} ', '今天 {time} '),
  tomorrow: L('tomorrow at {time}', 'mañana a las {time}', 'morgen um {time}', '明天 {time} ', '明天 {time} '),
};

const hhmm = (at: number, locale: string) => dateFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: locale === 'en' ? 'h12' : 'h23' }).format(new Date(at));
const localDay = (at: number) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** "Bilbao · Sat 12 Jun 21:00 · Bizkaia Arena", in each language. */
function where(e: AgendaEvent): Localized {
  return each((_, locale) => [e.town, e.timed ? `${dayLabel(e.date, locale)} ${hhmm(e.start, locale)}` : dayLabel(e.date, locale), e.venue].filter(Boolean).join(' · '));
}

const sourceOf = (e: AgendaEvent): Localized => {
  const s = e.sources.map((p) => PROVIDERS[p]?.short).filter(Boolean);
  return s.slice(0, 2).join(' · ');
};

/** The alerts of the moment, for the events the user follows. */
export function watchAlerts(data: EventsData | undefined, now: number): Alert[] {
  const out: Alert[] = [];
  for (const e of data?.followed ?? []) {
    if (e.cancelled) continue;
    const who = e.follows ?? e.title;
    const id = e.key.replace(/[^A-Za-z0-9._-]/g, '_');
    if (e.announced && e.seenAt !== undefined && now - e.seenAt < ANNOUNCED_FOR_MS && e.start > now) {
      out.push({ id: `new-${id}`, level: 'info', icon: 'bell', title: each((lang) => (T.newDate as Record<string, string>)[lang]!.replace('{who}', who)), text: where(e), source: sourceOf(e), expiresAt: e.seenAt + ANNOUNCED_FOR_MS });
    }
    const at = e.onSaleAt;
    if (at === undefined || e.start < now) continue;
    if (now >= at - HEADS_UP_MS && now < at) {
      const when = each((lang, locale) => (localDay(at) === localDay(now) ? (T.today as Record<string, string>)[lang]! : localDay(at) === localDay(now + 24 * HOUR) ? (T.tomorrow as Record<string, string>)[lang]! : `${dayLabel(localDay(at), locale)} {time}`).replace('{time}', hhmm(at, locale)).trim());
      out.push({ id: `soon-${id}`, level: 'info', icon: 'bell', title: each((lang) => (T.soon as Record<string, string>)[lang]!.replace('{when}', (when as Record<string, string>)[lang]!)), text: each((lang) => `${who} · ${(where(e) as Record<string, string>)[lang]}`), source: sourceOf(e), expiresAt: at });
    } else if (now >= at && now < at + ON_SALE_FOR_MS) {
      out.push({ id: `sale-${id}`, level: 'warn', icon: 'bell-ring', title: T.now, text: each((lang) => `${who} · ${(where(e) as Record<string, string>)[lang]}`), source: sourceOf(e), expiresAt: at + ON_SALE_FOR_MS, sound: 'chime' });
    }
  }
  return out;
}
