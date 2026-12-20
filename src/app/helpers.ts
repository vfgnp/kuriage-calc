// 画面が使ってよいドメインの関数（整形・時間の数え方など、状態を持たない小さな関数）。
// 画面からドメイン層を直接 import しないよう、ここで受け渡す。
export {
  FIELD_SPECS,
  MANUAL_AMOUNT_SPEC,
  MANUAL_YEARS_SPEC,
  MAX_MANUAL_ROWS,
  MAX_RATE_ROWS,
  RATE_FROM_SPEC,
  RATE_SPEC,
  parseNumber,
  withinIntDigits,
  type FieldSpec,
  type NumField,
  type RawInput,
  type RawManualRow,
} from '../domain/raw';
export { calendarOf, slotCount } from '../domain/time';
export { SINGLE_MAX_SLOT } from '../calc/context';
export { ratesFrom, taxLimitFrom, type FieldMessage } from '../domain/validate';
export { fullDeductionAmount, fullDeductionBalance, fullDeductionBy } from '../domain/deduction';
