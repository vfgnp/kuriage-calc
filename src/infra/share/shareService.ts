// ShareGateway の実装：URL の #s=、クリップボード、共有シート、JSON ファイル。
import type { ImportedScenario, ShareGateway } from '../../app/ports';
import type { StoredInput } from '../../domain/raw';
import { readJsonFile, saveJsonFile } from './jsonFile';
import { decodeInput, encodeInput } from './urlCodec';

const HASH_KEY = '#s=';

export async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** 共有シートを使うのはタッチが主な端末だけ（PC ではクリップボードへコピーする）。 */
function preferShareSheet(): boolean {
  return typeof navigator.share === 'function' && window.matchMedia?.('(pointer: coarse)').matches === true;
}

export class ShareService implements ShareGateway {
  readHash(): string | null {
    const h = window.location.hash;
    return h.startsWith(HASH_KEY) ? h.slice(HASH_KEY.length) : null;
  }

  clearHash(): void {
    const { pathname, search } = window.location;
    window.history.replaceState(null, '', pathname + search);
  }

  async encodeUrl(input: StoredInput): Promise<string> {
    const { origin, pathname, search } = window.location;
    return `${origin}${pathname}${search}${HASH_KEY}${await encodeInput(input)}`;
  }

  decodeUrl(payload: string) {
    return decodeInput(payload);
  }

  async shareUrl(url: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
    if (preferShareSheet()) {
      try {
        await navigator.share({ url });
        return 'shared';
      } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') return 'cancelled';
      }
    }
    return (await copyText(url)) ? 'copied' : 'failed';
  }

  copyText(text: string) {
    return copyText(text);
  }

  exportJson(scenarios: ReadonlyArray<ImportedScenario>, now: Date) {
    return saveJsonFile(scenarios, now);
  }

  parseJsonFile(file: File) {
    return readJsonFile(file);
  }
}
