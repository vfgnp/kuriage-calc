// localStorage の読み書き（基本設計書 6.1）。値は { version, data } の JSON。
// 壊れた値は …/broken に退避して消さない。保存できない端末ではメモリ上で動き続ける。
import type { CurrentState, LoadResult, Logger, SavedScenario, ScenarioStore, UiState } from '../../app/ports';
import { migrate } from './migrate';
import { envelope, openEnvelope, parseCurrent, parseScenarioList, parseUi } from './schema';

export const KEY_PREFIX = 'kuriage-calc/';
export const KEYS = {
  current: 'kuriage-calc/v1/current',
  scenarios: 'kuriage-calc/v1/scenarios',
  ui: 'kuriage-calc/v1/ui',
} as const;
const BROKEN = 'kuriage-calc/v1/broken/';

export class ScenarioRepository implements ScenarioStore {
  constructor(
    private readonly storage: Storage | null,
    private readonly logger: Logger,
    private readonly win: Pick<Window, 'addEventListener'> | null = null,
  ) {}

  loadCurrent(): LoadResult<CurrentState> {
    return this.load(KEYS.current, parseCurrent);
  }
  saveCurrent(state: CurrentState): boolean {
    return this.save(KEYS.current, state);
  }
  loadScenarios(): LoadResult<ReadonlyArray<SavedScenario>> {
    return this.load(KEYS.scenarios, parseScenarioList);
  }
  saveScenarios(list: ReadonlyArray<SavedScenario>): boolean {
    return this.save(KEYS.scenarios, list);
  }
  loadUi(): LoadResult<UiState> {
    return this.load(KEYS.ui, parseUi);
  }
  saveUi(ui: UiState): boolean {
    return this.save(KEYS.ui, ui);
  }

  clearAll(): void {
    const s = this.storage;
    if (!s) return;
    try {
      const keys: string[] = [];
      for (let i = 0; i < s.length; i++) {
        const k = s.key(i);
        if (k !== null && k.startsWith(KEY_PREFIX)) keys.push(k);
      }
      for (const k of keys) s.removeItem(k);
    } catch (e) {
      this.logger.error('storage', 'clear-failed', { error: errName(e) });
    }
  }

  onScenariosChanged(cb: () => void): void {
    this.win?.addEventListener('storage', (ev) => {
      if ((ev as StorageEvent).key === KEYS.scenarios || (ev as StorageEvent).key === null) cb();
    });
  }

  private load<T>(key: string, parse: (d: unknown) => T): LoadResult<T> {
    const s = this.storage;
    if (!s) return { status: 'empty' };
    let text: string | null;
    try {
      text = s.getItem(key);
    } catch (e) {
      this.logger.error('storage', 'read-failed', { error: errName(e) });
      return { status: 'empty' };
    }
    if (text === null) return { status: 'empty' };
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return this.broken(key, text, 'parse');
    }
    const opened = openEnvelope(json, parse, migrate);
    if (opened.ok) return { status: 'ok', value: opened.value };
    return this.broken(key, text, opened.error);
  }

  private broken<T>(key: string, text: string, reason: string): LoadResult<T> {
    this.logger.error('storage', 'broken', { reason, length: text.length });
    try {
      this.storage?.setItem(BROKEN + key.slice(KEY_PREFIX.length), text);
    } catch {
      // 退避できなくても既定値で始める
    }
    return { status: 'broken' };
  }

  private save(key: string, data: unknown): boolean {
    const s = this.storage;
    if (!s) return false;
    try {
      s.setItem(key, JSON.stringify(envelope(data)));
      return true;
    } catch (e) {
      this.logger.error('storage', 'write-failed', { error: errName(e) });
      return false;
    }
  }
}

const errName = (e: unknown) => (e instanceof Error ? e.name : 'unknown');

/** localStorage が使えるか（プライベートモードなどでは例外になる）。 */
export function getLocalStorage(): Storage | null {
  try {
    const s = window.localStorage;
    const k = `${KEY_PREFIX}probe`;
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}
