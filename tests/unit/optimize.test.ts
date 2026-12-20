import * as fc from 'fast-check';
import { unitsToSchedule } from '../../src/calc/budget';
import { buildCtx } from '../../src/calc/context';
import { buildFastModel, isExactCase } from '../../src/calc/linear';
import { optimizeBudget } from '../../src/calc/optimizeBudget';
import { optimizeSingle } from '../../src/calc/optimizeSingle';
import { simulate, simulateBase } from '../../src/calc/simulate';
import { allPlans, smallInput } from '../arb';
import { input } from '../helpers';

const UNIT = 10;

function setup(i: ReturnType<typeof input>) {
  const ctx = buildCtx(i);
  const base = simulateBase(ctx);
  const fast = buildFastModel(ctx, base);
  const single = optimizeSingle(ctx, base, fast, UNIT);
  return { ctx, base, fast, single };
}

describe('速い評価（linear.ts）は月ごとの計算と同じ値になる', () => {
  it('厳密に解ける条件で、任意の計画の実質負担が一致する', async () => {
    await fc.assert(
      fc.property(smallInput(), fc.array(fc.integer({ min: 0, max: 900 }), { minLength: 6, maxLength: 6 }), (i, amts) => {
        const ctx = buildCtx(i);
        const base = simulateBase(ctx);
        const fast = buildFastModel(ctx, base);
        fc.pre(fast !== null);
        const K = ctx.slotMonths.length;
        const a = amts.slice(0, K).map((x) => (x % 3 === 0 ? 0 : x));
        const sched = a.map((amount, slot) => ({ slot, amount })).filter((p) => p.amount > 0);
        const res = simulate(ctx, sched, base);
        expect(Math.abs(fast!.net(a) - res.net)).toBeLessThan(1e-6);
      }),
      { numRuns: 1500 },
    );
  });
});

describe('予算を分けた最適', () => {
  it('T1：小さな条件で、全通りを計算した最良と一致する（厳密な条件）', async () => {
    await fc.assert(
      fc.property(smallInput(), (i) => {
        const { ctx, base, fast, single } = setup(i);
        fc.pre(isExactCase(ctx, base));
        const K = ctx.slotMonths.length;
        let bestGain = 0;
        for (const units of allPlans(i, K, UNIT)) {
          const net = simulate(ctx, unitsToSchedule(units, UNIT), base).net;
          bestGain = Math.max(bestGain, base.result.net - net);
        }
        const plan = optimizeBudget(ctx, base, single, fast, { unit: UNIT, timeoutMs: 20000 });
        expect(plan.exact).toBe(true);
        expect(plan.gain).toBeGreaterThan(bestGain - 1e-6);
        expect(plan.gain).toBeLessThan(bestGain + 1e-6);
      }),
      { numRuns: 300 },
    );
  });

  it('T1（返済額を入れた場合）：期間短縮型は全通りと一致、近似の条件でも全通りの最良を超えない', async () => {
    let approxRuns = 0;
    let approxHits = 0;
    await fc.assert(
      fc.property(smallInput({ fixedPayment: true }), (i) => {
        const { ctx, base, fast, single } = setup(i);
        const K = ctx.slotMonths.length;
        let bestGain = 0;
        for (const units of allPlans(i, K, UNIT)) {
          const net = simulate(ctx, unitsToSchedule(units, UNIT), base).net;
          bestGain = Math.max(bestGain, base.result.net - net);
        }
        const plan = optimizeBudget(ctx, base, single, fast, { unit: UNIT, timeoutMs: 20000 });
        expect(plan.gain).toBeLessThan(bestGain + 1e-6);
        expect(plan.gain).toBeGreaterThanOrEqual(0);
        if (isExactCase(ctx, base)) {
          expect(plan.exact).toBe(true);
          expect(plan.gain).toBeGreaterThan(bestGain - 1e-6);
        } else {
          expect(plan.exact).toBe(false);
          approxRuns++;
          if (plan.gain > bestGain - 1e-6) approxHits++;
        }
      }),
      { numRuns: 300 },
    );
    // 近似でも、小さな条件ではほとんど最良に届く（目安：9割以上）
    if (approxRuns > 20) expect(approxHits / approxRuns).toBeGreaterThan(0.9);
  });

  it('T2：予算を分けた最適 ≥ 1回だけの最適 ≥ 0', async () => {
    await fc.assert(
      fc.property(smallInput({ fixedPayment: false }), fc.boolean(), (i0, fixed) => {
        const i = fixed ? { ...i0, monthlyPayment: 10 } : i0;
        const { ctx, base, fast, single } = setup(i);
        const plan = optimizeBudget(ctx, base, single, fast, { unit: UNIT });
        const singleGain = single.best?.gain ?? 0;
        expect(singleGain).toBeGreaterThanOrEqual(0);
        expect(plan.gain).toBeGreaterThan(singleGain - 1e-6);
      }),
      { numRuns: 300 },
    );
  });

  it('T3：手数料が大きいほど回数は増えない', async () => {
    await fc.assert(
      fc.property(smallInput(), (i0) => {
        let prev = Infinity;
        for (const fee of [0, 1, 5, 20, 100]) {
          const i = { ...i0, fee };
          const { ctx, base, fast, single } = setup(i);
          const plan = optimizeBudget(ctx, base, single, fast, { unit: UNIT });
          const count = plan.schedule.length;
          expect(count).toBeLessThanOrEqual(prev);
          prev = count;
        }
      }),
      { numRuns: 80 },
    );
  });

  it('T3：手数料があっても、まとめて返すと得な時期を取りこぼさない', () => {
    // 金利が控除率よりずっと高い → 手数料が高くても今すぐまとめて返すのが得
    const i = input({ rates: [{ fromYear: 0, annualRate: 0.03 }], fee: 20, annualBudget: 100, totalBudget: 300 });
    const { ctx, base, fast, single } = setup(i);
    const plan = optimizeBudget(ctx, base, single, fast);
    expect(plan.schedule.length).toBeGreaterThan(0);
    expect(plan.gain).toBeGreaterThan(0);
    expect(plan.gain).toBeGreaterThanOrEqual((single.best?.gain ?? 0) - 1e-6);
  });

  it('T4：繰り越し — 毎年100万円なら k 番目に1回で 100×(k+1) 万円まで、それを超えない', () => {
    const i = input({ rates: [{ fromYear: 0, annualRate: 0.03 }], annualBudget: 100, totalBudget: 10000 });
    const ctx = buildCtx(i);
    const base = simulateBase(ctx);
    const fast = buildFastModel(ctx, base);
    const single = optimizeSingle(ctx, base, fast);
    for (const s of single.bySlot) expect(s.amount).toBeLessThanOrEqual(100 * (s.slot + 1));
    // 金利が高いので、各候補とも上限いっぱいが最良
    for (const s of single.bySlot.slice(0, 5)) expect(s.amount).toBe(100 * (s.slot + 1));
    const plan = optimizeBudget(ctx, base, single, fast);
    let cum = 0;
    for (const p of plan.schedule) {
      cum += p.amount;
      expect(cum).toBeLessThanOrEqual(100 * (p.slot + 1) + 1e-9);
    }
  });

  it('既定値：予算を分けた最適も「今すぐ300万円」、≈168万円', () => {
    const i = input();
    const ctx = buildCtx(i);
    const base = simulateBase(ctx);
    const fast = buildFastModel(ctx, base);
    const single = optimizeSingle(ctx, base, fast);
    const plan = optimizeBudget(ctx, base, single, fast);
    expect(plan.schedule).toEqual([{ slot: 0, amount: 300 }]);
    expect(plan.gain).toBeCloseTo(168.46, 1);
    expect(plan.exact).toBe(true);
  });
});
