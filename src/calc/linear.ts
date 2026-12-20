import { EPS, type Ctx } from './context';
import type { BaseRun } from './simulate';

/**
 * 厳密に解ける場合（optimizeBudget の説明を参照）に使う、月ごとに回さない速い評価。
 * simulate と同じ結果になる（テストで照合）。最適化の探索だけに使い、表示する結果は simulate で作る。
 */
export interface FastModel {
  /** 候補ごとの金額（万円）から実質負担を返す。 */
  net(amounts: ArrayLike<number>): number;
}

/** 期間短縮型の現在価値の表。D = 割引係数、P = 返済額の現在価値の累計、S = 名目の累計。 */
export interface PvTables {
  readonly D: Float64Array;
  readonly P: Float64Array;
  readonly S: Float64Array;
}

export function pvTables(ctx: Ctx, base: BaseRun): PvTables {
  const { M, r } = ctx;
  const D = new Float64Array(M + 1);
  const P = new Float64Array(M + 1);
  const S = new Float64Array(M + 1);
  D[0] = 1;
  for (let m = 0; m < M; m++) {
    D[m + 1] = D[m]! / (1 + r[m]!);
    const p = m < base.result.payoffMonths ? base.pays[m]! : 0;
    P[m + 1] = P[m]! + p * D[m + 1]!;
    S[m + 1] = S[m]! + p;
  }
  return { D, P, S };
}

/** 暦年 y の12月の月（満期より後なら -1）。 */
export function decemberOf(ctx: Ctx, y: number): number {
  const m = 12 * y + 12 - ctx.input.currentMonth;
  return m < ctx.M ? m : -1;
}

/** 厳密に解ける条件か（外部設計書 5.7 の表）。 */
export function isExactCase(ctx: Ctx, base: BaseRun): boolean {
  if (base.result.hadUnpaidInterest) return false;
  return ctx.input.method === 'shorten' || ctx.input.monthlyPayment === null;
}

export function buildFastModel(ctx: Ctx, base: BaseRun): FastModel | null {
  if (!isExactCase(ctx, base)) return null;
  return ctx.input.method === 'shorten' ? shortenModel(ctx, base) : reduceModel(ctx, base);
}

function deductionOf(ctx: Ctx, bal: number): number {
  const d = ctx.input.deduction;
  return bal > EPS ? Math.min(Math.min(bal, d.cap) * d.rate, d.taxLimit) : 0;
}

function shortenModel(ctx: Ctx, base: BaseRun): FastModel {
  const { input, M, slotMonths, calYear } = ctx;
  const { D, P, S } = pvTables(ctx, base);
  const B0 = input.balance;
  const K = slotMonths.length;
  const E = input.elapsedMonths;
  const decs: number[] = [];
  for (let y = 0; y < input.deduction.years; y++) decs.push(decemberOf(ctx, y));

  /** 現在価値 V を払い終える月（P[j+1] ≥ V となる最初の j）。超えれば M。 */
  const payoffIndex = (V: number) => {
    if (V > P[M]! + 1e-12) return M;
    let lo = 0;
    let hi = M - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (P[mid + 1]! >= V - 1e-12) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };

  const exec = new Float64Array(K);
  return {
    net(amounts) {
      let paidPv = 0; // 実行した繰上返済の現在価値の累計
      let fees = 0;
      let stopYear = Infinity;
      for (let k = 0; k < K; k++) {
        exec[k] = 0;
        const a = amounts[k] ?? 0;
        if (a <= 0) continue;
        const t = slotMonths[k]!;
        const remainingPv = B0 - P[t]! - paidPv; // 月 t の月初の元金 × D[t]
        if (remainingPv / D[t]! <= EPS) break; // 完済後
        const e = Math.min(a, remainingPv / D[t]!);
        exec[k] = e;
        paidPv += e * D[t]!;
        fees += input.fee;
        if (base.tenYearRuleApplies && stopYear === Infinity) {
          const j = Math.max(payoffIndex(B0 - paidPv), t);
          const months = j >= M ? M : j + 1;
          if (E + months < 120) stopYear = calYear[t]!;
        }
      }
      const V = B0 - paidPv;
      let F: number;
      if (V > P[M]! + 1e-12) F = S[M]! + (V - P[M]!) / D[M]!;
      else {
        const j = payoffIndex(V);
        F = S[j]! + Math.max(0, V - P[j]!) / D[j + 1]!;
      }
      let sumExec = 0;
      for (let k = 0; k < K; k++) sumExec += exec[k]!;
      const interest = F + sumExec - B0;

      let deduction = 0;
      for (let y = 0; y < decs.length && y < stopYear; y++) {
        const md = decs[y]!;
        if (md < 0) break;
        let pv = 0;
        for (let k = 0; k < K && k <= y; k++) pv += exec[k]! * D[slotMonths[k]!]!;
        const bal = (B0 - P[md + 1]! - pv) / D[md + 1]!;
        deduction += deductionOf(ctx, bal);
      }
      return interest - deduction + fees;
    },
  };
}

function reduceModel(ctx: Ctx, base: BaseRun): FastModel {
  const { input, M, slotMonths } = ctx;
  const K = slotMonths.length;
  const tail = new Float64Array(M + 1);
  for (let m = M - 1; m >= 0; m--) tail[m] = tail[m + 1]! + base.interest[m]!;
  const decs: number[] = [];
  for (let y = 0; y < input.deduction.years; y++) decs.push(decemberOf(ctx, y));
  const sigmaAfter = new Float64Array(K);

  return {
    net(amounts) {
      let sigma = 1; // 元金の、しない場合に対する比
      let interest = base.result.interest;
      let fees = 0;
      for (let k = 0; k < K; k++) {
        const a = amounts[k] ?? 0;
        const t = slotMonths[k]!;
        const b = base.balStart[t]!;
        if (a > 0 && b * sigma > EPS) {
          const e = Math.min(a, b * sigma);
          sigma = Math.max(0, sigma - e / b);
          interest -= (e / b) * tail[t]!;
          fees += input.fee;
        }
        sigmaAfter[k] = sigma;
      }
      let deduction = 0;
      let k = -1;
      for (let y = 0; y < decs.length; y++) {
        const md = decs[y]!;
        if (md < 0) break;
        while (k + 1 < K && slotMonths[k + 1]! <= md) k++;
        const s = k >= 0 ? sigmaAfter[k]! : 1;
        deduction += deductionOf(ctx, base.balEnd[md]! * s);
      }
      return interest - deduction + fees;
    },
  };
}
