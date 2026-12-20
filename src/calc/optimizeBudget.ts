import type { ApproxReason, OptimizedPlan, Schedule } from '../domain/types';
import { unitsToSchedule } from './budget';
import type { Ctx } from './context';
import { decemberOf, pvTables, type FastModel } from './linear';
import { betterTie, localSearch } from './localSearch';
import { GAIN_TOL, type SingleResult } from './optimizeSingle';
import { simulate, simulateNet, type BaseRun } from './simulate';
import { solveMilp, type Constraint } from './solver/lp';

/**
 * 予算を分けた最適（外部設計書 5.7）。
 *
 * 厳密に解ける場合は混合整数計画で解く。
 * - 期間短縮型（未払利息なし）：返済額はしない場合と同じなので、結果はすべて
 *   「繰上返済の現在価値」の累計で決まる。完済する暦年 Y と、10年要件が切れる年 s を
 *   決めると、利息は凸な折れ線、控除は凹な折れ線になり、整数計画になる。Y と s をすべて試す。
 * - 返済額軽減型（毎月の返済額が空欄）：以後の残高は繰上返済の直後の残高に比例するので、
 *   利息も年末の元金も繰上返済額の一次式になる。
 * どちらも最後に月ごとの計算（simulate）で確かめ、1単位ずつ動かして詰める。
 * それ以外（未払利息が出る・返済額を入れた返済額軽減型）は局所探索で近似する。
 */
export interface BudgetOptions {
  /** 金額の刻み（万円）。既定 1。 */
  readonly unit?: number;
  /** 整数計画の打ち切り時間（ミリ秒、全体で）。既定 DEFAULT_TIMEOUT_MS。 */
  readonly timeoutMs?: number;
}

/**
 * 整数計画の打ち切り時間の既定値。入力から結果まで iPhone 相当で1秒以内（9章）に収めるため。
 * 打ち切ったら局所探索の結果を「近似」として出す。
 */
export const DEFAULT_TIMEOUT_MS = 500;

interface Candidate {
  units: number[];
  gain: number;
}

export function optimizeBudget(
  ctx: Ctx,
  base: BaseRun,
  single: SingleResult,
  fast: FastModel | null,
  opts: BudgetOptions = {},
): OptimizedPlan {
  const unit = opts.unit ?? 1;
  const deadline = Date.now() + (opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const input = ctx.input;
  const K = ctx.slotMonths.length;
  const baseNet = base.result.net;

  const evaluate = fast
    ? (units: ReadonlyArray<number>) => baseNet - fast.net(units.map((n) => n * unit))
    : (units: ReadonlyArray<number>) => baseNet - simulateNet(ctx, base, units.map((n) => n * unit));

  let approxReason: ApproxReason | undefined;
  if (base.result.hadUnpaidInterest) approxReason = 'unpaidInterest';
  else if (input.method === 'reduce' && input.monthlyPayment !== null) approxReason = 'paymentCap125';

  let best: Candidate = { units: new Array<number>(K).fill(0), gain: 0 };
  const consider = (cand: Candidate) => {
    if (
      cand.gain > best.gain + GAIN_TOL ||
      (cand.gain > best.gain - GAIN_TOL && betterTie(cand.units, best.units))
    ) {
      best = cand;
    }
  };
  const singleUnits = new Array<number>(K).fill(0);
  if (single.best && single.best.slot < K) {
    singleUnits[single.best.slot] = Math.round(single.best.amount / unit);
    consider({ units: singleUnits, gain: evaluate(singleUnits) });
  }

  const steps = [...new Set([100, 10, 1].map((s) => Math.max(1, Math.round(s / unit))))].sort(
    (a, b) => b - a,
  );

  if (approxReason === undefined && K > 0) {
    // 局所探索で良い暫定解を作ってから、それより良いものだけを整数計画で探す（枝刈りが効く）
    if (fast) {
      for (const s of [singleUnits, greedyEarliest(ctx, unit)]) {
        consider(localSearch(input, s, unit, evaluate, steps, 100));
      }
    }
    const bestNet = baseNet - best.gain;
    const milp =
      input.method === 'shorten'
        ? solveShorten(ctx, base, unit, bestNet, deadline)
        : solveReduce(ctx, base, unit, bestNet, deadline);
    if (milp.timedOut) approxReason = 'solverTimeout';
    if (milp.units) {
      // 浮動小数の誤差と、完済の端数（残りを少し超える金額）を月ごとの計算で詰める
      consider(localSearch(input, milp.units, unit, evaluate, [1], 50));
    }
  }

  if (approxReason === undefined) {
    // 残りを少し超える金額で完済する端数などを、月ごとの計算と同じ評価で詰める
    consider(localSearch(input, best.units, unit, evaluate, [1], 50));
  }

  if (approxReason !== undefined) {
    // 近似：いくつかの出発点から局所探索
    // 近似の局所探索も打ち切り時間を守る（少なくとも各出発点で1回りはする）
    const lsDeadline = Math.max(deadline, Date.now() + 50);
    for (const s of [singleUnits, greedyEarliest(ctx, unit)]) {
      consider(localSearch(input, s, unit, evaluate, steps, 400, lsDeadline));
    }
  }

  const schedule: Schedule = best.gain > GAIN_TOL ? unitsToSchedule(best.units, unit) : [];
  const result = simulate(ctx, schedule, base, { detail: true });
  return {
    schedule,
    result,
    gain: schedule.length ? baseNet - result.net : 0,
    exact: approxReason === undefined,
    ...(approxReason !== undefined ? { approxReason } : {}),
  };
}

/** 予算の許す限り早く返す計画。 */
export function greedyEarliest(ctx: Ctx, unit: number): number[] {
  const { input } = ctx;
  const K = ctx.slotMonths.length;
  const units = new Array<number>(K).fill(0);
  let cum = 0;
  for (let k = 0; k < K; k++) {
    const room = Math.min(input.annualBudget * (k + 1), input.totalBudget) - cum;
    const n = Math.floor(room / unit + 1e-9);
    if (n > 0) {
      units[k] = n;
      cum += n * unit;
    }
  }
  return units;
}

interface MilpOutcome {
  readonly units: number[] | null;
  readonly timedOut: boolean;
}

/**
 * 予算の制約と、手数料の 0/1 変数。目的関数には Σx（繰上返済額）と手数料を入れる。
 * 変数：n_k = 候補 k の金額 / unit（整数）、b_k = 候補 k で返すか（0/1）。
 */
function budgetPart(ctx: Ctx, unit: number, slots: number) {
  const { input } = ctx;
  const constraints: Constraint[] = [];
  const objective: Record<string, number> = {};
  const ints: string[] = [];
  for (let k = 0; k < slots; k++) {
    const cum: Record<string, number> = {};
    for (let j = 0; j <= k; j++) cum[`n${j}`] = unit;
    constraints.push({ terms: cum, op: '<=', rhs: input.annualBudget * (k + 1) });
    ints.push(`n${k}`);
    objective[`n${k}`] = unit;
    const maxUnits = Math.floor(Math.min(input.totalBudget, input.annualBudget * (k + 1)) / unit + 1e-9);
    constraints.push({ terms: { [`n${k}`]: 1 }, op: '<=', rhs: maxUnits });
    if (input.fee > 0) {
      ints.push(`b${k}`);
      objective[`b${k}`] = input.fee;
      constraints.push({ terms: { [`b${k}`]: 1 }, op: '<=', rhs: 1 });
      constraints.push({ terms: { [`n${k}`]: 1, [`b${k}`]: -maxUnits }, op: '<=', rhs: 0 });
    }
  }
  const tot: Record<string, number> = {};
  for (let k = 0; k < slots; k++) tot[`n${k}`] = unit;
  constraints.push({ terms: tot, op: '<=', rhs: input.totalBudget });
  return { constraints, objective, ints };
}

function decode(values: Record<string, number>, slots: number, K: number): number[] {
  const units = new Array<number>(K).fill(0);
  for (let k = 0; k < slots; k++) units[k] = Math.max(0, Math.round(values[`n${k}`] ?? 0));
  return units;
}

/**
 * 期間短縮型。D = 割引係数、P = 返済額の現在価値の累計、S = 返済額の名目の累計、
 * W_k = 候補 k の繰上返済の現在価値、V = 元金 − ΣW とすると
 *   利息 = F(V) + Σx − 元金、F = 完済まで（満期の一括残額を含む）に払う返済額の合計（V の凸な折れ線）
 *   年 y の年末の元金 = (元金 − P[12月 + 1] − Σ_{k≤y} W_k) / D[12月 + 1]
 * 目的関数値 = 実質負担 + 元金。
 * 次の2種類の小問題をすべて解く。
 * - 毎月の返済で Y 年に完済する（Y は暦年、満期を越えて一括残額が残る場合を含む）
 * - 候補 p の繰上返済で完済する（残りより少し多い金額でもよい。実際に充てるのは残りの分 e）
 */
function solveShorten(
  ctx: Ctx,
  base: BaseRun,
  unit: number,
  bestNet: number,
  deadline: number,
): MilpOutcome {
  const { input, M, calYear, slotMonths } = ctx;
  const K = slotMonths.length;
  const B0 = input.balance;
  const ded = input.deduction;
  const dedCap = Math.min(ded.cap * ded.rate, ded.taxLimit);
  const { D, P, S } = pvTables(ctx, base);
  const w = slotMonths.map((t) => unit * D[t]!);

  const yLast = calYear[M - 1]!;
  const firstOf = (Y: number) => (Y > yLast ? M : Math.max(0, 12 * Y - (input.currentMonth - 1)));
  const lastOf = (Y: number) => Math.min(M - 1, 12 * Y + 12 - input.currentMonth);
  const payoffYearOf = (V: number) => {
    for (let j = 0; j < M; j++) if (P[j + 1]! >= V - 1e-12) return calYear[j]!;
    return yLast + 1;
  };
  const greedy = greedyEarliest(ctx, unit);
  const maxWUpTo = (upto: number, filter: (k: number) => boolean = () => true) => {
    let s = 0;
    for (let k = 0; k < Math.min(upto, K); k++) if (filter(k)) s += greedy[k]! * w[k]!;
    return s;
  };
  const yMin = payoffYearOf(Math.max(0, B0 - maxWUpTo(K)));
  const yMax = base.result.lump > 0 ? yLast + 1 : payoffYearOf(B0);

  // 10年要件：完済月がこれ以上なら通算10年以上
  const tth = 119 - input.elapsedMonths;
  const ruleOn = base.tenYearRuleApplies && tth >= 1 && tth <= M;
  const crossable = (k: number) => ruleOn && slotMonths[k]! <= tth - 1;

  // 控除が実際に出る年数（控除率・上限が0なら0）
  const dEff = ded.rate > 0 && dedCap > 0 ? ded.years : 0;
  const vMin = Math.max(0, B0 - maxWUpTo(K));

  let incumbent = bestNet + B0;
  let bestUnits: number[] | null = null;
  let timedOut = false;

  /** 控除（y < dedLimit の年）と10年要件を足し、切れる年 s ごとに解く。 */
  const solveWithDeduction = (
    slots: number,
    dedLimit: number,
    cons: Constraint[],
    obj: Record<string, number>,
    ints: string[],
    constant: number,
  ) => {
    const sumW = (upto: number, filter?: (k: number) => boolean): Record<string, number> => {
      const t: Record<string, number> = {};
      for (let k = 0; k < Math.min(upto, slots); k++) if (!filter || filter(k)) t[`n${k}`] = w[k]!;
      return t;
    };
    const dMax = Math.min(dedLimit, dEff);
    for (let s = dMax; s >= 0 && !timedOut; s--) {
      if (s < dMax) {
        // s 年の繰上返済で10年を切れる場合だけ
        if (!(s < slots && crossable(s))) continue;
        if (B0 - P[tth]! - maxWUpTo(s + 1, crossable) > 0) continue;
      }
      const c2: Constraint[] = [...cons];
      const o2: Record<string, number> = { ...obj };
      if (ruleOn) {
        const t = sumW(s, crossable);
        if (Object.keys(t).length) c2.push({ terms: t, op: '<=', rhs: B0 - P[tth]! - 1e-6 });
      }
      if (ded.rate > 0 && dedCap > 0) {
        for (let y = 0; y < s; y++) {
          const md = decemberOf(ctx, y);
          if (md < 0) continue;
          const coef = ded.rate / D[md + 1]!;
          const t: Record<string, number> = { [`d${y}`]: 1 };
          for (let k = 0; k <= Math.min(y, slots - 1); k++) t[`n${k}`] = coef * w[k]!;
          c2.push({ terms: t, op: '<=', rhs: coef * (B0 - P[md + 1]!) });
          c2.push({ terms: { [`d${y}`]: 1 }, op: '<=', rhs: dedCap });
          o2[`d${y}`] = -1;
        }
      }
      const sol = solveMilp({ objective: o2, constraints: c2, ints, cutoff: incumbent, deadline, constant });
      if (sol.timedOut) timedOut = true;
      if (sol.feasible && sol.objective < incumbent) {
        incumbent = sol.objective;
        bestUnits = decode(sol.values, slots, K);
      }
    }
  };

  // 控除の年の間に毎月の返済で完済する：完済する暦年 Y ごと
  const buildY = (Y: number, merged: boolean) => {
    const slots = merged ? K : Math.min(K, Y > yLast ? K : Y + 1);
    const part = budgetPart(ctx, unit, slots);
    const all: Record<string, number> = {};
    for (let k = 0; k < slots; k++) all[`n${k}`] = w[k]!;
    const cons: Constraint[] = [...part.constraints];
    const first = firstOf(Y);
    // Y 年より前に完済しない（Y 年1月の繰上返済も残りを超えない）
    cons.push({ terms: all, op: '<=', rhs: B0 - P[first]! });
    // Y 年のうちに完済する（まとめた場合は上限なし）
    if (!merged && Y <= yLast) cons.push({ terms: all, op: '>=', rhs: B0 - P[lastOf(Y) + 1]! });
    // 利息の折れ線
    let pieces = 0;
    const piece = (slope: number, rhs: number) => {
      const t: Record<string, number> = { z: 1 };
      for (let k = 0; k < slots; k++) t[`n${k}`] = slope * w[k]!;
      cons.push({ terms: t, op: '>=', rhs });
      pieces++;
    };
    const lastMonth = merged ? M - 1 : Math.min(lastOf(Y), M - 1);
    for (let j = first; j <= lastMonth; j++) {
      if (!(P[j + 1]! > P[j]!)) continue;
      if (merged && (P[j + 1]! < vMin - 1e-9 || P[j]! > B0 + 1e-9)) continue; // 届かない範囲
      piece(1 / D[j + 1]!, S[j]! + (B0 - P[j]!) / D[j + 1]!);
    }
    if (Y > yLast || (merged && B0 > P[M]! + 1e-12)) piece(1 / D[M]!, S[M]! + (B0 - P[M]!) / D[M]!);
    if (pieces === 0) return;
    solveWithDeduction(slots, Y, cons, { ...part.objective, z: 1 }, part.ints, 0);
  };
  for (let Y = yMin; Y <= Math.min(yMax, dEff - 1) && !timedOut; Y++) buildY(Y, false);
  // 控除が終わってから完済する（満期の一括残額を含む）：控除の条件が同じで、
  // 利息は V の凸な折れ線なので、1つの問題にまとめる
  const yLow = Math.max(yMin, dEff);
  if (yLow <= yMax && !timedOut) buildY(yLow, true);

  // 候補 p の繰上返済で完済する
  for (let p = 0; p < K && !timedOut; p++) {
    const t = slotMonths[p]!;
    const need = B0 - P[t]!; // 月 t の月初の元金 × D[t]（繰上返済をしない場合）
    if (need <= 0) break; // しない場合でも完済した後
    const available = Math.min(input.totalBudget, input.annualBudget * (p + 1));
    if ((need - maxWUpTo(p)) / D[t]! > available + 1e-9) continue; // 予算が届かない
    const part = budgetPart(ctx, unit, p + 1);
    const cons: Constraint[] = [...part.constraints];
    const obj: Record<string, number> = { ...part.objective, [`n${p}`]: 0, e: 1 };
    cons.push({ terms: { e: 1, [`n${p}`]: -unit }, op: '<=', rhs: 0 });
    const eq: Record<string, number> = { e: D[t]! };
    for (let k = 0; k < p; k++) eq[`n${k}`] = w[k]!;
    cons.push({ terms: eq, op: '<=', rhs: need });
    cons.push({ terms: eq, op: '>=', rhs: need });
    solveWithDeduction(p + 1, p, cons, obj, part.ints, S[t]!);
  }
  return { units: bestUnits, timedOut };
}

/**
 * 返済額軽減型（毎月の返済額が空欄）。しない場合の月初の元金を b_m とすると、
 * 繰上返済後の元金は b_m × (1 − Σ_{t_k ≤ m} x_k / b_{t_k}) になる。
 * 目的関数値 = 実質負担 − しない場合の利息。
 * 完済しない場合と、候補 p の繰上返済で完済する場合（残りより少し多い金額でもよい）を解く。
 */
function solveReduce(
  ctx: Ctx,
  base: BaseRun,
  unit: number,
  bestNet: number,
  deadline: number,
): MilpOutcome {
  const { input, M, slotMonths } = ctx;
  const K = slotMonths.length;
  const ded = input.deduction;
  const dedCap = Math.min(ded.cap * ded.rate, ded.taxLimit);

  const tail = new Float64Array(M + 1);
  for (let m = M - 1; m >= 0; m--) tail[m] = tail[m + 1]! + base.interest[m]!;
  const b = slotMonths.map((t) => base.balStart[t]!);
  const g = b.map((x) => unit / x);
  const greedy = greedyEarliest(ctx, unit);

  let incumbent = bestNet - base.result.interest;
  let bestUnits: number[] | null = null;
  let timedOut = false;

  const solve = (slots: number, payoff: number | null) => {
    const part = budgetPart(ctx, unit, slots);
    const cons: Constraint[] = [...part.constraints];
    const obj: Record<string, number> = { ...part.objective };
    const sigma: Record<string, number> = {};
    const nPrepay = payoff === null ? slots : payoff;
    for (let k = 0; k < slots; k++) {
      // 返済額軽減型の利息に Σx は入らないので、budgetPart の unit を置き換える
      obj[`n${k}`] = k < nPrepay ? -g[k]! * tail[slotMonths[k]!]! : 0;
      if (k < nPrepay) sigma[`n${k}`] = g[k]!;
    }
    if (payoff === null) {
      cons.push({ terms: sigma, op: '<=', rhs: 1 });
    } else {
      const tp = slotMonths[payoff]!;
      obj['e'] = -tail[tp]! / b[payoff]!;
      cons.push({ terms: { e: 1, [`n${payoff}`]: -unit }, op: '<=', rhs: 0 });
      const eq = { ...sigma, e: 1 / b[payoff]! };
      cons.push({ terms: eq, op: '<=', rhs: 1 });
      cons.push({ terms: eq, op: '>=', rhs: 1 });
    }
    if (ded.rate > 0 && dedCap > 0) {
      for (let y = 0; y < ded.years; y++) {
        const md = decemberOf(ctx, y);
        if (md < 0) continue;
        if (payoff !== null && md >= slotMonths[payoff]!) break; // 完済後
        const lb = base.balEnd[md]!;
        const t: Record<string, number> = { [`d${y}`]: 1 };
        for (let k = 0; k < nPrepay && slotMonths[k]! <= md; k++) t[`n${k}`] = ded.rate * lb * g[k]!;
        cons.push({ terms: t, op: '<=', rhs: ded.rate * lb });
        cons.push({ terms: { [`d${y}`]: 1 }, op: '<=', rhs: dedCap });
        obj[`d${y}`] = -1;
      }
    }
    const sol = solveMilp({ objective: obj, constraints: cons, ints: part.ints, cutoff: incumbent, deadline });
    if (sol.timedOut) timedOut = true;
    if (sol.feasible && sol.objective < incumbent) {
      incumbent = sol.objective;
      bestUnits = decode(sol.values, slots, K);
    }
  };

  solve(K, null);
  for (let p = 0; p < K && !timedOut; p++) {
    let sigmaMin = 1;
    for (let k = 0; k < p; k++) sigmaMin -= greedy[k]! * g[k]!;
    const available = Math.min(input.totalBudget, input.annualBudget * (p + 1));
    if (b[p]! * Math.max(0, sigmaMin) > available + 1e-9) continue; // 予算が届かない
    solve(p + 1, p);
  }
  return { units: bestUnits, timedOut };
}
