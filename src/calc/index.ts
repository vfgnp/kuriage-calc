import { normalizeInput } from '../domain/normalize';
import type { CalcInput, CalcOutput, OptimizedPlan, RateRow, Schedule } from '../domain/types';
import { buildCtx, rateForYear } from './context';
import { buildFastModel } from './linear';
import { optimizeBudget, type BudgetOptions } from './optimizeBudget';
import { optimizeSingle } from './optimizeSingle';
import { evaluateManualPlan } from './plan';
import { robustness, evaluateScenario, type RobustnessOutput } from './robustness';
import { simulateBase } from './simulate';

export { robustness, evaluateScenario, type RobustnessOutput, type ShiftResult } from './robustness';
export { expandManualPlan } from './plan';
export { budgetOverruns } from './budget';

/** 入力から、画面に出す計算結果をすべて作る（main ワーカーの仕事）。 */
export function calculateAll(raw: CalcInput, opts: BudgetOptions = {}): CalcOutput {
  const input = normalizeInput(raw);
  const ctx = buildCtx(input);
  const base = simulateBase(ctx, { detail: true });
  const fast = buildFastModel(ctx, base);
  const single = optimizeSingle(ctx, base, fast, opts.unit ?? 1);

  const singlePlan: OptimizedPlan = single.best
    ? {
        schedule: [{ slot: single.best.slot, amount: single.best.amount }],
        result: single.best.result,
        gain: single.best.gain,
        exact: single.exhaustive,
      }
    : { schedule: [], result: base.result, gain: 0, exact: single.exhaustive };

  const budget = optimizeBudget(ctx, base, single, fast, opts);

  let rateExceedsYear: number | null = null;
  const lastYear = Math.ceil(input.termMonths / 12);
  for (let y = 0; y < lastYear; y++) {
    if (rateForYear(input, y) > input.deduction.rate) {
      rateExceedsYear = y;
      break;
    }
  }

  return {
    base: base.result,
    single: singlePlan,
    budget,
    manual: evaluateManualPlan(ctx, base, input.manualPlan),
    gainBySlot: single.bySlot,
    rateExceedsYear,
  };
}

/** シナリオ比較に使う、保存済みシナリオの金利の予想。 */
export interface NamedRates {
  readonly id: string;
  readonly name: string;
  readonly rates: ReadonlyArray<RateRow>;
}

export interface ScenarioCompareRow {
  readonly id: string;
  readonly name: string;
  /** 今の計画を、その金利で実行した場合の得する額。 */
  readonly planGain: number;
  /** その金利で最適化した計画と、その得する額。 */
  readonly bestSchedule: Schedule;
  readonly bestGain: number;
  readonly bestExact: boolean;
  /** 後悔額 = その金利での最善 − 今の計画の得する額（0以上）。 */
  readonly regret: number;
}

export interface RobustnessResult {
  readonly range: RobustnessOutput;
  readonly scenarios: ReadonlyArray<ScenarioCompareRow>;
}

/** シナリオごとの最適化の時間の上限（ミリ秒）。件数が多くても全体が長くなりすぎないようにする。 */
export const SCENARIO_TIMEOUT_MS = 100;

/**
 * 「くわしく見る」の計算（robustness ワーカーの仕事）：答えが変わる金利の幅と、
 * 保存済みシナリオの金利で今の計画を実行した場合の比較。外部設計書 6.7。
 */
export function calculateRobustness(
  raw: CalcInput,
  plan: Schedule,
  scenarios: ReadonlyArray<NamedRates>,
  opts: BudgetOptions = {},
): RobustnessResult {
  const input = normalizeInput(raw);
  const range = robustness(input, plan);
  // 同じ金利の予想は1回だけ最適化する
  const cache = new Map<string, { schedule: Schedule; gain: number; exact: boolean }>();
  const rows = scenarios.map((sc): ScenarioCompareRow => {
    const scInput = normalizeInput({ ...input, rates: sc.rates, manualPlan: [] });
    const key = JSON.stringify(scInput.rates);
    let best = cache.get(key);
    if (!best) {
      const out = calculateAll(scInput, { timeoutMs: SCENARIO_TIMEOUT_MS, ...opts });
      best = { schedule: out.budget.schedule, gain: out.budget.gain, exact: out.budget.exact };
      cache.set(key, best);
    }
    const planGain = plan.length ? evaluateScenario(scInput, scInput.rates, plan).gain : 0;
    return {
      id: sc.id,
      name: sc.name,
      planGain,
      bestSchedule: best.schedule,
      bestGain: best.gain,
      bestExact: best.exact,
      regret: Math.max(0, best.gain - planGain),
    };
  });
  return { range, scenarios: rows };
}
