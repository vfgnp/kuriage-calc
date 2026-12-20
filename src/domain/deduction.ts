// 住宅ローン控除の「満額ライン」。控除は 年末残高（上限まで）× 控除率 で、1年に引ける税額の上限で頭打ちになる。
import type { DeductionInput } from './types';

/** 1年にもらえる控除の満額（万円）。 */
export function fullDeductionAmount(d: DeductionInput): number {
  return Math.max(0, Math.min(d.cap * d.rate, d.taxLimit));
}

/**
 * 控除を満額もらえる年末残高の下限（万円）。年末の残高がこれ以上なら、繰上返済しても控除は減らない。
 * 借入限度額と、税額の上限 ÷ 控除率 の小さい方。控除がないときは null。
 */
export function fullDeductionBalance(d: DeductionInput): number | null {
  if (d.rate <= 0 || d.years <= 0 || d.cap <= 0 || d.taxLimit <= 0) return null;
  return Math.min(d.cap, d.taxLimit / d.rate);
}

/** 満額ラインを決めているのはどちらか。'cap' = 借入限度額、'tax' = 税額の上限。 */
export function fullDeductionBy(d: DeductionInput): 'cap' | 'tax' {
  return d.taxLimit / d.rate < d.cap ? 'tax' : 'cap';
}
