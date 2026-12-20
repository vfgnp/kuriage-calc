import type { SimResult, SlotGain } from '../domain/types';
import { budgetLimitAt, SINGLE_MAX_SLOT, type Ctx } from './context';
import type { FastModel } from './linear';
import { simulate, simulateNet, type BaseRun } from './simulate';

/** 得する額の比較で同じとみなす幅（万円）。0.01円。 */
export const GAIN_TOL = 1e-6;

export interface SingleResult {
  /** 最適な1回。得する額が0以下なら null。 */
  readonly best: { slot: number; amount: number; gain: number; result: SimResult } | null;
  /** 候補ごとの、最も得する金額とその得する額。 */
  readonly bySlot: ReadonlyArray<SlotGain>;
  /** すべての金額を計算したか（false = 粗く探してから近くを細かく探した）。 */
  readonly exhaustive: boolean;
}

/**
 * 1回だけの最適（外部設計書 5.7）：候補 0〜25、金額は unit 刻みで
 * unit ≤ a ≤ min(総額の上限, 毎年の予算 × (k + 1)) をすべて計算する。
 * 残りの元金を超える金額は同じ結果になるので、完済できる最小の金額で止める。
 * 同じ得する額なら、早い候補 → 少ない金額を選ぶ。
 * fast があればそれで探し（simulate と同じ値）、最後の1つだけ simulate で計算し直す。
 * fast がない（近似の条件）ときは、10単位刻みで探してから、各候補の最良の前後 ±9単位を探す。
 */
export function optimizeSingle(
  ctx: Ctx,
  base: BaseRun,
  fast: FastModel | null,
  unit = 1,
): SingleResult {
  const baseNet = base.result.net;
  const K = ctx.slotMonths.length;
  const lastSlot = Math.min(SINGLE_MAX_SLOT, K - 1);
  const bySlot: SlotGain[] = [];
  let best: { slot: number; amount: number; gain: number } | null = null;
  const amounts = new Float64Array(K);
  const exhaustive = fast !== null;

  for (let k = 0; k <= lastSlot; k++) {
    const snap = base.snapshots[k];
    if (!snap) break; // しない場合でも完済した後
    const remaining = snap.bal + snap.un;
    const limit = Math.min(budgetLimitAt(ctx.input, k), unit * Math.ceil(remaining / unit - 1e-9));
    let slotBest: SlotGain | null = null;
    const tryAmount = (a: number) => {
      amounts[k] = a;
      const net = fast ? fast.net(amounts) : simulateNet(ctx, base, amounts, snap);
      const gain = baseNet - net;
      if (
        !slotBest ||
        gain > slotBest.gain + GAIN_TOL ||
        (gain > slotBest.gain - GAIN_TOL && a < slotBest.amount)
      ) {
        slotBest = { slot: k, amount: a, gain };
      }
    };
    const n = Math.floor(limit / unit + 1e-9);
    if (exhaustive || n <= 40) {
      for (let i = 1; i <= n; i++) tryAmount(i * unit);
    } else {
      for (let i = 10; i <= n; i += 10) tryAmount(i * unit);
      tryAmount(n * unit);
      const center = Math.round(slotBest!.amount / unit);
      for (let i = Math.max(1, center - 9); i <= Math.min(n, center + 9); i++) tryAmount(i * unit);
    }
    const sb = slotBest as SlotGain | null;
    if (sb && sb.gain > GAIN_TOL && (!best || sb.gain > best.gain + GAIN_TOL)) best = { ...sb };
    if (sb) bySlot.push(sb);
    amounts[k] = 0;
  }
  if (!best) return { best: null, bySlot, exhaustive };
  const result = simulate(ctx, [{ slot: best.slot, amount: best.amount }], base, { detail: true });
  return { best: { ...best, gain: baseNet - result.net, result }, bySlot, exhaustive };
}
