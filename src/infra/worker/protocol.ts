// メインスレッドと計算ワーカーのやり取り（基本設計書 4.3）。
import type { NamedRates, RobustnessResult } from '../../calc';
import type { CalcInput, CalcOutput, Schedule } from '../../domain/types';

export type CalcRequest =
  | { readonly id: number; readonly kind: 'main'; readonly input: CalcInput }
  | {
      readonly id: number;
      readonly kind: 'robustness';
      readonly input: CalcInput;
      readonly plan: Schedule;
      readonly basedOn: number;
      readonly scenarios: ReadonlyArray<NamedRates>;
    };

export type CalcResponse =
  | { readonly id: number; readonly ok: true; readonly output: CalcOutput | RobustnessResult; readonly elapsedMs: number }
  | { readonly id: number; readonly ok: false; readonly error: { readonly code: 'internal' | 'invalidInput'; readonly message: string } };

/** 結果に NaN や無限大が混じっていないか（混じっていれば計算のバグとして扱う）。 */
export function hasNonFinite(value: unknown, depth = 0): boolean {
  if (depth > 12) return false;
  if (typeof value === 'number') return !Number.isFinite(value);
  if (Array.isArray(value)) return value.some((v) => hasNonFinite(v, depth + 1));
  if (value && typeof value === 'object') return Object.values(value).some((v) => hasNonFinite(v, depth + 1));
  return false;
}
