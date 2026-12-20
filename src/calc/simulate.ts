import type { Prepayment, Schedule, SimResult, YearRow } from '../domain/types';
import { annuity, EPS, type Ctx } from './context';

/** 月初（その月の繰上返済の前）の状態。途中から計算を再開するのに使う。 */
export interface Snapshot {
  readonly m: number;
  readonly bal: number;
  readonly un: number;
  readonly pay: number;
  readonly interest: number;
  readonly deduction: number;
  readonly hadUnpaid: boolean;
}

/** 繰上返済をしない場合の計算結果と、月ごとの記録。 */
export interface BaseRun {
  readonly result: SimResult;
  /** 月ごとの返済額（期間短縮型はこれをそのまま使う）。 */
  readonly pays: Float64Array;
  /** 月初の元金。 */
  readonly balStart: Float64Array;
  /** 月ごとの利息。 */
  readonly interest: Float64Array;
  /** その月の返済後の元金。 */
  readonly balEnd: Float64Array;
  /** 候補 k の月の月初の状態。 */
  readonly snapshots: ReadonlyArray<Snapshot>;
  /** 10年要件を判定するか（しない場合の返済期間が10年以上）。 */
  readonly tenYearRuleApplies: boolean;
}

export interface SimOptions {
  /** 年ごとの明細を作る。 */
  readonly detail?: boolean;
  /** この状態から計算を始める（しない場合と同じ状態であること）。 */
  readonly from?: Snapshot;
}

interface YearAcc {
  calendarYear: number;
  rateFirst: number;
  rateLast: number;
  paymentFirst: number;
  paymentLast: number;
  interest: number;
  principal: number;
  prepayment: number;
  endBalance: number;
  endUnpaid: number;
  deduction: number;
  deductionStopped: boolean;
}

/** 繰上返済をしない場合を計算する。 */
export function simulateBase(ctx: Ctx, opts: { detail?: boolean } = {}): BaseRun {
  const M = ctx.M;
  const rec = {
    pays: new Float64Array(M),
    balStart: new Float64Array(M),
    interest: new Float64Array(M),
    balEnd: new Float64Array(M),
    snapshots: [] as Snapshot[],
  };
  const result = run(ctx, [], null, opts.detail ?? false, undefined, rec);
  const tenYearRuleApplies = ctx.input.elapsedMonths + result.payoffMonths >= 120;
  return { result, ...rec, tenYearRuleApplies };
}

/** 繰上返済の計画どおりに返した場合を計算する。 */
export function simulate(
  ctx: Ctx,
  schedule: Schedule,
  base: BaseRun,
  opts: SimOptions = {},
): SimResult {
  return run(ctx, schedule, base, opts.detail ?? false, opts.from, null);
}

interface Recorder {
  pays: Float64Array;
  balStart: Float64Array;
  interest: Float64Array;
  balEnd: Float64Array;
  snapshots: Snapshot[];
}

function run(
  ctx: Ctx,
  schedule: Schedule,
  base: BaseRun | null,
  detail: boolean,
  from: Snapshot | undefined,
  rec: Recorder | null,
): SimResult {
  const { input, M, r, calYear, calMonth, slotAt } = ctx;
  const reduce = base === null || input.method === 'reduce';
  const fixedPay = input.monthlyPayment;
  const nr = input.nextReviewYears;
  const ded = input.deduction;
  const tenYear = base !== null && input.method === 'shorten' && base.tenYearRuleApplies;

  // 候補 k → 金額
  const plan = new Map<number, number>();
  for (const p of schedule) {
    if (p.amount > 0) plan.set(p.slot, (plan.get(p.slot) ?? 0) + p.amount);
  }

  let m0 = 0;
  let bal = input.balance;
  let un = 0;
  let pay = 0;
  let interest = 0;
  let deduction = 0;
  let hadUnpaid = false;
  if (from) {
    m0 = from.m;
    bal = from.bal;
    un = from.un;
    pay = from.pay;
    interest = from.interest;
    deduction = from.deduction;
    hadUnpaid = from.hadUnpaid;
  }
  let fees = 0;
  let stopYear: number | null = null;
  const executed: Prepayment[] = [];
  const years: YearRow[] = [];
  let acc: YearAcc | null = null;

  let m = m0;
  for (; m < M && bal + un > EPS; m++) {
    const y = Math.floor(m / 12);
    const rm = r[m]!;
    const k = slotAt[m]!;

    if (rec && k >= 0) {
      rec.snapshots[k] = { m, bal, un, pay, interest, deduction, hadUnpaid };
    }

    // 1. 繰上返済（その月の返済の前）。未払利息 → 元金の順に充て、残りを超えない
    let prepaid = 0;
    if (k >= 0) {
      const want = plan.get(k) ?? 0;
      if (want > 0) {
        prepaid = Math.min(want, bal + un);
        const toUn = Math.min(prepaid, un);
        un -= toUn;
        bal = Math.max(0, bal - (prepaid - toUn));
        executed.push({ slot: k, amount: prepaid });
        fees += input.fee;
        if (tenYear && stopYear === null) {
          const total = input.elapsedMonths + payoffMonthsFrom(ctx, base!, m, bal, un);
          if (total < 120) stopYear = calYear[m]!;
        }
      }
    }

    // 2. その月の返済額
    if (reduce) {
      if (m % 12 === 0) {
        if (fixedPay === null) pay = annuity(bal, rm, M - m);
        else if (m === 0) pay = fixedPay;
        else if (y >= nr && (y - nr) % 5 === 0) pay = Math.min(annuity(bal, rm, M - m), pay * 1.25);
      }
      if (base !== null && prepaid > 0) {
        pay =
          fixedPay !== null && m === 0
            ? Math.min(fixedPay, annuity(bal, rm, M - m))
            : annuity(bal, rm, M - m);
      }
    } else {
      pay = base!.pays[m] ?? 0;
    }

    // 3. 利息と返済。足りない利息は未払利息として積み上がる（未払利息に利息は付かない）
    const balBefore = bal;
    const i = bal * rm;
    interest += i;
    if (rec) {
      rec.pays[m] = pay;
      rec.balStart[m] = bal;
      rec.interest[m] = i;
    }
    if (pay >= i) {
      const ex = pay - i;
      const toUn = Math.min(un, ex);
      un -= toUn;
      bal = Math.max(0, bal - (ex - toUn));
    } else {
      un += i - pay;
      hadUnpaid = true;
    }
    if (rec) rec.balEnd[m] = bal;

    // 4. 控除（暦の12月、残り年数のうち、元金が残っていれば）
    let d = 0;
    const cy = calYear[m]!;
    const stopped = stopYear !== null && cy >= stopYear;
    if (calMonth[m] === 12 && cy < ded.years && !stopped && bal > 0) {
      d = Math.min(Math.min(bal, ded.cap) * ded.rate, ded.taxLimit);
      deduction += d;
    }

    if (detail) {
      if (!acc || acc.calendarYear !== cy) {
        if (acc) years.push({ ...acc });
        acc = {
          calendarYear: cy,
          rateFirst: ctx.annualRate[m]!,
          rateLast: ctx.annualRate[m]!,
          paymentFirst: pay,
          paymentLast: pay,
          interest: 0,
          principal: 0,
          prepayment: 0,
          endBalance: 0,
          endUnpaid: 0,
          deduction: 0,
          deductionStopped: false,
        };
      }
      acc.rateLast = ctx.annualRate[m]!;
      acc.paymentLast = pay;
      acc.interest += i;
      acc.principal += balBefore - bal;
      acc.prepayment += prepaid;
      acc.endBalance = bal;
      acc.endUnpaid = un;
      acc.deduction += d;
      if (stopped && cy < ded.years) acc.deductionStopped = true;
    }
  }
  if (detail && acc) years.push({ ...acc });

  const lump = bal + un > EPS ? bal + un : 0;
  return {
    interest,
    deduction,
    fees,
    net: interest - deduction + fees,
    lump,
    payoffMonths: m,
    deductionStopYear: stopYear,
    executed,
    hadUnpaidInterest: hadUnpaid,
    years,
  };
}

/** 月 m の繰上返済の後、以後繰上返済をしないとして、完済までの月数（0 から数えた通算）。 */
function payoffMonthsFrom(ctx: Ctx, base: BaseRun, m: number, bal: number, un: number): number {
  const { M, r } = ctx;
  let t = m;
  for (; t < M && bal + un > EPS; t++) {
    const i = bal * r[t]!;
    const pay = base.pays[t] ?? 0;
    if (pay >= i) {
      const ex = pay - i;
      const toUn = Math.min(un, ex);
      un -= toUn;
      bal = Math.max(0, bal - (ex - toUn));
    } else {
      un += i - pay;
    }
  }
  // 繰上返済だけで完済した場合も、その月を1か月と数える（simulate の payoffMonths と同じ数え方）
  return t === m ? m + 1 : t;
}

/**
 * simulate と同じ計算で、実質負担だけを返す速い版（探索用）。
 * amounts[k] = 候補 k の金額。年ごとの明細や実行した繰上返済の一覧は作らない。
 */
export function simulateNet(
  ctx: Ctx,
  base: BaseRun,
  amounts: ArrayLike<number>,
  from?: Snapshot,
): number {
  const { input, M, r, calYear, calMonth, slotAt } = ctx;
  const reduce = input.method === 'reduce';
  const fixedPay = input.monthlyPayment;
  const nr = input.nextReviewYears;
  const dRate = input.deduction.rate;
  const dYears = input.deduction.years;
  const dCap = input.deduction.cap;
  const dLim = input.deduction.taxLimit;
  const fee = input.fee;
  const tenYear = input.method === 'shorten' && base.tenYearRuleApplies;
  const pays = base.pays;

  let m = from ? from.m : 0;
  let bal = from ? from.bal : input.balance;
  let un = from ? from.un : 0;
  let pay = from ? from.pay : 0;
  let interest = from ? from.interest : 0;
  let deduction = from ? from.deduction : 0;
  let fees = 0;
  let stopYear = Infinity;

  for (; m < M && bal + un > EPS; m++) {
    const rm = r[m]!;
    const k = slotAt[m]!;
    let prepaid = 0;
    if (k >= 0) {
      const want = amounts[k] ?? 0;
      if (want > 0) {
        prepaid = want < bal + un ? want : bal + un;
        const toUn = prepaid < un ? prepaid : un;
        un -= toUn;
        bal -= prepaid - toUn;
        if (bal < 0) bal = 0;
        fees += fee;
        if (tenYear && stopYear === Infinity) {
          if (input.elapsedMonths + payoffMonthsFrom(ctx, base, m, bal, un) < 120) stopYear = calYear[m]!;
        }
      }
    }
    if (reduce) {
      if (m % 12 === 0) {
        const y = (m / 12) | 0;
        if (fixedPay === null) pay = annuity(bal, rm, M - m);
        else if (m === 0) pay = fixedPay;
        else if (y >= nr && (y - nr) % 5 === 0) {
          const a = annuity(bal, rm, M - m);
          pay = a < pay * 1.25 ? a : pay * 1.25;
        }
      }
      if (prepaid > 0) {
        const a = annuity(bal, rm, M - m);
        pay = fixedPay !== null && m === 0 ? (fixedPay < a ? fixedPay : a) : a;
      }
    } else {
      pay = pays[m] ?? 0;
    }
    const i = bal * rm;
    interest += i;
    if (pay >= i) {
      const ex = pay - i;
      const toUn = un < ex ? un : ex;
      un -= toUn;
      bal -= ex - toUn;
      if (bal < 0) bal = 0;
    } else {
      un += i - pay;
    }
    if (calMonth[m] === 12) {
      const cy = calYear[m]!;
      if (cy < dYears && cy < stopYear && bal > 0) {
        const d = (bal < dCap ? bal : dCap) * dRate;
        deduction += d < dLim ? d : dLim;
      }
    }
  }
  return interest - deduction + fees;
}
