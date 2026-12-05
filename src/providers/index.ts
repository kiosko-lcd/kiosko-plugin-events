/** The providers of events the source can ask (see provider.ts for what each does). */
import type { ProviderId } from '../types.ts';
import { euskadi } from './euskadi.ts';
import { kulturklik } from './kulturklik.ts';
import { murcia } from './murcia.ts';
import type { Provider } from './provider.ts';
import { ticketmaster } from './ticketmaster.ts';

export const PROVIDERS: Record<ProviderId, Provider> = { kulturklik, euskadi, murcia, ticketmaster };
/** Every host any provider contacts: the plugin's network permissions. */
export const HOSTS = [...new Set(Object.values(PROVIDERS).flatMap((p) => p.hosts))];
/** The hosts pictures may come from. */
export const IMAGE_HOSTS = [...new Set(Object.values(PROVIDERS).flatMap((p) => p.imageHosts))];
/** When two sources list the same event, whose words win: the agendas' own (in Spanish and Basque) first. */
export const PRIORITY: ProviderId[] = ['kulturklik', 'murcia', 'ticketmaster', 'euskadi'];
