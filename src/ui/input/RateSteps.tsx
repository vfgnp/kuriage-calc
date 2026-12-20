// F-2 金利の予想（IN-11、IN-12）と階段グラフ（OUT-22）。
import { MAX_RATE_ROWS, RATE_FROM_SPEC, RATE_SPEC } from '../../app/helpers';
import { FieldMessages } from '../common/FieldMessages';
import { NumberField } from '../common/NumberField';
import { fieldDomId, focusAfterRender, useApp } from '../context';
import { messagesFor } from './fields';
import { RateChart } from './RateChart';

export function RateSteps() {
  const { state, actions } = useApp();
  const rows = state.input.raw.value.rates;
  const msgs = state.input.messages.value;

  return (
    <fieldset class="group">
      <legend>
        <h3>金利の予想</h3>
      </legend>
      <table class="rate-table">
        <thead>
          <tr>
            <th scope="col">何年後から</th>
            <th scope="col">金利</th>
            <th scope="col">
              <span class="sr-only">操作</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.id}>
              <td>
                <NumberField
                  field={`rates.${row.id}.fromYear`}
                  label={`${i + 1}行目 何年後から`}
                  hiddenLabel
                  unit="年後"
                  spec={RATE_FROM_SPEC}
                  value={i === 0 ? '0' : row.fromYear}
                  readOnly={i === 0}
                  onInput={(t) => actions.setRate(row.id, 'fromYear', t)}
                  onBlur={actions.sortRates}
                  messages={messagesFor(msgs, `rates.${row.id}.fromYear`)}
                />
              </td>
              <td>
                <NumberField
                  field={`rates.${row.id}.rate`}
                  label={`${i + 1}行目 金利`}
                  hiddenLabel
                  unit="%"
                  spec={RATE_SPEC}
                  value={row.rate}
                  onInput={(t) => actions.setRate(row.id, 'rate', t)}
                  messages={messagesFor(msgs, `rates.${row.id}.rate`)}
                />
              </td>
              <td class="row-action">
                {i > 0 && (
                  <button type="button" class="btn btn-small" onClick={() => actions.removeRate(row.id)} aria-label={`${i + 1}行目を削除`}>
                    削除
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <FieldMessages id="rates-msg" messages={messagesFor(msgs, 'rates')} />
      <button
        type="button"
        class="btn btn-add"
        disabled={rows.length >= MAX_RATE_ROWS}
        onClick={() => {
          // 足した行の「何年後から」にフォーカスを移す
          const id = actions.addRate();
          if (id) focusAfterRender(fieldDomId(`rates.${id}.fromYear`));
        }}
      >
        ＋ 行を足す
      </button>
      <RateChart />
    </fieldset>
  );
}
