import { DEFAULT_INPUT } from '../src/domain/defaults';
import type { CalcInput } from '../src/domain/types';
import type { ProtoParams } from './oracle/prototype';

export function input(over: Partial<CalcInput> = {}): CalcInput {
  return { ...DEFAULT_INPUT, ...over };
}

/** CalcInput → prototype の引数（今の月 = 1月のときだけ意味がある）。 */
export function toProto(i: CalcInput, pre: number): ProtoParams {
  return {
    bal: i.balance,
    yrs: i.termMonths / 12,
    pay: i.monthlyPayment ?? 0,
    nr: i.nextReviewYears,
    rs: i.rates.map((r) => ({ y: r.fromYear, r: r.annualRate * 100 })),
    pre,
    fee: i.fee,
    typ: i.method === 'shorten' ? 's' : 'r',
    dr: i.deduction.rate * 100,
    dy: i.deduction.years,
    cap: i.deduction.cap,
    lim: i.deduction.taxLimit,
  };
}
