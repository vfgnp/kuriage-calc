import * as fc from 'fast-check';
import { buildCtx } from '../../src/calc/context';
import { simulate, simulateBase } from '../../src/calc/simulate';
import type { CalcInput } from '../../src/domain/types';
import { input, toProto } from '../helpers';
import { protoRun, protoSim } from './prototype';

// 今の月 = 1月、10年要件が働かない条件（経過期間を長くする）で、prototype と同じ数字になること。
const arbInput: fc.Arbitrary<CalcInput> = fc
  .record({
    balance: fc.integer({ min: 100, max: 8000 }),
    years: fc.integer({ min: 3, max: 35 }),
    pay: fc.option(fc.integer({ min: 3, max: 40 }), { nil: null }),
    nr: fc.integer({ min: 1, max: 5 }),
    rates: fc.array(
      fc.record({ fromYear: fc.integer({ min: 0, max: 30 }), bp: fc.integer({ min: 0, max: 600 }) }),
      { minLength: 1, maxLength: 4 },
    ),
    method: fc.constantFrom('shorten' as const, 'reduce' as const),
    fee: fc.integer({ min: 0, max: 5 }),
    dedRate: fc.integer({ min: 0, max: 10 }),
    dedYears: fc.integer({ min: 0, max: 13 }),
    cap: fc.integer({ min: 0, max: 5000 }),
    lim: fc.integer({ min: 0, max: 40 }),
  })
  .map((v) => {
    const rates = [...v.rates]
      .sort((a, b) => a.fromYear - b.fromYear)
      .filter((r, i, arr) => i === 0 || arr[i - 1]!.fromYear !== r.fromYear)
      .map((r) => ({ fromYear: r.fromYear, annualRate: r.bp / 10000 }));
    return input({
      balance: v.balance,
      termMonths: v.years * 12,
      monthlyPayment: v.pay,
      nextReviewYears: v.nr,
      elapsedMonths: 240,
      currentMonth: 1,
      rates,
      method: v.method,
      fee: v.fee,
      deduction: { rate: v.dedRate / 1000, years: v.dedYears, cap: v.cap, taxLimit: v.lim },
    });
  });

const close = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));

describe('prototype との一致（今の月 = 1月）', () => {
  it('既定値：しない場合の実質負担 ≈ 758万円、今すぐ300万円で ≈ 168万円得', () => {
    const i = input();
    const ctx = buildCtx(i);
    const base = simulateBase(ctx);
    expect(base.result.net).toBeCloseTo(758.1, 1);
    const plan = simulate(ctx, [{ slot: 0, amount: 300 }], base);
    expect(base.result.net - plan.net).toBeCloseTo(168.5, 1);
    const proto = protoRun(toProto(i, 300));
    expect(proto.best.t).toBe(0);
    expect(close(base.result.net, proto.base.net)).toBe(true);
  });

  it('しない場合・1回だけ（各年）の利息・控除・実質負担・一括残額が一致する', async () => {
    await fc.assert(
      fc.property(arbInput, fc.integer({ min: 1, max: 2000 }), fc.nat(40), (i, pre, tRaw) => {
        const ctx = buildCtx(i);
        const base = simulateBase(ctx);
        const p = toProto(i, pre);
        const pb = protoSim(p, -1, true);
        expect(close(base.result.interest, pb.int)).toBe(true);
        expect(close(base.result.deduction, pb.ded)).toBe(true);
        expect(close(base.result.lump, pb.lump > 1e-4 ? pb.lump : 0)).toBe(true);

        const t = tRaw % ctx.slotMonths.length;
        // prototype は完済後でも手数料を数えるので、しない場合でも完済前の年だけ比べる
        fc.pre(base.snapshots[t] !== undefined);
        const ps = protoSim({ ...p, bp: pb.pays }, t, false);
        const res = simulate(ctx, [{ slot: t, amount: pre }], base);
        expect(close(res.interest, ps.int)).toBe(true);
        expect(close(res.deduction, ps.ded)).toBe(true);
        expect(close(res.net, ps.net)).toBe(true);
        expect(close(res.lump, ps.lump > 1e-4 ? ps.lump : 0)).toBe(true);
      }),
      { numRuns: 400 },
    );
  });
});
