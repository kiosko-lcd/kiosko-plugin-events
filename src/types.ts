/**
 * The plugin's own shape of an event, the same whichever source it comes
 * from: providers turn their answers into `RawEvent`s (with every language
 * the source gives), and the source turns those into the `AgendaEvent`s the
 * widgets paint, in the language chosen and with the distance from the
 * user's place.
 */

/** What kind of plan it is, mapped from each source's own categories (see categories.ts). */
export const CATEGORIES = ['concert', 'theatre', 'dance', 'exhibition', 'kids', 'festival', 'film', 'talk', 'fair', 'sport', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];

export const PROVIDER_IDS = ['kulturklik', 'euskadi', 'murcia', 'ticketmaster'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/** A text as a source gives it, in the languages it has: Euskadi's in Spanish and Basque, Murcia's in Spanish, Ticketmaster's in the venue's. */
export type Texts = Partial<Record<'es' | 'eu' | 'en', string>>;

export interface Price {
  /** Free (with or without signing up). */
  free?: boolean;
  min?: number;
  max?: number;
  /** ISO 4217; EUR when the source writes "€". */
  currency?: string;
}

/** An event as a provider gives it. */
export interface RawEvent {
  /** The provider's own id. */
  id: string;
  provider: ProviderId;
  title: Texts;
  category: Category;
  /** First day, YYYY-MM-DD, local to the venue. */
  date: string;
  /** Start time, HH:MM local, when the source gives one. */
  time?: string;
  /** Last day, when it runs on more than one. */
  endDate?: string;
  /** Exact start (epoch ms) when the source gives it (Ticketmaster); otherwise worked out from date, time and `tz`. */
  startsAt?: number;
  /** The venue's time zone (IANA). */
  tz?: string;
  venue?: Texts;
  town?: Texts;
  latitude?: number;
  longitude?: number;
  price?: Price;
  /** A picture of it (only from the hosts the plugin declares). */
  image?: string;
  cancelled?: boolean;
  postponed?: boolean;
  /** When the public sale starts (epoch ms), if the source says. */
  onSaleAt?: number;
  /** The first presale's start (epoch ms), if earlier than the public sale. */
  presaleAt?: number;
  /** Who performs, when the source lists them apart (Ticketmaster's attractions). */
  performers?: string[];
}

/** An event as the widgets get it. Plain data: it crosses to the screens' threads by copy. */
export interface AgendaEvent {
  /** Stable while it is the same event: `provider:id` of the source it was first taken from. */
  key: string;
  title: string;
  category: Category;
  date: string;
  time?: string;
  /** Start, epoch ms (local midnight of `date` when there is no time). */
  start: number;
  /** False when only the day is known. */
  timed: boolean;
  endDate?: string;
  venue?: string;
  town?: string;
  /** Distance from the place, rounded, when the source places it. */
  km?: number;
  price?: Price;
  image?: string;
  /** Every source that lists it (after duplicates were merged). */
  sources: ProviderId[];
  cancelled?: boolean;
  postponed?: boolean;
  onSaleAt?: number;
  presaleAt?: number;
  /** The artist or show of the user's list it is a date of. */
  follows?: string;
  /** For dates of the user's list: when the plugin first saw it, and whether that was after it started watching that name (an announcement). */
  seenAt?: number;
  announced?: boolean;
}

export interface Problem {
  provider: ProviderId;
  message: string;
}

/** What the `events/agenda` source gives the widgets. */
export interface EventsData {
  /** The place it looks around; missing when Settings has none and the source none of its own. */
  place?: { latitude: number; longitude: number; name?: string };
  radiusKm: number;
  /** Within the radius and the days ahead, duplicates merged, soonest first. */
  events: AgendaEvent[];
  /** The next dates of the user's list, as far as `artistsKm`, soonest first. */
  followed: AgendaEvent[];
  /** The user's list, as typed. */
  artists: string[];
  /** The sources asked here (and those the followed dates come from), for the credit line their licences ask for. */
  credits: ProviderId[];
  /** Sources that failed on their last try (their last good events are kept meanwhile). */
  problems: Problem[];
  /** A source that needs something from the user to work (Ticketmaster without a key, a place outside every source). */
  notes: ('no-place' | 'no-source-here' | 'needs-key')[];
  fetchedAt: number;
}
