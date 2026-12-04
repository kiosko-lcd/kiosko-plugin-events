/**
 * The plugin's kinds of event, their names, and how each source's own
 * categories map onto them.
 */
import type { Localized } from '@kiosko/sdk';
import { L } from './i18n.ts';
import { norm } from './text.ts';
import { CATEGORIES, type Category } from './types.ts';

export { CATEGORIES, type Category };

export const CATEGORY_NAMES: Record<Category, Localized> = {
  concert: L('Concerts', 'Conciertos', 'Konzerte', '音乐会', '音樂會'),
  theatre: L('Theatre and comedy', 'Teatro y humor', 'Theater und Comedy', '戏剧与喜剧', '戲劇與喜劇'),
  dance: L('Dance', 'Danza', 'Tanz', '舞蹈', '舞蹈'),
  exhibition: L('Exhibitions', 'Exposiciones', 'Ausstellungen', '展览', '展覽'),
  kids: L('For children', 'Infantil', 'Für Kinder', '儿童活动', '兒童活動'),
  festival: L('Festivals and fiestas', 'Festivales y fiestas', 'Festivals und Feste', '节庆活动', '節慶活動'),
  film: L('Film', 'Cine', 'Film', '电影', '電影'),
  talk: L('Talks and books', 'Charlas y libros', 'Vorträge und Lesungen', '讲座与图书', '講座與圖書'),
  fair: L('Fairs and markets', 'Ferias y mercados', 'Messen und Märkte', '集市与展会', '市集與展會'),
  sport: L('Sport', 'Deporte', 'Sport', '体育', '體育'),
  other: L('Other', 'Otros', 'Sonstiges', '其他', '其他'),
};

/** One word for a row, where the icon alone may not say it. */
export const CATEGORY_WORDS: Record<Category, Localized> = {
  concert: L('concert', 'concierto', 'Konzert', '音乐会', '音樂會'),
  theatre: L('theatre', 'teatro', 'Theater', '戏剧', '戲劇'),
  dance: L('dance', 'danza', 'Tanz', '舞蹈', '舞蹈'),
  exhibition: L('exhibition', 'exposición', 'Ausstellung', '展览', '展覽'),
  kids: L('children', 'infantil', 'Kinder', '儿童', '兒童'),
  festival: L('festival', 'fiesta', 'Fest', '节庆', '節慶'),
  film: L('film', 'cine', 'Film', '电影', '電影'),
  talk: L('talk', 'charla', 'Vortrag', '讲座', '講座'),
  fair: L('fair', 'feria', 'Markt', '集市', '市集'),
  sport: L('sport', 'deporte', 'Sport', '体育', '體育'),
  other: L('event', 'evento', 'Termin', '活动', '活動'),
};

/** What the source looks for unless the user says otherwise: the "concerts, theatre and plans" of an evening out. */
export const DEFAULT_CATEGORIES: Category[] = ['concert', 'theatre', 'dance', 'festival', 'kids', 'fair'];

/**
 * Kulturklik's event types (`/eventType`): 1 Concierto, 2 Teatro,
 * 3 Exposición, 4 Danza, 5 Presentación, 6 Conferencia, 7 Bertsolarismo,
 * 8 Feria, 9 Cine y audiovisuales, 10 Eventos/jornadas, 11 Formación,
 * 12 Concurso, 13 Festival, 14 Actividad infantil, 15 Otro, 16 Fiestas.
 */
export const KULTURKLIK_TYPES: Record<Category, number[]> = {
  concert: [1],
  theatre: [2],
  dance: [4],
  exhibition: [3],
  kids: [14],
  festival: [13, 16],
  film: [9],
  talk: [5, 6],
  fair: [8],
  sport: [],
  other: [7, 10, 11, 12, 15],
};

export function kulturklikCategory(type: number): Category {
  for (const c of CATEGORIES) if (KULTURKLIK_TYPES[c].includes(type)) return c;
  return 'other';
}

/** Ticketmaster's classification (segment, genre, sub-genre) as one of ours. */
export function ticketmasterCategory(c: { segment?: string; genre?: string; subGenre?: string; name?: string }): Category {
  const seg = norm(c.segment);
  const genre = norm(`${c.genre ?? ''} ${c.subGenre ?? ''}`);
  const name = norm(c.name);
  if (/\bfestival\b/.test(name) && seg !== 'sports') return 'festival';
  if (seg === 'music') return 'concert';
  if (seg === 'arts theatre') {
    if (/\bdance|ballet|flamenco\b/.test(genre)) return 'dance';
    if (/children|family|kids/.test(genre)) return 'kids';
    if (/fine art|exhibit/.test(genre)) return 'exhibition';
    return 'theatre';
  }
  if (seg === 'sports') return 'sport';
  if (seg === 'film') return 'film';
  if (/family|children/.test(genre)) return 'kids';
  if (/fair|festival/.test(genre)) return 'festival';
  return 'other';
}

/** The tourism agenda's events are fiestas, traditions and big gatherings; a few are sport. */
export function tourismCategory(title: string): Category {
  const t = norm(title);
  if (/\b(carrera|carreras|regata|regatas|maraton|marathon|ciclista|itzulia|cup|torneo|campeonato|trail|herri kirol\w*|traineru\w*|golf|surf|futbol|baloncesto|pelota)\b/.test(t)) return 'sport';
  if (/\b(feria|ferias|mercado|mercados|azoka|merkatua|antzinako)\b/.test(t)) return 'fair';
  if (/\b(visita|visitas|bisita|ruta|rutas)\b/.test(t)) return 'other';
  return 'festival';
}
