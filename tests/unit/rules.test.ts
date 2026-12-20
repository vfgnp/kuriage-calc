import { calculateAll, expandManualPlan, robustness } from '../../src/calc';
import { budgetOverruns } from '../../src/calc/budget';
import { buildCtx, slotMonth } from '../../src/calc/context';
import { simulate, simulateBase } from '../../src/calc/simulate';
import { normalizeInput } from '../../src/domain/normalize';
import { input } from '../helpers';

describe('時間の扱い（外部設計書 5.1・5.2）', () => {
  it('候補 0 は今月、候補 k は k 年目の1月', () => {
    expect(slotMonth(1, 0)).toBe(0);
    expect(slotMonth(1, 1)).toBe(12);
    expect(slotMonth(3, 1)).toBe(10);
    expect(slotMonth(12, 1)).toBe(1);
    const ctx = buildCtx(input({ currentMonth: 10, termMonths: 30 }));
    expect(ctx.slotMonths).toEqual([0, 3, 15, 27]);
    expect(ctx.calMonth[3]).toBe(1);
  });

  it('T5：今が12月なら、今年の控除は今月末の元金で計算する', () => {
    const i = input({ currentMonth: 12 });
    const ctx = buildCtx(i);
    const base = simulateBase(ctx, { detail: true });
    const y0 = base.result.years[0]!;
    expect(y0.calendarYear).toBe(0);
    // m = 0（12月）の返済後の元金
    const expected = Math.min(Math.min(base.balEnd[0]!, 3000) * 0.007, 30);
    expect(y0.deduction).toBeCloseTo(expected, 10);
    // 今すぐ返すと、今年の控除にすぐ響く
    const plan = simulate(ctx, [{ slot: 0, amount: 1000 }], base, { detail: true });
    expect(plan.years[0]!.deduction).toBeLessThan(y0.deduction);
  });
});

describe('T6：10年要件', () => {
  const short = input({
    balance: 1500,
    termMonths: 150,
    elapsedMonths: 0,
    annualBudget: 600,
    totalBudget: 600,
    rates: [{ fromYear: 0, annualRate: 0.004 }],
  });

  it('期間短縮で通算120か月未満になると、その年から控除が0になる', () => {
    const ctx = buildCtx(short);
    const base = simulateBase(ctx);
    expect(base.tenYearRuleApplies).toBe(true);
    const res = simulate(ctx, [{ slot: 0, amount: 600 }], base, { detail: true });
    expect(res.payoffMonths).toBeLessThan(120);
    expect(res.deductionStopYear).toBe(0);
    expect(res.deduction).toBe(0);
    expect(res.years[0]!.deductionStopped).toBe(true);
  });

  it('120か月以上残るなら控除は続く', () => {
    const ctx = buildCtx(short);
    const base = simulateBase(ctx);
    const res = simulate(ctx, [{ slot: 0, amount: 100 }], base);
    expect(res.payoffMonths).toBeGreaterThanOrEqual(120);
    expect(res.deductionStopYear).toBeNull();
    expect(res.deduction).toBeGreaterThan(0);
  });

  it('返済額軽減型では起きない', () => {
    const ctx = buildCtx({ ...short, method: 'reduce' });
    const base = simulateBase(ctx);
    const res = simulate(ctx, [{ slot: 0, amount: 600 }], base);
    expect(res.deductionStopYear).toBeNull();
    expect(res.deduction).toBeGreaterThan(0);
  });

  it('しない場合の返済期間が最初から10年未満なら判定しない', () => {
    const ctx = buildCtx({ ...short, termMonths: 100 });
    const base = simulateBase(ctx);
    expect(base.tenYearRuleApplies).toBe(false);
    const res = simulate(ctx, [{ slot: 0, amount: 600 }], base);
    expect(res.deductionStopYear).toBeNull();
  });
});

describe('T7：近似の表示', () => {
  it('厳密に解ける条件では近似にならない', () => {
    expect(calculateAll(input()).budget.exact).toBe(true);
    expect(calculateAll(input({ method: 'reduce' })).budget.exact).toBe(true);
    expect(calculateAll(input({ monthlyPayment: 11 })).budget.exact).toBe(true); // 期間短縮型・5年ルール
  });
  it('返済額を入れた返済額軽減型・未払利息が出る条件では近似', () => {
    const a = calculateAll(input({ method: 'reduce', monthlyPayment: 11 }));
    expect(a.budget.exact).toBe(false);
    expect(a.budget.approxReason).toBe('paymentCap125');
    const b = calculateAll(input({ monthlyPayment: 3 }));
    expect(b.base.hadUnpaidInterest).toBe(true);
    expect(b.budget.approxReason).toBe('unpaidInterest');
  });
});

describe('T8：答えが変わる金利の幅', () => {
  it('幅の前後で、実際に「1回だけの最適」の時期が変わる', () => {
    const i = input();
    const out = calculateAll(i);
    const rb = robustness(i, out.budget.schedule);
    const shift = rb.down.singleSlotChanges;
    expect(shift).not.toBeNull();
    const slotAt = (s: number) =>
      calculateAll({ ...i, rates: i.rates.map((r) => ({ ...r, annualRate: Math.max(0, r.annualRate + s) })) })
        .single.schedule[0]?.slot ?? null;
    const before = slotAt(shift! + 0.0005);
    const after = slotAt(shift!);
    expect(before).toBe(out.single.schedule[0]!.slot);
    expect(after).not.toBe(before);
  });
});

describe('自分で組んだ計画と予算', () => {
  it('1回・毎年の行を候補ごとにまとめる', () => {
    expect(
      expandManualPlan([
        { kind: 'once', slot: 0, amount: 100 },
        { kind: 'yearly', startSlot: 0, years: 3, amount: 50 },
      ]),
    ).toEqual([
      { slot: 0, amount: 150 },
      { slot: 1, amount: 50 },
      { slot: 2, amount: 50 },
    ]);
  });

  it('予算の超過を候補ごとに示す（繰り越し込み・総額）', () => {
    const i = input({ annualBudget: 100, totalBudget: 250 });
    expect(budgetOverruns(i, [{ slot: 1, amount: 200 }])).toEqual([]);
    expect(budgetOverruns(i, [{ slot: 0, amount: 150 }])).toEqual([{ slot: 0, exceed: 50, kind: 'annual' }]);
    expect(budgetOverruns(i, [{ slot: 2, amount: 300 }])).toEqual([{ slot: 2, exceed: 50, kind: 'total' }]);
  });

  it('完済後の分は計算に含めず、skippedSlots に出す', () => {
    const out = calculateAll(
      input({ balance: 300, termMonths: 60, manualPlan: [{ kind: 'yearly', startSlot: 0, years: 5, amount: 100 }] }),
    );
    expect(out.manual).not.toBeNull();
    expect(out.manual!.skippedSlots.length).toBeGreaterThan(0);
  });
});

describe('入力の整形', () => {
  it('金利を年の順に並べ、同じ年は後のものを使う。空なら 0%', () => {
    const n = normalizeInput(
      input({
        rates: [
          { fromYear: 5, annualRate: 0.02 },
          { fromYear: 0, annualRate: 0.01 },
          { fromYear: 5, annualRate: 0.03 },
        ],
      }),
    );
    expect(n.rates).toEqual([
      { fromYear: 0, annualRate: 0.01 },
      { fromYear: 5, annualRate: 0.03 },
    ]);
    expect(normalizeInput(input({ rates: [] })).rates).toEqual([{ fromYear: 0, annualRate: 0 }]);
  });
});
