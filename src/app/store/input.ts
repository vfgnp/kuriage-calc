// 入力の状態：生の入力、検証の結果、入力中の欄。
import { computed, signal } from '@preact/signals';
import { parseNumber, type RawInput } from '../../domain/raw';
import { validate, type FieldMessage, type Validation } from '../../domain/validate';

export function createInputState(initial: RawInput) {
  const raw = signal<RawInput>(initial);
  /** 検証の結果。入力から 150 ミリ秒後に更新する。 */
  const validation = signal<Validation>(validate(initial));
  /** 入力中の欄の名前（フォーカスのある欄）。 */
  const focused = signal<string | null>(null);

  /** 欄の文字（行の欄は「rates.<ID>.fromYear」の形）。 */
  const textOf = (r: RawInput, field: string): string | null => {
    const [group, id, key] = field.split('.');
    if (group === 'rates') {
      const row = r.rates.find((x) => x.id === id);
      return row && (key === 'fromYear' || key === 'rate') ? row[key] : null;
    }
    if (group === 'manual' && key) {
      const row = r.manualPlan.find((x) => x.id === id);
      if (!row) return null;
      if (key === 'amount') return row.amount;
      return row.type === 'yearly' && key === 'years' ? row.years : null;
    }
    return group && group in r ? String(r[group as keyof RawInput]) : null;
  };

  /** 画面に出すメッセージ。入力中の欄が空のあいだは出さない（フォーカスが外れたら出す）。 */
  const messages = computed<ReadonlyArray<FieldMessage>>(() => {
    const f = focused.value;
    const all = validation.value.messages;
    if (f === null) return all;
    const text = textOf(raw.value, f);
    if (text === null || parseNumber(text).kind !== 'blank') return all;
    return all.filter((m) => m.field !== f && !(f === 'termMonths' && m.code === 'E-02'));
  });

  /** 画面に出すエラーの欄（入力中で空の欄は、フォーカスが外れるまで数えない）。 */
  const errorFields = computed<ReadonlyArray<string>>(() => {
    const shown = new Set(messages.value.filter((m) => m.level === 'error').map((m) => m.field));
    return validation.value.errorFields.filter((f) => shown.has(f));
  });

  return { raw, validation, focused, messages, errorFields };
}

export type InputState = ReturnType<typeof createInputState>;
