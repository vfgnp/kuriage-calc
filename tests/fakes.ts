// テスト用の偽物（基本設計書 4.1「差し替え」）。
import type { Logger } from '../src/app/ports';

/** localStorage の代わり。throwOnSet で容量不足などを再現する。 */
export class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  throwOnSet = false;
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(k: string) {
    return this.map.has(k) ? (this.map.get(k) ?? null) : null;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  setItem(k: string, v: string) {
    if (this.throwOnSet) throw new DOMException('full', 'QuotaExceededError');
    this.map.set(k, String(v));
  }
  keys() {
    return [...this.map.keys()];
  }
}

export function silentLogger(): Logger & { events: string[] } {
  const events: string[] = [];
  const log = (_a: string, e: string) => void events.push(e);
  return { events, debug: log, info: log, warn: log, error: log, diagnostics: () => 'diag' };
}
