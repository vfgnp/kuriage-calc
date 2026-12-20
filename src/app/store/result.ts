// 計算結果の状態。計算中も前回の結果を残す。
import { signal } from '@preact/signals';
import type { RobustnessResult } from '../../calc';
import type { CalcInput, CalcOutput } from '../../domain/types';
import type { CalcErrorCode } from '../ports';

export function createResultState() {
  const output = signal<CalcOutput | null>(null);
  /** output を作った依頼の番号と入力。 */
  const outputId = signal(0);
  const outputInput = signal<CalcInput | null>(null);
  const running = signal(false);
  /** 計算が 0.3 秒を超えている（結果欄を薄くする）。 */
  const slow = signal(false);
  const error = signal<CalcErrorCode | null>(null);

  const robust = signal<RobustnessResult | null>(null);
  /** robust を作った main の依頼の番号。 */
  const robustBasedOn = signal(0);
  const robustRunning = signal(false);
  const robustError = signal<CalcErrorCode | null>(null);

  return { output, outputId, outputInput, running, slow, error, robust, robustBasedOn, robustRunning, robustError };
}

export type ResultState = ReturnType<typeof createResultState>;
