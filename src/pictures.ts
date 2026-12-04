/**
 * The events' pictures for the spotlight: downloaded once (only from the
 * hosts the plugin declares, over https), kept in the cache folder by the
 * hash of their address, and decoded at the size of the tile that shows them.
 * A picture that fails isn't asked for again for half a day.
 *
 * Decoded in `fetch` with the runtime's own canvas (`loadImageScaled`):
 * Kiosko hands the images to the screens' threads with the widget's data.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CanvasApi, Image } from '@kiosko/sdk';
import { IMAGE_HOSTS } from './providers/index.ts';
import { USER_AGENT } from './version.ts';

/** A poster is far below this; it bounds a link gone wrong. */
export const MAX_PICTURE_BYTES = 6 * 1024 * 1024;
/** Kept on disk this long after it was downloaded. */
export const KEEP_MS = 14 * 24 * 3600_000;
/** And at most this many. */
export const KEEP_FILES = 60;
/** A failed one is tried again after this. */
export const FAILED_MS = 12 * 3600_000;
const TIMEOUT_MS = 20_000;

const failed = new Map<string, number>();

/** Forgets the failures (tests). */
export function forgetPictures(): void {
  failed.clear();
}

/** Whether the plugin may download it: https, from a host it declares. */
export function allowed(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && IMAGE_HOSTS.includes(u.host);
  } catch {
    return false;
  }
}

export const fileOf = (dir: string, url: string) => join(dir, `${createHash('sha1').update(url).digest('hex').slice(0, 24)}.img`);

/** The oldest go, past `KEEP_MS` or `KEEP_FILES`. */
export function prune(dir: string, now: number): void {
  let files: { path: string; at: number }[];
  try {
    files = readdirSync(dir)
      .filter((f) => f.endsWith('.img'))
      .map((f) => ({ path: join(dir, f), at: statSync(join(dir, f)).mtimeMs }));
  } catch {
    return;
  }
  files.sort((a, b) => b.at - a.at);
  files.forEach((f, i) => {
    if (i >= KEEP_FILES || now - f.at > KEEP_MS) {
      try {
        unlinkSync(f.path);
      } catch {
        /* gone already */
      }
    }
  });
}

/** The picture's bytes, from the cache folder or downloaded into it. */
export async function download(dir: string, url: string, o: { signal?: AbortSignal; fetch?: typeof fetch } = {}): Promise<Buffer> {
  const path = fileOf(dir, url);
  try {
    if (statSync(path).size > 0) return readFileSync(path);
  } catch {
    /* not here yet */
  }
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const res = await (o.fetch ?? fetch)(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'image/*' }, signal: o.signal ? AbortSignal.any([o.signal, timeout]) : timeout, redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (res.url && res.url !== url && !allowed(res.url)) throw new Error('redirected to another host');
  const length = Number(res.headers.get('content-length') ?? 0);
  if (length > MAX_PICTURE_BYTES) throw new Error(`${length} bytes, too big`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw new Error('empty');
  if (buf.length > MAX_PICTURE_BYTES) throw new Error(`${buf.length} bytes, too big`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${path}.tmp`, buf);
  renameSync(`${path}.tmp`, path);
  return buf;
}

type Scaler = (src: string | Buffer | Uint8Array, size: { width: number; height: number; fit?: 'cover' | 'contain' }) => Promise<Image>;

/** The picture at `width` × `height` (cropped to fill it), or null when it can't be had. */
export async function pictureOf(
  url: string,
  size: { width: number; height: number },
  o: { dir: string; canvas: CanvasApi; now: number; signal?: AbortSignal; fetch?: typeof fetch; log?: (msg: string) => void },
): Promise<Image | null> {
  if (!allowed(url)) return null;
  const at = failed.get(url);
  if (at !== undefined && o.now - at < FAILED_MS) return null;
  try {
    const bytes = await download(o.dir, url, o);
    const scale = (o.canvas as CanvasApi & { loadImageScaled?: Scaler }).loadImageScaled;
    const img = scale ? await scale(bytes, { ...size, fit: 'cover' }) : await o.canvas.loadImage(bytes);
    failed.delete(url);
    return img;
  } catch (err) {
    failed.set(url, o.now);
    o.log?.(`picture skipped (${err instanceof Error ? err.message : String(err)}): ${new URL(url).host}`);
    return null;
  }
}
