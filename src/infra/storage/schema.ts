// 保存データ・URL・JSON の形式の検証（基本設計書 6.1、9章）。検証ライブラリは使わない。
// 知っている項目だけを新しいオブジェクトに写し取り、__proto__ などによる汚染を防ぐ。
import type { CurrentState, ImportedScenario, SavedScenario, UiState, YearTab } from '../../app/ports';
import {
  DEFAULT_STORED,
  FORMAT_VERSION,
  MAX_MANUAL_ROWS,
  MAX_RATE_ROWS,
  NUM_FIELDS,
  type NumField,
  type StoredInput,
  type StoredManualRow,
} from '../../domain/raw';

export const MAX_SCENARIOS = 50;
export const MAX_NAME_LENGTH = 40;
const MAX_ABS = 1e9;
const MAX_SLOT = 600;

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const has = (o: Obj, k: string) => Object.prototype.hasOwnProperty.call(o, k);

class SchemaError extends Error {}
const fail = (what: string): never => {
  throw new SchemaError(what);
};

function num(v: unknown, what: string): number | null {
  if (v === null) return null;
  if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_ABS) return v;
  return fail(what);
}

function int(v: unknown, min: number, max: number, what: string): number {
  if (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max) return v;
  return fail(what);
}

function str(v: unknown, max: number, what: string): string {
  if (typeof v === 'string' && v.length <= max) return v;
  return fail(what);
}

/** シナリオ名：前後の空白を除いて1〜40文字、改行なし。 */
export function checkName(v: unknown): string {
  const s = str(v, 1000, 'name').trim();
  if (s.length < 1 || s.length > MAX_NAME_LENGTH || /[\r\n]/.test(s)) fail('name');
  return s;
}

export function parseStoredInput(v: unknown): StoredInput {
  if (!isObj(v)) return fail('input');
  const pick = <T>(key: string, def: T, check: (x: unknown) => T): T => (has(v, key) ? check(v[key]) : def);
  const nums = {} as { [K in NumField]: number | null };
  for (const k of NUM_FIELDS) nums[k] = pick(k, DEFAULT_STORED[k], (x) => num(x, k));

  const rates = pick('rates', DEFAULT_STORED.rates, (x) => {
    if (!Array.isArray(x) || x.length < 1 || x.length > MAX_RATE_ROWS) return fail('rates');
    return x.map((r) => {
      if (!isObj(r)) return fail('rate row');
      return { fromYear: num(r.fromYear ?? null, 'fromYear'), rate: num(r.rate ?? null, 'rate') };
    });
  });

  const manualPlan = pick('manualPlan', DEFAULT_STORED.manualPlan, (x) => {
    if (!Array.isArray(x) || x.length > MAX_MANUAL_ROWS) return fail('manualPlan');
    return x.map((r): StoredManualRow => {
      if (!isObj(r)) return fail('manual row');
      if (r.type === 'once') return { type: 'once', slot: int(r.slot, 0, MAX_SLOT, 'slot'), amount: num(r.amount ?? null, 'amount') };
      if (r.type === 'yearly')
        return {
          type: 'yearly',
          startSlot: int(r.startSlot, 0, MAX_SLOT, 'startSlot'),
          years: num(r.years ?? null, 'years'),
          amount: num(r.amount ?? null, 'amount'),
        };
      return fail('manual type');
    });
  });

  return {
    ...nums,
    currentMonth: pick('currentMonth', DEFAULT_STORED.currentMonth, (x) => int(x, 1, 12, 'currentMonth')),
    method: pick('method', DEFAULT_STORED.method, (x) => (x === 'shorten' || x === 'reduce' ? x : fail('method'))),
    rates,
    manualPlan,
  };
}

function parseScenario(v: unknown): SavedScenario {
  if (!isObj(v)) return fail('scenario');
  return {
    id: str(v.id, 64, 'id'),
    name: checkName(v.name),
    savedAt: str(v.savedAt, 40, 'savedAt'),
    input: parseStoredInput(v.input),
  };
}

export function parseScenarioList(v: unknown): SavedScenario[] {
  if (!Array.isArray(v) || v.length > MAX_SCENARIOS) return fail('scenarios');
  return v.map(parseScenario);
}

export function parseCurrent(v: unknown): CurrentState {
  if (!isObj(v)) return fail('current');
  const id = v.scenarioId ?? null;
  return { input: parseStoredInput(v.input), scenarioId: id === null ? null : str(id, 64, 'scenarioId') };
}

const TABS: ReadonlyArray<YearTab> = ['base', 'single', 'budget', 'manual'];

export function parseUi(v: unknown): UiState {
  if (!isObj(v)) return fail('ui');
  const detailOpen = v.detailOpen;
  const yearTab = v.yearTab;
  return {
    detailOpen: typeof detailOpen === 'boolean' ? detailOpen : fail('detailOpen'),
    yearTab: TABS.includes(yearTab as YearTab) ? (yearTab as YearTab) : fail('yearTab'),
  };
}

export type EnvelopeError = 'invalid' | 'newerVersion';

/** { version, data } を開く。古い版は migrate で今の形式にする。 */
export function openEnvelope<T>(
  v: unknown,
  parse: (data: unknown) => T,
  migrate: (version: number, data: unknown) => unknown = (_v, d) => d,
): { ok: true; value: T } | { ok: false; error: EnvelopeError } {
  if (!isObj(v) || typeof v.version !== 'number' || !Number.isInteger(v.version) || v.version < 1)
    return { ok: false, error: 'invalid' };
  if (v.version > FORMAT_VERSION) return { ok: false, error: 'newerVersion' };
  try {
    return { ok: true, value: parse(migrate(v.version, v.data)) };
  } catch (e) {
    if (e instanceof SchemaError) return { ok: false, error: 'invalid' };
    throw e;
  }
}

export function envelope<T>(data: T) {
  return { version: FORMAT_VERSION, data };
}

/** JSON ファイル（外部設計書 7.3）を検証する。 */
export function parseExportFile(
  v: unknown,
): { ok: true; value: ImportedScenario[] } | { ok: false; error: 'invalid' | 'newerVersion' | 'noScenarios' } {
  if (!isObj(v) || v.app !== 'kuriage-calc') return { ok: false, error: 'invalid' };
  if (typeof v.version !== 'number' || !Number.isInteger(v.version) || v.version < 1) return { ok: false, error: 'invalid' };
  if (v.version > FORMAT_VERSION) return { ok: false, error: 'newerVersion' };
  try {
    if (!Array.isArray(v.scenarios) || v.scenarios.length > 1000) return { ok: false, error: 'invalid' };
    if (v.scenarios.length === 0) return { ok: false, error: 'noScenarios' };
    const list = v.scenarios.map((s): ImportedScenario => {
      if (!isObj(s)) return fail('scenario');
      return {
        name: checkName(s.name),
        savedAt: has(s, 'savedAt') ? str(s.savedAt, 40, 'savedAt') : '',
        input: parseStoredInput(s.input),
      };
    });
    return { ok: true, value: list };
  } catch (e) {
    if (e instanceof SchemaError) return { ok: false, error: 'invalid' };
    throw e;
  }
}

export function buildExportFile(scenarios: ReadonlyArray<ImportedScenario>, exportedAt: string) {
  return {
    app: 'kuriage-calc',
    version: FORMAT_VERSION,
    exportedAt,
    scenarios: scenarios.map((s) => ({ name: s.name, savedAt: s.savedAt, input: s.input })),
  };
}
