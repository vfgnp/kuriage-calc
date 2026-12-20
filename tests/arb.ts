import * as fc from 'fast-check';
import type { CalcInput } from '../src/domain/types';
import { input } from './helpers';

/** 全通りを計算できる小さな条件（3〜5年、予算は10万円刻みで数回分）。 */
export function smallInput(opts: { fixedPayment?: boolean } = {}): fc.Arbitrary<CalcInput> {
  return fc
    .record({
      balance: fc.integer({ min: 80, max: 1500 }),
      months: fc.integer({ min: 30, max: 60 }),
      currentMonth: fc.integer({ min: 1, max: 12 }),
      elapsed: fc.integer({ min: 0, max: 150 }),
      r0: fc.integer({ min: 0, max: 400 }),
      r1: fc.integer({ min: 0, max: 400 }),
      r1From: fc.integer({ min: 1, max: 4 }),
      method: fc.constantFrom('shorten' as const, 'reduce' as const),
      fee: fc.constantFrom(0, 0, 1, 3),
      dedRate: fc.constantFrom(0, 7, 10, 30),
      dedYears: fc.integer({ min: 0, max: 5 }),
      cap: fc.integer({ min: 50, max: 1500 }),
      lim: fc.integer({ min: 1, max: 30 }),
      annual: fc.constantFrom(20, 30, 50),
      total: fc.constantFrom(40, 60, 100, 120),
      pay: fc.integer({ min: 2, max: 40 }),
      nr: fc.integer({ min: 1, max: 3 }),
    })
    .map((v) =>
      input({
        balance: v.balance,
        termMonths: v.months,
        currentMonth: v.currentMonth,
        elapsedMonths: v.elapsed,
        rates: [
          { fromYear: 0, annualRate: v.r0 / 10000 },
          { fromYear: v.r1From, annualRate: v.r1 / 10000 },
        ],
        method: v.method,
        fee: v.fee,
        monthlyPayment: opts.fixedPayment ? v.pay : null,
        nextReviewYears: v.nr,
        deduction: { rate: v.dedRate / 1000, years: v.dedYears, cap: v.cap, taxLimit: v.lim },
        annualBudget: v.annual,
        totalBudget: v.total,
      }),
    );
}

/** 予算の条件を満たす、候補ごとの単位数の組をすべて列挙する。 */
export function* allPlans(i: CalcInput, slots: number, unit: number): Generator<number[]> {
  const cur = new Array<number>(slots).fill(0);
  function* rec(k: number, cum: number): Generator<number[]> {
    if (k === slots) {
      yield [...cur];
      return;
    }
    const limit = Math.min(i.annualBudget * (k + 1), i.totalBudget);
    for (let n = 0; cum + n * unit <= limit + 1e-9; n++) {
      cur[k] = n;
      yield* rec(k + 1, cum + n * unit);
    }
    cur[k] = 0;
  }
  yield* rec(0, 0);
}
