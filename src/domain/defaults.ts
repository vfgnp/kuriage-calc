import type { CalcInput } from './types';

/** 既定値（SPEC 3章、外部設計書 4章）。 */
export const DEFAULT_INPUT: CalcInput = {
  balance: 3500,
  termMonths: 33 * 12,
  monthlyPayment: null,
  nextReviewYears: 3,
  elapsedMonths: 2 * 12,
  currentMonth: 1,
  rates: [
    { fromYear: 0, annualRate: 0.01 },
    { fromYear: 2, annualRate: 0.015 },
    { fromYear: 5, annualRate: 0.02 },
    { fromYear: 10, annualRate: 0.015 },
  ],
  annualBudget: 300,
  totalBudget: 300,
  fee: 0,
  method: 'shorten',
  deduction: { rate: 0.007, years: 11, cap: 3000, taxLimit: 30 },
  manualPlan: [],
};
