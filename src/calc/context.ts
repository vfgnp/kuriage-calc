import type { CalcInput } from '../domain/types';

/** 残高がこれ以下なら完済とみなす（万円）。 */
export const EPS = 1e-4;

/** 繰上返済の候補のうち「1回だけの最適」で調べる最後の番号。 */
export const SINGLE_MAX_SLOT = 25;

/**
 * 月の番号 m（0 = 今月）まわりの対応表。外部設計書 5.1・5.2。
 * - 相対年 y = floor(m / 12)：金利の年と返済額の見直しに使う
 * - 暦年 = 今年を 0 とした年：控除と予算に使う
 * - 候補 k：0 = 今すぐ（m = 0）、k ≥ 1 = k 年目の1月
 */
export interface Ctx {
  readonly input: CalcInput;
  readonly M: number;
  /** 月ごとの月利。 */
  readonly r: Float64Array;
  /** 月ごとの年利（表示用）。 */
  readonly annualRate: Float64Array;
  /** 月ごとの暦年（今年 = 0）。 */
  readonly calYear: Int32Array;
  /** 月ごとの暦の月（1〜12）。 */
  readonly calMonth: Int32Array;
  /** 候補 k の月。満期より前の候補だけ。 */
  readonly slotMonths: ReadonlyArray<number>;
  /** 月 → 候補の番号（候補でなければ -1）。 */
  readonly slotAt: Int32Array;
  /** 控除の対象になる最後の暦年 + 1。 */
  readonly deductionYears: number;
}

export function rateForYear(input: CalcInput, y: number): number {
  const rows = input.rates;
  let rate = rows[0]?.annualRate ?? 0;
  for (const row of rows) if (row.fromYear <= y) rate = row.annualRate;
  return rate;
}

/** 候補 k の月。今月が1月なら k 年目の1月 = 12k。 */
export function slotMonth(currentMonth: number, k: number): number {
  return k === 0 ? 0 : 12 * k - (currentMonth - 1);
}

export function buildCtx(input: CalcInput, rateShift = 0): Ctx {
  const M = input.termMonths;
  const c = input.currentMonth;
  const r = new Float64Array(M);
  const annualRate = new Float64Array(M);
  const calYear = new Int32Array(M);
  const calMonth = new Int32Array(M);
  const slotAt = new Int32Array(M).fill(-1);
  for (let m = 0; m < M; m++) {
    const a = Math.max(0, rateForYear(input, Math.floor(m / 12)) + rateShift);
    annualRate[m] = a;
    r[m] = a / 12;
    calYear[m] = Math.floor((c - 1 + m) / 12);
    calMonth[m] = ((c - 1 + m) % 12) + 1;
  }
  const slotMonths: number[] = [];
  for (let k = 0; ; k++) {
    const sm = slotMonth(c, k);
    if (sm >= M) break;
    slotMonths.push(sm);
    slotAt[sm] = k;
  }
  return {
    input,
    M,
    r,
    annualRate,
    calYear,
    calMonth,
    slotMonths,
    slotAt,
    deductionYears: input.deduction.years,
  };
}

/** 元利均等の毎月返済額。 */
export function annuity(balance: number, monthlyRate: number, months: number): number {
  if (months <= 0) return balance;
  if (monthlyRate === 0) return balance / months;
  return (balance * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months));
}

/** 候補 k までに使える額の上限（繰り越し込み）。 */
export function budgetLimitAt(input: CalcInput, k: number): number {
  return Math.min(input.totalBudget, input.annualBudget * (k + 1));
}
