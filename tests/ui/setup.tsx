// 画面の部品テストの準備：偽物の計算・保存・共有をつないで App を描く。
import { cleanup, render } from '@testing-library/preact';
import { createApp } from '../../src/app/actions';
import type { CalcGateway, ImportedScenario, ShareGateway } from '../../src/app/ports';
import { calculateAll, calculateRobustness } from '../../src/calc';
import { readJsonFile } from '../../src/infra/share/jsonFile';
import { decodeInput, encodeInput } from '../../src/infra/share/urlCodec';
import { ScenarioRepository } from '../../src/infra/storage/scenarioRepository';
import { AppContext } from '../../src/ui/context';
import { App } from '../../src/ui/layout/App';
import { MemoryStorage, silentLogger } from '../fakes';

export interface Setup {
  readonly storage?: MemoryStorage;
  readonly hash?: string | null;
}

export async function setup(opts: Setup = {}) {
  const storage = opts.storage ?? new MemoryStorage();
  const logger = silentLogger();
  let hash = opts.hash ?? null;
  const shared = { hashCleared: false, urls: [] as string[], copied: [] as string[], exported: [] as ImportedScenario[][] };

  const share: ShareGateway = {
    readHash: () => hash,
    clearHash: () => {
      hash = null;
      shared.hashCleared = true;
    },
    encodeUrl: async (i) => `http://localhost/#s=${await encodeInput(i)}`,
    decodeUrl: decodeInput,
    shareUrl: async (url) => {
      shared.urls.push(url);
      return 'copied';
    },
    copyText: async (t) => {
      shared.copied.push(t);
      return true;
    },
    exportJson: async (list) => {
      shared.exported.push([...list]);
    },
    parseJsonFile: (f) => readJsonFile(f),
  };

  const calls = { main: 0, robust: 0 };
  const calc: CalcGateway = {
    calcMain: async (input) => {
      calls.main++;
      return { status: 'ok', output: calculateAll(input), elapsedMs: 0 };
    },
    calcRobustness: async (r) => {
      calls.robust++;
      return { status: 'ok', output: calculateRobustness(r.input, r.plan, r.scenarios), elapsedMs: 0 };
    },
  };

  const updates = { onAvailable: null as (() => void) | null, applied: 0 };

  let id = 0;
  const app = createApp(
    {
      calc,
      updates: {
        watch: (cb) => {
          updates.onAvailable = cb;
        },
        apply: () => {
          updates.applied++;
        },
      },
      store: new ScenarioRepository(storage, logger),
      share,
      clock: { now: () => new Date(2026, 11, 19, 10, 0, 0) },
      logger,
      newId: () => `id${++id}`,
    },
    { debounceMs: 5, saveDelayMs: 5, slowMs: 5000 },
  );
  const view = render(
    <AppContext.Provider value={{ ...app, thisYear: 2026, version: '0.1.0' }}>
      <App />
    </AppContext.Provider>,
  );
  await app.actions.init();
  return { app, view, storage, shared, calls, logger, updates };
}

afterEach(() => cleanup());
