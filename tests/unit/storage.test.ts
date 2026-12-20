// 端末への保存（基本設計書 6.1）と形式の検証（9章）。
import { DEFAULT_STORED, FORMAT_VERSION } from '../../src/domain/raw';
import { KEYS, ScenarioRepository } from '../../src/infra/storage/scenarioRepository';
import { parseStoredInput } from '../../src/infra/storage/schema';
import { MemoryStorage, silentLogger } from '../fakes';

const scenario = (id: string, name: string) => ({ id, name, savedAt: '2026-12-19T00:00:00.000Z', input: DEFAULT_STORED });

describe('ScenarioRepository', () => {
  it('保存した値を { version, data } で書き、読み戻せる', () => {
    const s = new MemoryStorage();
    const repo = new ScenarioRepository(s, silentLogger());
    expect(repo.saveScenarios([scenario('a', 'A')])).toBe(true);
    expect(JSON.parse(s.getItem(KEYS.scenarios) ?? '').version).toBe(FORMAT_VERSION);
    expect(repo.loadScenarios()).toEqual({ status: 'ok', value: [scenario('a', 'A')] });
    expect(repo.loadCurrent()).toEqual({ status: 'empty' });
  });

  it('壊れた値は既定値で始め、元の値は broken に退避して消さない', () => {
    const s = new MemoryStorage();
    s.setItem(KEYS.current, '{not json');
    const repo = new ScenarioRepository(s, silentLogger());
    expect(repo.loadCurrent()).toEqual({ status: 'broken' });
    expect(s.getItem('kuriage-calc/v1/broken/v1/current')).toBe('{not json');
    expect(s.getItem(KEYS.current)).toBe('{not json');
  });

  it('新しすぎる版も壊れたものとして扱う', () => {
    const s = new MemoryStorage();
    s.setItem(KEYS.ui, JSON.stringify({ version: FORMAT_VERSION + 1, data: { detailOpen: true, yearTab: 'base' } }));
    expect(new ScenarioRepository(s, silentLogger()).loadUi()).toEqual({ status: 'broken' });
  });

  it('保存できない端末では false を返し、例外を外に出さない', () => {
    const s = new MemoryStorage();
    s.throwOnSet = true;
    expect(new ScenarioRepository(s, silentLogger()).saveUi({ detailOpen: true, yearTab: 'base' })).toBe(false);
    expect(new ScenarioRepository(null, silentLogger()).saveUi({ detailOpen: true, yearTab: 'base' })).toBe(false);
  });

  it('すべてのデータを削除は kuriage-calc/ で始まるキーだけを消す', () => {
    const s = new MemoryStorage();
    s.setItem('other-app', 'keep');
    const repo = new ScenarioRepository(s, silentLogger());
    repo.saveScenarios([scenario('a', 'A')]);
    repo.saveUi({ detailOpen: false, yearTab: 'budget' });
    repo.clearAll();
    expect(s.keys()).toEqual(['other-app']);
  });
});

describe('形式の検証', () => {
  it('知っている項目だけを写し取る（__proto__ による汚染を防ぐ）', () => {
    const evil = JSON.parse(`{"balance": 100, "__proto__": {"polluted": 1}, "extra": "x"}`) as unknown;
    const v = parseStoredInput(evil) as unknown as Record<string, unknown>;
    expect(v.balance).toBe(100);
    expect(v.extra).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it('足りない項目には既定値を入れる', () => {
    expect(parseStoredInput({ balance: 2000 })).toEqual({ ...DEFAULT_STORED, balance: 2000 });
  });
  it.each([
    ['数値でない', { balance: '3500' }],
    ['無限大', { balance: 1e400 }],
    ['金利の行が21行', { rates: Array.from({ length: 21 }, () => ({ fromYear: 0, rate: 1 })) }],
    ['金利の行が0行', { rates: [] }],
    ['計画が31行', { manualPlan: Array.from({ length: 31 }, () => ({ type: 'once', slot: 0, amount: 1 })) }],
    ['知らない方式', { method: 'other' }],
    ['今の月が13', { currentMonth: 13 }],
  ])('%s は読み込まない', (_name, data) => {
    expect(() => parseStoredInput(data)).toThrow();
  });
});
