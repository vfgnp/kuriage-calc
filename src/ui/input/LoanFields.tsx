// F-1 ローン（IN-01〜IN-08）。
import { FIELD_SPECS, parseNumber, type NumField } from '../../app/helpers';
import { FieldMessages } from '../common/FieldMessages';
import { NumberField } from '../common/NumberField';
import { fieldDomId, useApp } from '../context';
import { FIELD_LABEL, HINT } from '../text';
import { messagesFor } from './fields';

export function LoanFields() {
  const { state, actions } = useApp();
  const raw = state.input.raw.value;
  const msgs = state.input.messages.value;
  const f = (name: NumField, unit: string, extra: Partial<Parameters<typeof NumberField>[0]> = {}) => (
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
  const paymentBlank = parseNumber(raw.monthlyPayment).kind === 'blank';
  const termMsgId = `${fieldDomId('termYears')}-pair`;
  const termInvalid = state.input.errorFields.value.includes('termYears');

  return (
    <fieldset class="group">
      <legend>
        <h3>ローン</h3>
      </legend>
      {f('balance', '万円')}

      <div class="field-pair" role="group" aria-labelledby="lbl-term">
        <span id="lbl-term" class="field-label">
          残りの返済期間
        </span>
        <div class="pair-inputs">
          {f('termYears', '年', { label: '残りの返済期間（年）', hiddenLabel: true, messages: [], describedBy: termMsgId, invalid: termInvalid })}
          {f('termMonths', 'か月', { label: '残りの返済期間（月）', hiddenLabel: true, messages: [], describedBy: termMsgId, invalid: termInvalid })}
        </div>
        <FieldMessages id={termMsgId} messages={[...messagesFor(msgs, 'termYears'), ...messagesFor(msgs, 'termMonths')]} />
      </div>

      {f('monthlyPayment', '万円', { ...(paymentBlank ? { hint: HINT.monthlyPaymentBlank } : {}), placeholder: '空欄' })}
      {f('nextReviewYears', '年', { disabled: paymentBlank })}

      <div class="field-pair" role="group" aria-labelledby="lbl-elapsed">
        <span id="lbl-elapsed" class="field-label">
          借りてからの経過期間
        </span>
        <div class="pair-inputs">
          {f('elapsedYears', '年', { label: '借りてからの経過期間（年）', hiddenLabel: true, messages: [], describedBy: `${fieldDomId('elapsedYears')}-pair` })}
          {f('elapsedMonths', 'か月', { label: '借りてからの経過期間（月）', hiddenLabel: true, messages: [], describedBy: `${fieldDomId('elapsedYears')}-pair` })}
        </div>
        <FieldMessages
          id={`${fieldDomId('elapsedYears')}-pair`}
          messages={[...messagesFor(msgs, 'elapsedYears'), ...messagesFor(msgs, 'elapsedMonths')]}
        />
      </div>

      <div class="field">
        <label for={fieldDomId('currentMonth')} class="field-label">
          {FIELD_LABEL.currentMonth}
        </label>
        <div class="select-row">
          <select
            id={fieldDomId('currentMonth')}
            value={String(raw.currentMonth)}
            onChange={(e) => actions.setMonth(Number(e.currentTarget.value))}
          >
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={String(i + 1)}>
                {i + 1}月
              </option>
            ))}
          </select>
          <button type="button" class="btn" onClick={actions.setThisMonth}>
            今月にする
          </button>
        </div>
      </div>
    </fieldset>
  );
}
