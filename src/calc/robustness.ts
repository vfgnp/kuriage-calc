import type { CalcInput, RateRow, Schedule } from '../domain/types';
import { buildCtx } from './context';
import { buildFastModel } from './linear';
import { optimizeSingle } from './optimizeSingle';
import { simulate, simulateBase } from './simulate';

/** 金利を同じ幅だけ動かしたときに、答えが変わる最初の幅（年利、0.0005 = 0.05%）。 */
export interface ShiftResult {
  /** 「1回だけの最適」の時期が変わる幅。範囲内で変わらなければ null。 */
  readonly singleSlotChanges: number | null;
  /** 変わったあとの「1回だけの最適」の時期（null = 繰上返済しないのが最適）。 */
  readonly newSlot: number | null;
  /** 渡した計画の得する額が0以下になる幅。 */
  readonly planGainNonPositive: number | null;
}

export interface RobustnessOutput {
  readonly up: ShiftResult;
  readonly down: ShiftResult;
  /** 下げる方向で調べた最大の幅（金利は0%未満にしないため、3%より小さいことがある）。 */
  readonly downLimit: number;
}

export const SHIFT_STEP = 0.0005;
export const SHIFT_MAX = 0.03;
/** 答えが変わる金利の幅を探すときの金額の刻み（万円）。 */
export const ROBUST_UNIT = 10;

/**
 * 答えが変わる金利の幅（外部設計書 5.7）：金利の予想全体を同じ幅だけ上下させ
 * （−3%〜+3%、0.05%刻み、0%未満にはしない）、上と下それぞれで最初に起きる幅を返す。
 */
export function robustness(input: CalcInput, plan: Schedule): RobustnessOutput {
  const at = (shift: number) => {
    const ctx = buildCtx(input, shift);
    const base = simulateBase(ctx);
    const fast = buildFastModel(ctx, base);
    // 時期だけを見るので、金額は ROBUST_UNIT 万円刻みで探す
    const single = optimizeSingle(ctx, base, fast, ROBUST_UNIT);
    const gain = plan.length ? base.result.net - simulate(ctx, plan, base).net : 0;
    return { slot: single.best?.slot ?? null, gain };
  };
  const origin = at(0);
  const maxRate = Math.max(...input.rates.map((r) => r.annualRate));

  const scan = (dir: 1 | -1): ShiftResult => {
    let singleSlotChanges: number | null = null;
    let newSlot: number | null = null;
    let planGainNonPositive: number | null = null;
    const steps = Math.round(SHIFT_MAX / SHIFT_STEP);
    for (let i = 1; i <= steps; i++) {
      const shift = dir * i * SHIFT_STEP;
      // 下げる方向で、すべての金利が 0% になったら以後は同じ
      if (dir < 0 && maxRate + shift < -1e-12) break;
      const r = at(shift);
      if (singleSlotChanges === null && r.slot !== origin.slot) {
        singleSlotChanges = shift;
        newSlot = r.slot;
      }
      if (planGainNonPositive === null && plan.length && r.gain <= 1e-6) planGainNonPositive = shift;
      if (singleSlotChanges !== null && (planGainNonPositive !== null || !plan.length)) break;
    }
    return { singleSlotChanges, newSlot, planGainNonPositive };
  };
  const downLimit = Math.min(SHIFT_MAX, Math.ceil(maxRate / SHIFT_STEP - 1e-9) * SHIFT_STEP);
  return { up: scan(1), down: scan(-1), downLimit };
}

/** 別の金利の予想で、しない場合と計画を比べる（シナリオ比較）。 */
export function evaluateScenario(input: CalcInput, rates: ReadonlyArray<RateRow>, plan: Schedule) {
  const ctx = buildCtx({ ...input, rates });
  const base = simulateBase(ctx);
  const res = simulate(ctx, plan, base);
  return { baseNet: base.result.net, planNet: res.net, gain: base.result.net - res.net, lump: res.lump };
}
