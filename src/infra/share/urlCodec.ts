// URL の #s= の書き出しと読み込み（基本設計書 6.2）。
// 中身は { version, data } の JSON を deflate-raw で圧縮して base64url にしたもの。
// 先頭の1文字で形式を区別する：z = 圧縮あり、j = 圧縮なし（CompressionStream がないブラウザ）。
import type { LoadErrorCode, Result } from '../../app/ports';
import { canonicalStored, type StoredInput } from '../../domain/raw';
import { migrate } from '../storage/migrate';
import { envelope, openEnvelope, parseStoredInput } from '../storage/schema';

export const MAX_URL_PAYLOAD = 8 * 1024;
export const MAX_EXPANDED = 64 * 1024;

export function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function readAll(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array | null> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        // 展開中に上限を超えたら止める（圧縮爆弾対策）
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const out = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function byteStream(bytes: Uint8Array): ReadableStream<BufferSource> {
  return new ReadableStream<BufferSource>({
    start(c) {
      c.enqueue(bytes as BufferSource);
      c.close();
    },
  });
}

const hasCompression = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

export async function encodeInput(input: StoredInput): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(envelope(canonicalStored(input))));
  if (!hasCompression()) return `j${toBase64Url(bytes)}`;
  const stream = byteStream(bytes).pipeThrough(new CompressionStream('deflate-raw'));
  const packed = await readAll(stream as ReadableStream<Uint8Array>, Number.MAX_SAFE_INTEGER);
  return `z${toBase64Url(packed ?? new Uint8Array())}`;
}

export async function decodeInput(payload: string): Promise<Result<StoredInput, LoadErrorCode>> {
  if (payload.length < 2 || payload.length > MAX_URL_PAYLOAD) return { ok: false, error: 'brokenUrl' };
  const kind = payload[0];
  const raw = fromBase64Url(payload.slice(1));
  if (!raw) return { ok: false, error: 'brokenUrl' };
  let bytes: Uint8Array | null;
  if (kind === 'z') {
    if (!hasCompression()) return { ok: false, error: 'brokenUrl' };
    const stream = byteStream(raw).pipeThrough(new DecompressionStream('deflate-raw'));
    bytes = await readAll(stream as ReadableStream<Uint8Array>, MAX_EXPANDED);
  } else if (kind === 'j') {
    bytes = raw.length > MAX_EXPANDED ? null : raw;
  } else {
    return { ok: false, error: 'brokenUrl' };
  }
  if (!bytes) return { ok: false, error: 'brokenUrl' };
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return { ok: false, error: 'invalid' };
  }
  const opened = openEnvelope(json, parseStoredInput, migrate);
  return opened.ok ? { ok: true, value: opened.value } : { ok: false, error: opened.error };
}
