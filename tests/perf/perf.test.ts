import { writeFileSync } from 'node:fs';
import { calculateAll, robustness } from '../../src/calc';
import { DEFAULT_TIMEOUT_MS } from '../../src/calc/optimizeBudget';
import type { CalcInput } from '../../src/domain/types';
import { input } from '../helpers';

// T10：入力を変えてから結果がそろうまで iPhone 相当で1秒以内（シナリオ比較を除く）。
// iPhone 相当 ≈ このPCの CPU を 4倍遅くしたもの、として、ここでは 250ms を目安にする。
// 整数計画の打ち切り時間も、4倍遅い端末での打ち切りに合わせて 1/4 にして測る。
const SLOWDOWN = 4;
const BUDGET_MS = 1000 / SLOWDOWN;
const opts = { timeoutMs: DEFAULT_TIMEOUT_MS / SLOWDOWN };

const cases: Record<string, Partial<CalcInput>> = {
  既定値: {},
  予算大_毎年300_総額3000: { annualBudget: 300, totalBudget: 3000 },
  予算大_毎年100_総額3000: { annualBudget: 100, totalBudget: 3000 },
  手数料あり: { annualBudget: 100, totalBudget: 1500, fee: 3 },
  返済額軽減型: { method: 'reduce', annualBudget: 200, totalBudget: 2000 },
  '35年・3月': { termMonths: 420, currentMonth: 3, balance: 5000, annualBudget: 200, totalBudget: 2000 },
  返済額あり_近似: { method: 'reduce', monthlyPayment: 11, annualBudget: 200, totalBudget: 2000 },
  未払利息_近似: { monthlyPayment: 3, annualBudget: 200, totalBudget: 2000 },
  '10年要件': { elapsedMonths: 0, termMonths: 180, balance: 2000, annualBudget: 300, totalBudget: 1500 },
};

describe('T10：計算時間', () => {
  const lines: string[] = [];
  afterAll(() => writeFileSync('tests/perf/last-run.txt', lines.join('\n') + '\n'));
  for (const [name, over] of Object.entries(cases)) {
    it(name, () => {
      const i = input(over);
      calculateAll(i, opts); // 1回目は JIT の暖機
      const t0 = performance.now();
      const out = calculateAll(i, opts);
      const ms = performance.now() - t0;
      const t1 = performance.now();
      robustness(i, out.budget.schedule);
      const rb = performance.now() - t1;
      lines.push(`${name}: ${ms.toFixed(0)}ms（答えが変わる金利の幅 ${rb.toFixed(0)}ms） exact=${out.budget.exact}`);
      expect(ms).toBeLessThan(BUDGET_MS);
    });
  }
});
