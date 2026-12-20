import * as fc from 'fast-check';
import { buildCtx } from '../../src/calc/context';
import { simulate, simulateBase, simulateNet } from '../../src/calc/simulate';
import { smallInput } from '../arb';

describe('月ごとの計算', () => {
  it('速い版（simulateNet）は simulate と同じ実質負担を返す（返済額あり・未払利息を含む）', async () => {
    await fc.assert(
      fc.property(
        smallInput({ fixedPayment: true }),
        fc.boolean(),
        fc.array(fc.integer({ min: 0, max: 900 }), { minLength: 6, maxLength: 6 }),
        (i0, blank, amts) => {
          const i = blank ? { ...i0, monthlyPayment: null } : i0;
          const ctx = buildCtx(i);
          const base = simulateBase(ctx);
          const a = amts.slice(0, ctx.slotMonths.length).map((x) => (x % 3 === 0 ? 0 : x));
          const sched = a.map((amount, slot) => ({ slot, amount })).filter((p) => p.amount > 0);
          expect(Math.abs(simulateNet(ctx, base, a) - simulate(ctx, sched, base).net)).toBeLessThan(1e-9);
        },
      ),
      { numRuns: 1500 },
    );
  });

  it('年ごとの明細の合計は、全体の利息・控除・繰上返済と一致する', async () => {
    await fc.assert(
      fc.property(smallInput({ fixedPayment: true }), fc.integer({ min: 0, max: 500 }), (i, amount) => {
        const ctx = buildCtx(i);
        const base = simulateBase(ctx);
        const res = simulate(ctx, [{ slot: 1, amount }], base, { detail: true });
        const sum = (f: (y: (typeof res.years)[number]) => number) => res.years.reduce((s, y) => s + f(y), 0);
        expect(sum((y) => y.interest)).toBeCloseTo(res.interest, 8);
        expect(sum((y) => y.deduction)).toBeCloseTo(res.deduction, 8);
        expect(sum((y) => y.prepayment)).toBeCloseTo(
          res.executed.reduce((s, p) => s + p.amount, 0),
          8,
        );
        // 最後の年末の残り（元金 + 未払利息）が一括の残り。1e-4 万円以下は完済扱いで 0
        const last = res.years[res.years.length - 1]!;
        const left = last.endBalance + last.endUnpaid;
        expect(res.lump).toBeCloseTo(left > 1e-4 ? left : 0, 8);
      }),
      { numRuns: 300 },
    );
  });
});
