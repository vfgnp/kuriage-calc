import { describe, expect, it } from 'vitest';
import { fullDeductionAmount, fullDeductionBalance, fullDeductionBy } from '../../src/domain/deduction';

const d = { rate: 0.007, years: 11, cap: 3000, taxLimit: 30 };

describe('控除の満額ライン', () => {
  it('税額の上限に余裕があれば、借入限度額がライン', () => {
    expect(fullDeductionBalance(d)).toBe(3000);
    expect(fullDeductionAmount(d)).toBeCloseTo(21);
    expect(fullDeductionBy(d)).toBe('cap');
  });

  it('税額の上限が小さければ、上限 ÷ 控除率 がライン', () => {
    const t = { ...d, taxLimit: 14 };
    expect(fullDeductionBalance(t)).toBeCloseTo(2000);
    expect(fullDeductionAmount(t)).toBe(14);
    expect(fullDeductionBy(t)).toBe('tax');
  });

  it('控除がなければラインはない', () => {
    expect(fullDeductionBalance({ ...d, years: 0 })).toBeNull();
    expect(fullDeductionBalance({ ...d, rate: 0 })).toBeNull();
    expect(fullDeductionBalance({ ...d, taxLimit: 0 })).toBeNull();
    expect(fullDeductionAmount({ ...d, rate: 0 })).toBe(0);
  });
});
