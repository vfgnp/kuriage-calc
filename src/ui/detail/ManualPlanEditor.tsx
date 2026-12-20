// G-2 自分で決めた計画（IN-41〜IN-43）。行は「1回」と「毎年」の2種類で、合わせて30行まで。
import { MANUAL_AMOUNT_SPEC, MANUAL_YEARS_SPEC, MAX_MANUAL_ROWS, slotCount, type RawManualRow } from '../../app/helpers';
import type { CalcOutput } from '../../domain/types';
import { FieldMessages, TextMessage } from '../common/FieldMessages';
import { NumberField } from '../common/NumberField';
import { fieldDomId, focusAfterRender, useApp } from '../context';
import { slotLabel } from '../format';
import { messagesFor } from '../input/fields';
import { W03, W04 } from '../text';

function rowSlots(row: RawManualRow, years: number): number[] {
  if (row.type === 'once') return [row.slot];
  return Array.from({ length: Math.max(0, years) }, (_, i) => row.startSlot + i);
}

export function ManualPlanEditor({ out }: { out: CalcOutput | null }) {
  const { state, actions, thisYear } = useApp();
  const raw = state.input.raw.value;
  const rows = raw.manualPlan;
  const msgs = state.input.messages.value;
  const v = state.input.validation.value;
  const count = v.input ? slotCount(v.input.termMonths, v.input.currentMonth) : 1;
  const skipped = new Set(out?.manual?.skippedSlots ?? []);
  const overruns = out?.manual?.overruns ?? [];

  const options = (selected: number) => {
    const n = Math.max(count, selected + 1);
    return Array.from({ length: n }, (_, k) => (
      <option key={k} value={String(k)}>
        {slotLabel(k, thisYear)}
      </option>
    ));
  };

  const add = (type: 'once' | 'yearly') => {
    const id = actions.addManual(type);
    if (id) focusAfterRender(fieldDomId(`manual.${id}.slot`));
  };

  return (
    <div class="detail-block">
      <h3 class="sub-title">自分で決めた計画</h3>
      {rows.length === 0 && <p class="hint">行を足すと、比較表の「自分で決めた計画」に結果が出ます。</p>}
      <ul class="manual-rows">
        {rows.map((row, i) => {
          const slot = row.type === 'once' ? row.slot : row.startSlot;
          const yearsNum = row.type === 'yearly' ? Number(row.years) || 0 : 1;
          const isSkipped = rowSlots(row, yearsNum).some((s) => skipped.has(s));
          const slotId = fieldDomId(`manual.${row.id}.slot`);
          return (
            <li key={row.id} class="manual-row">
              <div class="manual-head">
                <span class="manual-kind">{row.type === 'once' ? '1回' : '毎年'}</span>
                <button type="button" class="btn btn-small" onClick={() => actions.removeManual(row.id)} aria-label={`${i + 1}行目を削除`}>
                  削除
                </button>
              </div>
              <div class="manual-fields">
                <div class="field">
                  <label for={slotId} class="field-label">
                    {row.type === 'once' ? '時期' : '開始の時期'}
                  </label>
                  <select id={slotId} value={String(slot)} onChange={(e) => actions.setManual(row.id, { slot: Number(e.currentTarget.value) })}>
                    {options(slot)}
                  </select>
                </div>
                <NumberField
                  field={`manual.${row.id}.amount`}
                  label={row.type === 'once' ? '金額' : '毎年の金額'}
                  unit="万円"
                  spec={MANUAL_AMOUNT_SPEC}
                  value={row.amount}
                  onInput={(t) => actions.setManual(row.id, { amount: t })}
                  messages={messagesFor(msgs, `manual.${row.id}.amount`)}
                />
                {row.type === 'yearly' && (
                  <NumberField
                    field={`manual.${row.id}.years`}
                    label="年数"
                    unit="年"
                    spec={MANUAL_YEARS_SPEC}
                    value={row.years}
                    onInput={(t) => actions.setManual(row.id, { years: t })}
                    messages={messagesFor(msgs, `manual.${row.id}.years`)}
                  />
                )}
              </div>
              <FieldMessages id={`manual-${row.id}-msg`} messages={messagesFor(msgs, `manual.${row.id}`)} />
              {isSkipped && <TextMessage level="warn" text={W04} />}
            </li>
          );
        })}
      </ul>
      <div class="button-row">
        <button type="button" class="btn btn-add" disabled={rows.length >= MAX_MANUAL_ROWS} onClick={() => add('once')}>
          ＋ 1回を足す
        </button>
        <button type="button" class="btn btn-add" disabled={rows.length >= MAX_MANUAL_ROWS} onClick={() => add('yearly')}>
          ＋ 毎年を足す
        </button>
      </div>
      {overruns.map((o) => (
        <TextMessage key={`${o.kind}-${o.slot}`} level="warn" text={W03(slotLabel(o.slot, thisYear), o.exceed)} />
      ))}
    </div>
  );
}
