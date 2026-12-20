// 画面の生の入力（RawInput）と、保存・URL・JSON に使う形式（StoredInput）。
// 画面の入力欄は文字のまま持ち、計算に使う値は validate.ts が作る。
import type { Method } from './types';

/** 保存形式の版。URL・JSON・端末の保存で共通。 */
export const FORMAT_VERSION = 1;

export interface RawRateRow {
  readonly id: string;
  readonly fromYear: string;
  /** 年利（%）。 */
  readonly rate: string;
}

export type RawManualRow =
  | { readonly id: string; readonly type: 'once'; readonly slot: number; readonly amount: string }
  | {
      readonly id: string;
      readonly type: 'yearly';
      readonly startSlot: number;
      readonly years: string;
      readonly amount: string;
    };

/** 数値の入力欄の名前（行のある表を除く）。 */
export type NumField =
  | 'balance'
  | 'termYears'
  | 'termMonths'
  | 'monthlyPayment'
  | 'nextReviewYears'
  | 'elapsedYears'
  | 'elapsedMonths'
  | 'annualBudget'
  | 'totalBudget'
  | 'fee'
  | 'deductionRate'
  | 'deductionYears'
  | 'deductionCap'
  | 'taxLimit'
  | 'incomeTax'
  | 'taxableIncome';

export const NUM_FIELDS: ReadonlyArray<NumField> = [
  'balance',
  'termYears',
  'termMonths',
  'monthlyPayment',
  'nextReviewYears',
  'elapsedYears',
  'elapsedMonths',
  'annualBudget',
  'totalBudget',
  'fee',
  'deductionRate',
  'deductionYears',
  'deductionCap',
  'taxLimit',
  'incomeTax',
  'taxableIncome',
];

export type RawInput = { readonly [K in NumField]: string } & {
  readonly currentMonth: number;
  readonly method: Method;
  readonly rates: ReadonlyArray<RawRateRow>;
  readonly manualPlan: ReadonlyArray<RawManualRow>;
};

export type StoredManualRow =
  | { readonly type: 'once'; readonly slot: number; readonly amount: number | null }
  | { readonly type: 'yearly'; readonly startSlot: number; readonly years: number | null; readonly amount: number | null };

/** 保存・書き出しの形式（外部設計書 7.3 の input）。空欄は null。 */
export type StoredInput = { readonly [K in NumField]: number | null } & {
  readonly currentMonth: number;
  readonly method: Method;
  readonly rates: ReadonlyArray<{ readonly fromYear: number | null; readonly rate: number | null }>;
  readonly manualPlan: ReadonlyArray<StoredManualRow>;
};

/** 入力欄の決まり（画面設計書 3章）。int・frac は整数部・小数部の桁数。 */
export interface FieldSpec {
  readonly int: number;
  readonly frac: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

const spec = (int: number, frac: number, min: number, max: number | null, step: number): FieldSpec => ({
  int,
  frac,
  min,
  max: max ?? 10 ** int - 10 ** -frac,
  step,
});

export const FIELD_SPECS: { readonly [K in NumField]: FieldSpec } = {
  balance: spec(6, 2, 1, 100000, 10),
  termYears: spec(2, 0, 0, 50, 1),
  termMonths: spec(2, 0, 0, 11, 1),
  monthlyPayment: spec(4, 2, 0, null, 0.01),
  nextReviewYears: spec(1, 0, 0, 5, 1),
  elapsedYears: spec(2, 0, 0, 50, 1),
  elapsedMonths: spec(2, 0, 0, 11, 1),
  annualBudget: spec(6, 0, 0, null, 1),
  totalBudget: spec(6, 0, 0, null, 1),
  fee: spec(3, 1, 0, null, 0.1),
  deductionRate: spec(1, 1, 0, 5, 0.1),
  deductionYears: spec(2, 0, 0, 13, 1),
  deductionCap: spec(6, 0, 0, null, 100),
  taxLimit: spec(3, 2, 0, null, 1),
  incomeTax: spec(4, 2, 0, null, 1),
  taxableIncome: spec(6, 2, 0, null, 1),
};

export const RATE_FROM_SPEC = spec(2, 0, 0, 50, 1);
export const RATE_SPEC = spec(2, 2, 0, 20, 0.05);
export const MANUAL_AMOUNT_SPEC = spec(6, 0, 1, null, 1);
export const MANUAL_YEARS_SPEC = spec(2, 0, 1, 50, 1);

export const MAX_RATE_ROWS = 20;
export const MAX_MANUAL_ROWS = 30;

/**
 * 入力の文字を整形する（全角→半角、カンマと空白を除く）。画面設計書 3章「整形」。
 */
export function sanitize(text: string): string {
  return text
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[．。]/g, '.')
    .replace(/[－ー−‐]/g, '-')
    .replace(/[,，\s\u3000]/g, '');
}

export type Parsed =
  | { readonly kind: 'blank' }
  | { readonly kind: 'nan' }
  | { readonly kind: 'neg'; readonly value: number }
  | { readonly kind: 'num'; readonly value: number };

/** 整形した文字を数にする。「3.」は 3、「.5」は 0.5。 */
export function parseNumber(text: string): Parsed {
  const s = sanitize(text);
  if (s === '') return { kind: 'blank' };
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return { kind: 'nan' };
  const value = Number(s);
  if (!Number.isFinite(value)) return { kind: 'nan' };
  return value < 0 ? { kind: 'neg', value } : { kind: 'num', value };
}

/** 整数部の桁が上限を超えていないか（超える入力は受け付けない）。 */
export function withinIntDigits(text: string, int: number): boolean {
  const s = sanitize(text).replace(/^-/, '');
  const intPart = s.split('.')[0] ?? '';
  return intPart.replace(/^0+(?=\d)/, '').length <= int;
}

function toStoredNumber(text: string): number | null {
  const p = parseNumber(text);
  if (p.kind !== 'num' && p.kind !== 'neg') return null;
  return p.value === 0 ? 0 : p.value; // -0 は 0 にそろえる
}

const numText = (v: number | null): string => (v === null ? '' : String(v));

export function toStored(raw: RawInput): StoredInput {
  const nums = Object.fromEntries(NUM_FIELDS.map((k) => [k, toStoredNumber(raw[k])])) as {
    [K in NumField]: number | null;
  };
  return {
    ...nums,
    currentMonth: raw.currentMonth,
    method: raw.method,
    rates: raw.rates.map((r) => ({ fromYear: toStoredNumber(r.fromYear), rate: toStoredNumber(r.rate) })),
    manualPlan: raw.manualPlan.map((r) =>
      r.type === 'once'
        ? { type: 'once', slot: r.slot, amount: toStoredNumber(r.amount) }
        : { type: 'yearly', startSlot: r.startSlot, years: toStoredNumber(r.years), amount: toStoredNumber(r.amount) },
    ),
  };
}

export function fromStored(stored: StoredInput, newId: () => string): RawInput {
  const nums = Object.fromEntries(NUM_FIELDS.map((k) => [k, numText(stored[k])])) as { [K in NumField]: string };
  return {
    ...nums,
    currentMonth: stored.currentMonth,
    method: stored.method,
    rates: stored.rates.map((r) => ({ id: newId(), fromYear: numText(r.fromYear), rate: numText(r.rate) })),
    manualPlan: stored.manualPlan.map((r) =>
      r.type === 'once'
        ? { id: newId(), type: 'once', slot: r.slot, amount: numText(r.amount) }
        : { id: newId(), type: 'yearly', startSlot: r.startSlot, years: numText(r.years), amount: numText(r.amount) },
    ),
  };
}

/** 既定値（画面設計書 3章）。 */
export const DEFAULT_STORED: StoredInput = {
  balance: 3500,
  termYears: 33,
  termMonths: 0,
  monthlyPayment: null,
  nextReviewYears: 3,
  elapsedYears: 2,
  elapsedMonths: 0,
  currentMonth: 1,
  rates: [
    { fromYear: 0, rate: 1.0 },
    { fromYear: 2, rate: 1.5 },
    { fromYear: 5, rate: 2.0 },
    { fromYear: 10, rate: 1.5 },
  ],
  annualBudget: 300,
  totalBudget: 300,
  fee: 0,
  method: 'shorten',
  deductionRate: 0.7,
  deductionYears: 11,
  deductionCap: 3000,
  taxLimit: 30,
  incomeTax: null,
  taxableIncome: null,
  manualPlan: [],
};

/** 既定値の入力欄の文字。金利は「1.0」のように小数1桁で見せる。 */
export function defaultRaw(newId: () => string): RawInput {
  const raw = fromStored(DEFAULT_STORED, newId);
  return { ...raw, rates: raw.rates.map((r) => ({ ...r, rate: Number(r.rate).toFixed(1) })) };
}

/** 2つの入力が保存形式で同じか（シナリオの「●」の判定）。 */
export function sameStored(a: StoredInput, b: StoredInput): boolean {
  return JSON.stringify(canonicalStored(a)) === JSON.stringify(canonicalStored(b));
}

/** 項目の順をそろえた写し（比較と書き出しに使う。知らない項目は落とす）。 */
export function canonicalStored(s: StoredInput): StoredInput {
  const nums = Object.fromEntries(NUM_FIELDS.map((k) => [k, s[k]])) as { [K in NumField]: number | null };
  return {
    ...nums,
    currentMonth: s.currentMonth,
    method: s.method,
    rates: s.rates.map((r) => ({ fromYear: r.fromYear, rate: r.rate })),
    manualPlan: s.manualPlan.map((r) =>
      r.type === 'once'
        ? { type: 'once', slot: r.slot, amount: r.amount }
        : { type: 'yearly', startSlot: r.startSlot, years: r.years, amount: r.amount },
    ),
  };
}
