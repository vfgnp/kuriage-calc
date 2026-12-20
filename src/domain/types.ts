// 計算に渡す入力と、計算が返す結果の型。
// 金額はすべて万円、金利・控除率は小数（0.01 = 1%）。

export type Method = 'shorten' | 'reduce';

export interface RateRow {
  /** 今月から数えて何年後から（相対年）。 */
  readonly fromYear: number;
  /** 年利。0.01 = 1%。 */
  readonly annualRate: number;
}

export interface DeductionInput {
  /** 控除率。0.007 = 0.7%。 */
  readonly rate: number;
  /** 控除の残り年数（今年を含む）。 */
  readonly years: number;
  /** 対象残高の上限（万円）。 */
  readonly cap: number;
  /** 1年に引ける税額の上限（万円）。 */
  readonly taxLimit: number;
}

export type ManualPlanRow =
  | { readonly kind: 'once'; readonly slot: number; readonly amount: number }
  | {
      readonly kind: 'yearly';
      readonly startSlot: number;
      readonly years: number;
      readonly amount: number;
    };

export interface CalcInput {
  readonly balance: number;
  /** 残りの返済期間（月）。 */
  readonly termMonths: number;
  /** 今の毎月の返済額。null なら毎年の金利から自動計算。 */
  readonly monthlyPayment: number | null;
  /** 次の返済額見直しまで（年）。monthlyPayment があるときだけ使う。 */
  readonly nextReviewYears: number;
  /** 借りてからの経過期間（月）。 */
  readonly elapsedMonths: number;
  /** 今は何月か（1〜12）。 */
  readonly currentMonth: number;
  readonly rates: ReadonlyArray<RateRow>;
  readonly annualBudget: number;
  readonly totalBudget: number;
  /** 繰上返済1回あたりの手数料。 */
  readonly fee: number;
  readonly method: Method;
  readonly deduction: DeductionInput;
  readonly manualPlan: ReadonlyArray<ManualPlanRow>;
}

/** 繰上返済の1回分。slot は候補の番号（0 = 今すぐ、k = k 年目の1月）。 */
export interface Prepayment {
  readonly slot: number;
  readonly amount: number;
}

/** 繰上返済の計画。slot の昇順、同じ slot は1つだけ。 */
export type Schedule = ReadonlyArray<Prepayment>;

export interface YearRow {
  /** 暦年の番号（今年 = 0）。 */
  readonly calendarYear: number;
  /** その年に適用した年利（最初と最後）。 */
  readonly rateFirst: number;
  readonly rateLast: number;
  /** その年の最初と最後の毎月返済額。 */
  readonly paymentFirst: number;
  readonly paymentLast: number;
  readonly interest: number;
  /** 毎月の返済で減った元金（繰上返済は含めない）。 */
  readonly principal: number;
  readonly prepayment: number;
  /** その年の最後に計算した月の末の元金。 */
  readonly endBalance: number;
  readonly endUnpaid: number;
  readonly deduction: number;
  /** 10年要件で控除を打ち切った年なら true。 */
  readonly deductionStopped: boolean;
}

export interface SimResult {
  readonly interest: number;
  readonly deduction: number;
  readonly fees: number;
  /** 実質負担 = 利息総額 − 控除額 + 手数料。 */
  readonly net: number;
  /** 最後に一括で残る額（満期時点の元金 + 未払利息）。 */
  readonly lump: number;
  /** 返済した月数（完済した月まで。満期なら termMonths）。 */
  readonly payoffMonths: number;
  /** 10年要件で控除を打ち切った暦年（今年 = 0）。打ち切りがなければ null。 */
  readonly deductionStopYear: number | null;
  /** 実際に行った繰上返済（完済後の分や残高を超える分は除く）。 */
  readonly executed: Schedule;
  /** 未払利息が一度でも発生したか。 */
  readonly hadUnpaidInterest: boolean;
  /** 年ごとの明細。detail を指定したときだけ入る。 */
  readonly years: ReadonlyArray<YearRow>;
}

export type ApproxReason = 'unpaidInterest' | 'paymentCap125' | 'solverTimeout';

export interface OptimizedPlan {
  readonly schedule: Schedule;
  readonly result: SimResult;
  /** しない場合の実質負担 − この計画の実質負担。 */
  readonly gain: number;
  readonly exact: boolean;
  readonly approxReason?: ApproxReason;
}

export interface BudgetOverrun {
  readonly slot: number;
  /** その時点までの累計が予算を超えた額（万円）。 */
  readonly exceed: number;
  /** 'annual' = 毎年の予算（繰り越し込み）、'total' = 総額の上限。 */
  readonly kind: 'annual' | 'total';
}

export interface ManualResult {
  readonly schedule: Schedule;
  readonly result: SimResult;
  readonly gain: number;
  readonly overruns: ReadonlyArray<BudgetOverrun>;
  /** 満期後・完済後のため計算に含めなかった slot。 */
  readonly skippedSlots: ReadonlyArray<number>;
}

export interface SlotGain {
  readonly slot: number;
  readonly amount: number;
  readonly gain: number;
}

export interface CalcOutput {
  readonly base: SimResult;
  readonly single: OptimizedPlan;
  readonly budget: OptimizedPlan;
  readonly manual: ManualResult | null;
  readonly gainBySlot: ReadonlyArray<SlotGain>;
  /** 金利が控除率を超える最初の相対年。超えなければ null。 */
  readonly rateExceedsYear: number | null;
}
