// 生の入力 → 計算用の入力と、欄ごとのお知らせ（画面設計書 6章 V-01〜V-32）。
// 文言は持たず、メッセージの ID と値だけを返す（文言は ui/text.ts）。
import {
  FIELD_SPECS,
  MANUAL_AMOUNT_SPEC,
  MANUAL_YEARS_SPEC,
  RATE_FROM_SPEC,
  RATE_SPEC,
  parseNumber,
  type FieldSpec,
  type NumField,
  type RawInput,
} from './raw';
import type { CalcInput, ManualPlanRow, RateRow } from './types';

export type MessageCode =
  | 'E-01'
  | 'E-02'
  | 'C-01'
  | 'C-02'
  | 'C-03'
  | 'C-04'
  | 'C-05'
  | 'C-06'
  | 'W-01'
  | 'W-02';

export type MessageLevel = 'error' | 'adjust' | 'warn';

export interface FieldMessage {
  /** 欄の名前。行の欄は「rates.<行ID>.fromYear」、行全体は「manual.<行ID>」、表全体は「rates」。 */
  readonly field: string;
  readonly code: MessageCode;
  readonly level: MessageLevel;
  readonly params?: { readonly value?: number; readonly min?: number; readonly max?: number; readonly frac?: number };
}

export interface Validation {
  /** 計算に使う入力。エラー（V-01、V-02）があれば null。 */
  readonly input: CalcInput | null;
  readonly messages: ReadonlyArray<FieldMessage>;
  /** エラーになった欄（画面の上から順）。 */
  readonly errorFields: ReadonlyArray<string>;
}

const levelOf = (code: MessageCode): MessageLevel =>
  code.startsWith('E') ? 'error' : code.startsWith('W') ? 'warn' : 'adjust';

/** % を小数にする（0.7 → 0.007）。0.7 / 100 の丸めの誤差が出ないよう、整数に直してから割る。 */
const pctToRate = (pct: number) => Math.round(pct * 1e6) / 1e8;

const roundTo = (v: number, frac: number) => {
  const f = 10 ** frac;
  return Math.round(v * f) / f;
};

type Mode = 'zero' | 'optional';

interface Outcome {
  readonly value: number | null;
  readonly message?: { code: MessageCode; params?: FieldMessage['params'] };
}

/** 1つの欄に V-11〜V-14 を当てる。 */
export function applyField(text: string, spec: FieldSpec, mode: Mode): Outcome {
  const p = parseNumber(text);
  if (p.kind !== 'num') {
    if (mode === 'optional') return p.kind === 'blank' ? { value: null } : { value: null, message: { code: 'C-05' } };
    return { value: clampValue(0, spec), message: { code: 'C-02' } };
  }
  return roundAndClamp(p.value, spec);
}

function clampValue(v: number, spec: FieldSpec) {
  return Math.min(spec.max, Math.max(spec.min, v));
}

function roundAndClamp(v: number, spec: FieldSpec): Outcome {
  const rounded = roundTo(v, spec.frac);
  const clamped = clampValue(rounded, spec);
  if (clamped !== rounded) {
    return { value: clamped, message: { code: 'C-01', params: { value: clamped, min: spec.min, max: spec.max } } };
  }
  if (rounded !== v) return { value: rounded, message: { code: 'C-03', params: { value: rounded, frac: spec.frac } } };
  return { value: rounded };
}

export function validate(raw: RawInput): Validation {
  const messages: FieldMessage[] = [];
  const errorFields: string[] = [];
  const push = (field: string, code: MessageCode, params?: FieldMessage['params']) =>
    messages.push(params ? { field, code, level: levelOf(code), params } : { field, code, level: levelOf(code) });
  const field = (name: NumField, mode: Mode): number | null => {
    const o = applyField(raw[name], FIELD_SPECS[name], mode);
    if (o.message) push(name, o.message.code, o.message.params);
    return o.value;
  };

  // V-01 残高
  let balance = 0;
  const pb = parseNumber(raw.balance);
  if (pb.kind !== 'num' || pb.value <= 0) {
    push('balance', 'E-01');
    errorFields.push('balance');
  } else {
    const o = roundAndClamp(pb.value, FIELD_SPECS.balance);
    if (o.message) push('balance', o.message.code, o.message.params);
    balance = o.value ?? 0;
  }

  // V-02 残りの返済期間（空欄は0として数える）
  const beforeTerm = messages.length;
  const termYears = field('termYears', 'zero') ?? 0;
  const termMonthsPart = field('termMonths', 'zero') ?? 0;
  const termMonths = termYears * 12 + termMonthsPart;
  if (termMonths === 0) {
    // エラーのときは「0として計算しています」を重ねて出さない
    messages.splice(beforeTerm);
    push('termYears', 'E-02');
    errorFields.push('termYears');
  }

  const monthlyPayment = field('monthlyPayment', 'optional');
  const payment = monthlyPayment !== null && monthlyPayment > 0 ? monthlyPayment : null;
  // V-16 返済額が空欄なら見直しまでの年数は使わない（計算は見ない。メッセージも出さない）
  const nextReviewYears =
    payment === null
      ? (applyField(raw.nextReviewYears, FIELD_SPECS.nextReviewYears, 'zero').value ?? 0)
      : (field('nextReviewYears', 'zero') ?? 0);
  const elapsedYears = field('elapsedYears', 'zero') ?? 0;
  const elapsedMonthsPart = field('elapsedMonths', 'zero') ?? 0;

  const rates = ratesFrom(raw.rates, push);

  const annualBudget = field('annualBudget', 'zero') ?? 0;
  const totalBudget = field('totalBudget', 'zero') ?? 0;
  const fee = field('fee', 'zero') ?? 0;
  const deductionRate = field('deductionRate', 'zero') ?? 0;
  const deductionYears = field('deductionYears', 'zero') ?? 0;
  const deductionCap = field('deductionCap', 'zero') ?? 0;
  const taxLimit = field('taxLimit', 'zero') ?? 0;
  field('incomeTax', 'optional');
  field('taxableIncome', 'optional');

  // 自分で決めた計画（V-17）
  const manualPlan: ManualPlanRow[] = [];
  for (const row of raw.manualPlan) {
    const amount = manualValue(row.amount, MANUAL_AMOUNT_SPEC, `manual.${row.id}.amount`, push);
    const years = row.type === 'yearly' ? manualValue(row.years, MANUAL_YEARS_SPEC, `manual.${row.id}.years`, push) : 1;
    if (amount === null || years === null) {
      push(`manual.${row.id}`, 'C-06');
      continue;
    }
    manualPlan.push(
      row.type === 'once'
        ? { kind: 'once', slot: row.slot, amount }
        : { kind: 'yearly', startSlot: row.startSlot, years, amount },
    );
  }

  // V-31 経過年数 ＋ 控除の残り年数 が 14 を超える
  if (elapsedYears + deductionYears > 14) push('deductionYears', 'W-01');
  // V-32 毎月の返済額が今の利息より少ない
  const rate0 = rates[0]?.annualRate ?? 0;
  if (errorFields.length === 0 && payment !== null && payment < (balance * rate0) / 12) push('monthlyPayment', 'W-02');

  if (errorFields.length > 0) return { input: null, messages, errorFields };

  const currentMonth = Number.isInteger(raw.currentMonth) && raw.currentMonth >= 1 && raw.currentMonth <= 12 ? raw.currentMonth : 1;
  return {
    input: {
      balance,
      termMonths,
      monthlyPayment: payment,
      nextReviewYears,
      elapsedMonths: elapsedYears * 12 + elapsedMonthsPart,
      currentMonth,
      rates,
      annualBudget,
      totalBudget,
      fee,
      method: raw.method,
      deduction: { rate: pctToRate(deductionRate), years: deductionYears, cap: deductionCap, taxLimit },
      manualPlan,
    },
    messages,
    errorFields,
  };
}

/** 金利の表（IN-11、IN-12、V-15）。1行目の「何年後から」は常に0。 */
export function ratesFrom(
  rows: RawInput['rates'],
  push: (field: string, code: MessageCode, params?: FieldMessage['params']) => void = () => undefined,
): RateRow[] {
  const rates: RateRow[] = [];
  const seen = new Set<number>();
  let duplicate = false;
  rows.forEach((row, i) => {
    let fromYear = 0;
    if (i > 0) {
      const o = applyField(row.fromYear, RATE_FROM_SPEC, 'zero');
      if (o.message) push(`rates.${row.id}.fromYear`, o.message.code, o.message.params);
      fromYear = o.value ?? 0;
    }
    const r = applyField(row.rate, RATE_SPEC, 'zero');
    if (r.message) push(`rates.${row.id}.rate`, r.message.code, r.message.params);
    if (seen.has(fromYear)) duplicate = true;
    seen.add(fromYear);
    rates.push({ fromYear, annualRate: pctToRate(r.value ?? 0) });
  });
  // V-15：後の行を使う（normalize の安定な並べ替えで、同じ年は後に書いた行が残る）
  if (duplicate) push('rates', 'C-04');
  return rates;
}

/** 計画の金額・年数：0・空欄・数値でない・マイナスなら行を計算に含めない（null）。 */
function manualValue(
  text: string,
  spec: FieldSpec,
  name: string,
  push: (field: string, code: MessageCode, params?: FieldMessage['params']) => void,
): number | null {
  const p = parseNumber(text);
  if (p.kind !== 'num' || roundTo(p.value, spec.frac) <= 0) return null;
  const o = roundAndClamp(p.value, spec);
  if (o.message) push(name, o.message.code, o.message.params);
  return o.value;
}

/** 控除の上限の計算補助（G-6）：所得税額 ＋ min(課税総所得金額 × 5%, 9.75万円)。 */
export function taxLimitFrom(raw: RawInput): number | null {
  const a = applyField(raw.incomeTax, FIELD_SPECS.incomeTax, 'optional').value;
  const b = applyField(raw.taxableIncome, FIELD_SPECS.taxableIncome, 'optional').value;
  if (a === null || b === null) return null;
  return roundTo(a + Math.min(b * 0.05, 9.75), 2);
}
