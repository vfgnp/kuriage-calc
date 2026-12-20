// F 入力：ローン、金利の予想、繰上返済（F-3）、住宅ローン控除（F-4）。
import { useState } from 'preact/hooks';
import { FIELD_SPECS, type NumField } from '../../app/helpers';
import { NumberField, type NumberFieldProps } from '../common/NumberField';
import { useApp } from '../context';
import { FIELD_LABEL, HINT, METHOD_HELP } from '../text';
import { messagesFor } from './fields';
import { LoanFields } from './LoanFields';
import { RateSteps } from './RateSteps';

function useField() {
  const { state, actions } = useApp();
  const raw = state.input.raw.value;
  const msgs = state.input.messages.value;
  return (name: NumField, unit: string, extra: Partial<NumberFieldProps> = {}) => (
    <NumberField
      field={name}
      label={FIELD_LABEL[name] ?? name}
      unit={unit}
      spec={FIELD_SPECS[name]}
      value={raw[name]}
      onInput={(t) => actions.setField(name, t)}
      messages={messagesFor(msgs, name)}
      {...extra}
    />
  );
}

function BudgetFields() {
  const { state, actions } = useApp();
  const f = useField();
  const method = state.input.raw.value.method;
  // 説明を出している方式（マウスを乗せた・フォーカスした・タップした）。Esc で閉じる
  const [help, setHelp] = useState<'shorten' | 'reduce' | null>(null);
  return (
    <fieldset class="group">
      <legend>
        <h3>繰上返済</h3>
      </legend>
      {f('annualBudget', '万円', { hint: HINT.annualBudget })}
      {f('totalBudget', '万円', { hint: HINT.totalBudget })}
      <p class="hint">{HINT.unitNote}</p>
      {f('fee', '万円')}
      <fieldset class="radio-group">
        <legend class="field-label">{FIELD_LABEL.method}</legend>
        <div class="radios">
          {(
            [
              ['shorten', '期間短縮型'],
              ['reduce', '返済額軽減型'],
            ] as const
          ).map(([value, label]) => (
            <span
              key={value}
              class="radio-wrap"
              onMouseEnter={() => setHelp(value)}
              onMouseLeave={() => setHelp((h) => (h === value ? null : h))}
              onFocusIn={() => setHelp(value)}
              onFocusOut={() => setHelp((h) => (h === value ? null : h))}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && help !== null) {
                  e.stopPropagation();
                  setHelp(null);
                }
              }}
            >
              <label class="radio">
                <input
                  type="radio"
                  name="method"
                  value={value}
                  checked={method === value}
                  aria-describedby={`method-help-${value}`}
                  onChange={() => actions.setMethod(value)}
                  onClick={() => setHelp(value)}
                />
                <span>{label}</span>
              </label>
              <span id={`method-help-${value}`} role="tooltip" class={`tooltip${help === value ? ' is-open' : ''}`}>
                <strong>{METHOD_HELP[value].title}</strong>
                {METHOD_HELP[value].lines.map((t) => (
                  <span key={t} class="tooltip-line">
                    {t}
                  </span>
                ))}
              </span>
            </span>
          ))}
        </div>
      </fieldset>
    </fieldset>
  );
}

function DeductionFields() {
  const f = useField();
  return (
    <fieldset class="group">
      <legend>
        <h3>住宅ローン控除</h3>
      </legend>
      {f('deductionRate', '%')}
      {f('deductionYears', '年', { hint: HINT.deductionYears })}
      {f('deductionCap', '万円')}
      {f('taxLimit', '万円', { hint: HINT.taxLimit })}
    </fieldset>
  );
}

export function InputPanel() {
  return (
    <section class="panel input-panel" aria-labelledby="h-input">
      <h2 id="h-input" class="section-title">
        入力
      </h2>
      <LoanFields />
      <RateSteps />
      <BudgetFields />
      <DeductionFields />
    </section>
  );
}

export { useField };
