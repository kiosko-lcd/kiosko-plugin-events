/**
 * What a provider of events does for the source: the agenda around a place
 * for the next days, and the dates of one artist or show the user follows.
 * One module per provider (Kulturklik, Euskadi's tourism agenda, the
 * Ayuntamiento de Murcia's agenda, Ticketmaster today; another city's open
 * agenda, Madrid's or Barcelona's, could follow), all answering in the
 * plugin's own shape (types.ts). A provider
 * says where it has events, so it is only asked when the user's circle
 * reaches there.
 */
import type { HttpClient } from '@kiosko/sdk';
import type { Point } from '../geo.ts';
import type { Category, ProviderId, RawEvent } from '../types.ts';

export interface AgendaAsk {
  place: Point;
  radiusKm: number;
  /** First and last day to cover, YYYY-MM-DD. */
  from: string;
  to: string;
  /** What to look for; empty: everything. */
  categories: Category[];
  now: number;
  /** The provider's key, when it needs one. */
  key?: string;
  /** What it answered last time (kept by the source across restarts), for what it looks up event by event (Murcia's pictures). */
  previous?: RawEvent[];
  signal?: AbortSignal;
  log?: (msg: string) => void;
}

export interface ArtistAsk {
  /** As the user wrote it. */
  name: string;
  /** Around here, as far as `radiusKm` (0: anywhere the provider has). */
  place?: Point;
  radiusKm: number;
  from: string;
  now: number;
  key?: string;
  signal?: AbortSignal;
  log?: (msg: string) => void;
}

export interface Provider {
  id: ProviderId;
  /** Its name as its licence asks it to be credited, for the credit line and the alerts. */
  credit: string;
  /** A few letters for the corner of an alert. */
  short: string;
  /** Hosts it contacts, for the plugin's permissions (pictures included). */
  hosts: string[];
  /** Hosts its pictures come from: the only ones the spotlight downloads from. */
  imageHosts: string[];
  /** Needs a key of the user's (`AgendaAsk.key`). */
  needsKey?: boolean;
  /** Whether it has events within `radiusKm` of `place`. */
  covers(place: Point, radiusKm: number): boolean;
  /** How long its agenda is good for before asking again. */
  agendaMs: number;
  agenda(http: HttpClient, ask: AgendaAsk): Promise<RawEvent[]>;
  /** The dates of one artist or show, if it can search by name. */
  artist?(http: HttpClient, ask: ArtistAsk): Promise<RawEvent[]>;
}
