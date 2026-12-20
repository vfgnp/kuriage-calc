// 数値入力の共通部品（画面設計書 3章）。入力中は文字のまま持ち、type="number" は使わない。
import type { TargetedEvent, TargetedKeyboardEvent } from 'preact';
import { parseNumber, withinIntDigits, type FieldSpec } from '../../app/helpers';
import type { FieldMessage } from '../../app/helpers';
import { fieldDomId, useApp } from '../context';
import { FieldMessages } from './FieldMessages';

export interface NumberFieldProps {
  /** 欄の名前（メッセージとフォーカスの管理に使う）。 */
  readonly field: string;
  readonly label: string;
  /** 画面に出さないラベル（表の中の欄など）。 */
  readonly hiddenLabel?: boolean;
  readonly unit: string;
  readonly spec: FieldSpec;
  readonly value: string;
  readonly onInput: (text: string) => void;
  readonly onBlur?: () => void;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly hint?: string;
  readonly messages: ReadonlyArray<FieldMessage>;
  /** メッセージを欄の下ではなく別の場所に出すとき、その要素の id。 */
  readonly describedBy?: string;
  readonly placeholder?: string;
  readonly class?: string;
  /** メッセージを別の場所に出すときのエラーの有無。 */
  readonly invalid?: boolean;
}

const roundTo = (v: number, frac: number) => Math.round(v * 10 ** frac) / 10 ** frac;

export function NumberField(p: NumberFieldProps) {
  const { actions } = useApp();
  const id = fieldDomId(p.field);
  const msgId = `${id}-msg`;
  const hintId = `${id}-hint`;
  const hasError = p.invalid ?? p.messages.some((m) => m.level === 'error');
  const describedBy = [p.hint ? hintId : null, p.messages.length ? msgId : null, p.describedBy ?? null]
    .filter(Boolean)
    .join(' ');

  const onInput = (e: TargetedEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    // 整数部の桁を超える文字は入力できない
    if (!withinIntDigits(el.value, p.spec.int)) {
      el.value = p.value;
      return;
    }
    p.onInput(el.value);
  };

  const onKeyDown = (e: TargetedKeyboardEvent<HTMLInputElement>) => {
    if (p.readOnly || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const cur = parseNumber(p.value);
    const base = cur.kind === 'num' || cur.kind === 'neg' ? cur.value : 0;
    const next = roundTo(base + (e.key === 'ArrowUp' ? p.spec.step : -p.spec.step), p.spec.frac);
    p.onInput(String(Math.min(p.spec.max, Math.max(p.spec.min, next))));
  };

  return (
    <div class={`field ${p.class ?? ''}`}>
      <label for={id} class={p.hiddenLabel ? 'sr-only' : 'field-label'}>
        {p.label}
      </label>
      <div class={`input-wrap${hasError ? ' has-error' : ''}${p.disabled ? ' is-disabled' : ''}`}>
        <input
          id={id}
          type="text"
          inputMode={p.spec.frac > 0 ? 'decimal' : 'numeric'}
          autoComplete="off"
          value={p.value}
          placeholder={p.placeholder}
          disabled={p.disabled}
          readOnly={p.readOnly}
          aria-invalid={hasError ? 'true' : undefined}
          aria-describedby={describedBy || undefined}
          onInput={onInput}
          onKeyDown={onKeyDown}
          onFocus={() => actions.focus(p.field)}
          onBlur={() => {
            actions.blur(p.field);
            p.onBlur?.();
          }}
        />
        <span class="unit" aria-hidden="true">
          {p.unit}
        </span>
      </div>
      {p.hint && (
        <p id={hintId} class="hint">
          {p.hint}
        </p>
      )}
      <FieldMessages id={msgId} messages={p.messages} />
    </div>
  );
}
