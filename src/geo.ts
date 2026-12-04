/** Distances, areas and Ticketmaster's geohash. */

export interface Point {
  latitude: number;
  longitude: number;
}

/** A rectangle of latitudes and longitudes: [south, west, north, east]. */
export type Bounds = readonly [number, number, number, number];

const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in km. */
export function km(a: Point, b: Point): number {
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Whether a circle of `radiusKm` around `p` reaches into `b`. */
export function reaches(p: Point, radiusKm: number, b: Bounds): boolean {
  const [s, w, n, e] = b;
  const nearest = { latitude: Math.min(n, Math.max(s, p.latitude)), longitude: Math.min(e, Math.max(w, p.longitude)) };
  return km(p, nearest) <= radiusKm;
}

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

/** The geohash of a point (Ticketmaster's `geoPoint`): 7 characters is about 150 m. */
export function geohash(p: Point, precision = 7): string {
  let lat: [number, number] = [-90, 90];
  let lon: [number, number] = [-180, 180];
  let out = '';
  let bit = 0;
  let ch = 0;
  let even = true;
  while (out.length < precision) {
    const range = even ? lon : lat;
    const v = even ? p.longitude : p.latitude;
    const mid = (range[0] + range[1]) / 2;
    if (v >= mid) {
      ch = (ch << 1) | 1;
      range[0] = mid;
    } else {
      ch <<= 1;
      range[1] = mid;
    }
    even = !even;
    if (++bit === 5) {
      out += BASE32[ch];
      bit = 0;
      ch = 0;
    }
  }
  return out;
}

/** A coordinate out of a source's text ("43.256963"), or undefined. */
export function coord(v: unknown, limit: number): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(',', '.')) : Number.NaN;
  return Number.isFinite(n) && Math.abs(n) <= limit && n !== 0 ? n : undefined;
}
