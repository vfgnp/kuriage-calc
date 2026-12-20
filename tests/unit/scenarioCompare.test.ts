// シナリオ比較（外部設計書 6.7）：保存したシナリオの金利で、今の計画を実行した場合と、その金利での最善。
import { calculateAll, calculateRobustness } from '../../src/calc';
import { DEFAULT_INPUT } from '../../src/domain/defaults';

const rising = [
  { fromYear: 0, annualRate: 0.01 },
  { fromYear: 1, annualRate: 0.03 },
];
const flatLow = [{ fromYear: 0, annualRate: 0.002 }];

describe('calculateRobustness のシナリオ比較', () => {
  const main = calculateAll(DEFAULT_INPUT);
  const plan = main.budget.schedule;

  it('今の計画と同じ金利なら、後悔額は 0（最善と同じかそれ以下の差）', () => {
    const r = calculateRobustness(DEFAULT_INPUT, plan, [{ id: 'same', name: '同じ', rates: DEFAULT_INPUT.rates }]);
    const row = r.scenarios[0]!;
    expect(row.planGain).toBeCloseTo(main.budget.gain, 6);
    expect(row.regret).toBeLessThan(1);
    expect(row.regret).toBeGreaterThanOrEqual(0);
  });

  it('金利が違えば、その金利での最善と今の計画の差を後悔額として出す（0以上）', () => {
    const r = calculateRobustness(DEFAULT_INPUT, plan, [
      { id: 'a', name: '上がる', rates: rising },
      { id: 'b', name: '下がる', rates: flatLow },
    ]);
    expect(r.scenarios.map((s) => s.id)).toEqual(['a', 'b']);
    for (const s of r.scenarios) {
      expect(s.regret).toBeGreaterThanOrEqual(0);
      expect(s.regret).toBeCloseTo(Math.max(0, s.bestGain - s.planGain), 9);
      expect(s.bestGain).toBeGreaterThanOrEqual(0);
    }
    // 金利が控除率を下回るなら、繰上返済の得は小さい
    expect(r.scenarios[1]!.bestGain).toBeLessThan(r.scenarios[0]!.bestGain);
  });

  it('同じ金利の予想は1回だけ最適化し、同じ結果を返す', () => {
    const r = calculateRobustness(DEFAULT_INPUT, plan, [
      { id: 'a', name: 'A', rates: rising },
      { id: 'b', name: 'B', rates: rising.map((x) => ({ ...x })) },
    ]);
    const [a, b] = r.scenarios;
    expect(b!.bestSchedule).toBe(a!.bestSchedule); // キャッシュから同じものが返る
    expect(b!.bestGain).toBe(a!.bestGain);
  });

  it('計画が空なら、今の計画の得する額は 0', () => {
    const r = calculateRobustness(DEFAULT_INPUT, [], [{ id: 'a', name: 'A', rates: rising }]);
    expect(r.scenarios[0]!.planGain).toBe(0);
    expect(r.scenarios[0]!.regret).toBe(Math.max(0, r.scenarios[0]!.bestGain));
  });

  it('シナリオがなくても、答えが変わる金利の幅は出す', () => {
    const r = calculateRobustness(DEFAULT_INPUT, plan, []);
    expect(r.scenarios).toEqual([]);
    expect(r.range.downLimit).toBeGreaterThan(0);
  });
});
