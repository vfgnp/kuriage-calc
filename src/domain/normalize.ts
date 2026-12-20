import type { CalcInput, RateRow } from './types';

/**
 * 計算に渡す前の最終整形。画面側の入力チェック（画面設計書 6章）を通った値を前提に、
 * 計算が壊れないことだけを保証する（負の値・並び順・端数）。
 */
export function normalizeInput(input: CalcInput): CalcInput {
  const nonNeg = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);
  const int = (v: number) => Math.round(nonNeg(v));

  const rates: RateRow[] = input.rates
    .filter((r) => Number.isFinite(r.fromYear) && Number.isFinite(r.annualRate))
    .map((r) => ({ fromYear: int(r.fromYear), annualRate: nonNeg(r.annualRate) }))
    .sort((a, b) => a.fromYear - b.fromYear);
  // 同じ年が重なったら後に書いた方を使う
  const dedup: RateRow[] = [];
  for (const r of rates) {
    const last = dedup[dedup.length - 1];
    if (last && last.fromYear === r.fromYear) dedup[dedup.length - 1] = r;
    else dedup.push(r);
  }
  if (dedup.length === 0) dedup.push({ fromYear: 0, annualRate: 0 });

  const month = int(input.currentMonth);
  const pay = input.monthlyPayment;

  return {
    ...input,
    balance: nonNeg(input.balance),
    termMonths: int(input.termMonths),
    monthlyPayment: pay === null || !Number.isFinite(pay) || pay <= 0 ? null : pay,
    nextReviewYears: int(input.nextReviewYears),
    elapsedMonths: int(input.elapsedMonths),
    currentMonth: month >= 1 && month <= 12 ? month : 1,
    rates: dedup,
    annualBudget: int(input.annualBudget),
    totalBudget: int(input.totalBudget),
    fee: nonNeg(input.fee),
    deduction: {
      rate: nonNeg(input.deduction.rate),
      years: int(input.deduction.years),
      cap: nonNeg(input.deduction.cap),
      taxLimit: nonNeg(input.deduction.taxLimit),
    },
  };
}
