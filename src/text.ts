/**
 * Text as the sources write it, made comparable and readable: names without
 * accents or case for matching (an artist, a venue, the same concert in two
 * agendas), prices and times out of free text ("10 / 12 €", "Gratis
 * (inscripción)", "18:00 - 18:30"), and a cancellation written into a title
 * ("(cancelado) CAMIN").
 */
import type { Price } from './types.ts';

/** Lower case, no accents, letters and digits only, single spaces. */
export function norm(s: string | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Words that say nothing about which event it is: articles and joiners in
 * the agendas' languages, and the kind of event (an agenda's title often
 * starts with it, another's doesn't).
 */
const NOISE = new Set(
  [
    // es
    'el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'y', 'e', 'en', 'con', 'por', 'para', 'al', 'a',
    // eu
    'eta', 'da', 'bat', 'du',
    // en, fr, de
    'the', 'and', 'of', 'in', 'at', 'with', 'le', 'les', 'et', 'des', 'der', 'die', 'das', 'und',
    // kinds of events
    'concierto', 'conciertos', 'kontzertua', 'kontzertuak', 'concert', 'teatro', 'antzerkia', 'theatre', 'theater',
    'danza', 'dantza', 'dance', 'espectaculo', 'ikuskizuna', 'musical', 'musikala', 'tour', 'gira', 'live', 'directo', 'zuzenean',
    'presenta', 'presents', 'entradas', 'sarrerak', 'tickets', 'dir', 'zuz',
  ].map(norm),
);

/** The words of a name that tell it apart, for comparing two agendas' titles or venues. */
export function words(s: string | undefined): string[] {
  return [...new Set(norm(s).split(' ').filter((w) => w.length > 1 && !NOISE.has(w)))];
}

/** How much two sets of words share, over the smaller one (1: one is inside the other). */
export function overlap(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const B = new Set(b);
  return a.filter((w) => B.has(w)).length / Math.min(a.length, b.length);
}

/** Whether `name` appears in `text` as whole words ("rosalia" in "rosalia motomami tour", not "ros" in "rosalia"). */
export function mentions(text: string | undefined, name: string): boolean {
  const n = norm(name);
  return !!n && ` ${norm(text)} `.includes(` ${n} `);
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', hellip: '…', ndash: '–', mdash: '—', euro: '€', iexcl: '¡', iquest: '¿', ordf: 'ª', ordm: 'º', deg: '°', middot: '·' };
const ACCENTED: Record<string, string> = { acute: '́', grave: '̀', uml: '̈', tilde: '̃', circ: '̂', cedil: '̧' };

/** HTML entities as text: `&ntilde;` → ñ, `&#8220;` → “. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    if (e in ENTITIES) return ENTITIES[e]!;
    const acc = /^([a-z])(acute|grave|uml|tilde|circ|cedil)$/i.exec(e);
    if (acc) return (acc[1]! + ACCENTED[acc[2]!.toLowerCase()]!).normalize('NFC');
    if (/^szlig$/i.test(e)) return 'ß';
    return m;
  });
}

/** One line of plain text: tags out, entities decoded, spaces collapsed. */
export function plain(s: string | undefined): string {
  return decodeEntities((s ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** "(cancelado) CAMIN …" → cancelled, "CAMIN …". Postponed ones too. */
export function cancellation(title: string): { title: string; cancelled?: true; postponed?: true } {
  const m = /^\s*[([]?\s*(cancelad[oa]|suspendid[oa]|anulad[oa]|aplazad[oa]|bertan behera|atzeratua|cancelled|canceled|postponed)\s*[)\]]?\s*[:.-]?\s*/i.exec(title);
  if (!m) return { title };
  const word = norm(m[1]);
  const postponed = /aplazad|atzeratua|postponed/.test(word);
  return { title: title.slice(m[0].length).trim() || title, ...(postponed ? { postponed: true as const } : { cancelled: true as const }) };
}

const FREE = /\b(gratis|gratuit[oa]|doan|dohain|dohainik|free|entrada libre|sarrera librea|acceso libre|libre)\b/i;

/**
 * A price out of an agenda's free text: "Gratis", "10 €", "10 / 12 €",
 * "9,40€-6,90€", "15€ / 34€", "Abono 145 € (10 conciertos)" (a season
 * ticket is not the price of one). Undefined when it says nothing usable
 * ("Consultar", "La voluntad").
 */
export function parsePrice(text: string | undefined): Price | undefined {
  const s = plain(text);
  if (!s) return undefined;
  if (FREE.test(norm(s)) && !/\d\s*(€|eur)/i.test(s)) return { free: true };
  if (/\babono\b|\bbono\b|\bkarneta?\b/i.test(s) && !/\d\s*€\s*[/-]/.test(s)) return undefined;
  if (!/€|eur/i.test(s)) return undefined;
  const nums = [...s.matchAll(/(\d+(?:[.,]\d{1,2})?)/g)]
    .map((m) => Number(m[1]!.replace(',', '.')))
    .filter((n) => Number.isFinite(n) && n > 0 && n < 10_000);
  if (!nums.length) return FREE.test(norm(s)) ? { free: true } : undefined;
  return { min: Math.min(...nums), max: Math.max(...nums), currency: 'EUR' };
}

/** "20:00", "18:00 - 18:30", "11:00 + 12:10", "20.30h" → the first start time; nothing for "De lunes a viernes: …". */
export function parseTime(text: string | undefined): string | undefined {
  const m = /^\s*(\d{1,2})[:.](\d{2})(?!\d)/.exec(plain(text));
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return undefined;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}
