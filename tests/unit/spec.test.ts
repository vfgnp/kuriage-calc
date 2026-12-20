import * as fc from 'fast-check';
import { calculateAll } from '../../src/calc';
import { buildCtx } from '../../src/calc/context';
import { simulate, simulateBase } from '../../src/calc/simulate';
import { input } from '../helpers';

// SPEC 9章 受け入れ基準のうち計算にかかわるもの
describe('SPEC 9章', () => {
  it('金利がずっと控除率（0.7%）未満で、残高が控除の上限以下 → 控除が終わってから返すのが最適', () => {
    const out = calculateAll(
      input({ balance: 3000, rates: [{ fromYear: 0, annualRate: 0.005 }], annualBudget: 300, totalBudget: 300 }),
    );
    // 控除は今年を含めて11年 → 控除が終わった最初の1月 = 候補 11
    expect(out.single.schedule).toEqual([{ slot: 11, amount: 300 }]);
    expect(out.budget.schedule.every((p) => p.slot >= 11)).toBe(true);
    expect(out.budget.gain).toBeGreaterThan(0);
  });

  it('金利が控除率よりずっと高い → 今すぐが最適', () => {
    const out = calculateAll(input({ rates: [{ fromYear: 0, annualRate: 0.03 }] }));
    expect(out.single.schedule[0]?.slot).toBe(0);
    expect(out.budget.schedule[0]?.slot).toBe(0);
  });

  it('毎月の返済額が利息より少ない → 未払利息が積み上がり、満期に一括の残りとして出る', () => {
    const out = calculateAll(
      input({ monthlyPayment: 2, rates: [{ fromYear: 0, annualRate: 0.03 }], nextReviewYears: 5, termMonths: 60 }),
    );
    expect(out.base.hadUnpaidInterest).toBe(true);
    expect(out.base.lump).toBeGreaterThan(0);
    expect(out.budget.exact).toBe(false);
    expect(out.budget.approxReason).toBe('unpaidInterest');
  });

  it('期間短縮型の利息の減り ≥ 返済額軽減型の利息の減り（同じ繰上返済）', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 500, max: 6000 }),
        fc.integer({ min: 5, max: 35 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 0, max: 400 }),
        fc.integer({ min: 0, max: 400 }),
        fc.integer({ min: 10, max: 1000 }),
        fc.nat(30),
        (bal, yrs, month, r0, r1, amount, slotRaw) => {
          const make = (method: 'shorten' | 'reduce') =>
            buildCtx(
              input({
                balance: bal,
                termMonths: yrs * 12,
                currentMonth: month,
                rates: [
                  { fromYear: 0, annualRate: r0 / 10000 },
                  { fromYear: 3, annualRate: r1 / 10000 },
                ],
                method,
              }),
            );
          const s = make('shorten');
          const r = make('reduce');
          const slot = slotRaw % s.slotMonths.length;
          const bs = simulateBase(s);
          const br = simulateBase(r);
          const plan = [{ slot, amount: amount }];
          const savedS = bs.result.interest - simulate(s, plan, bs).interest;
          const savedR = br.result.interest - simulate(r, plan, br).interest;
          expect(savedS).toBeGreaterThan(savedR - 1e-6);
        },
      ),
      { numRuns: 500 },
    );
  });

  it('既定値で prototype と同じ結果（しない場合 ≈ 758万円、今すぐ300万円で ≈ 168万円）', () => {
    const out = calculateAll(input());
    expect(out.base.net).toBeCloseTo(758.1, 1);
    expect(out.single.schedule).toEqual([{ slot: 0, amount: 300 }]);
    expect(out.single.gain).toBeCloseTo(168.5, 1);
    expect(out.budget.schedule).toEqual([{ slot: 0, amount: 300 }]);
    expect(out.rateExceedsYear).toBe(0);
  });
});
