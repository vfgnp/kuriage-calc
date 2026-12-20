// G-4 シナリオ比較（OUT-33）と G-5 答えが変わる金利の幅（OUT-34）。
import type { RobustnessResult, ShiftResult } from '../../calc';
import type { CalcOutput, Schedule } from '../../domain/types';
import { useApp } from '../context';
import { gain as fmtGain, shift as fmtShift, slotLabel, yen } from '../format';
import { CALCULATING, S02, S03 } from '../text';

const slotName = (k: number | null) => (k === null ? '繰上返済しない' : k === 0 ? '今すぐ' : `${k}年後`);

function directionLine(dir: 'up' | 'down', r: ShiftResult, hasPlan: boolean): string | null {
  const sign = dir === 'up' ? '+' : '−';
  const verb = dir === 'up' ? '上がる' : '下がる';
  const parts: string[] = [];
  if (r.singleSlotChanges !== null)
    parts.push(`金利の予想全体が ${sign}${fmtShift(r.singleSlotChanges)} ${verb}と、最適は『${slotName(r.newSlot)}』に変わります`);
  if (hasPlan && r.planGainNonPositive !== null)
    parts.push(`${sign}${fmtShift(r.planGainNonPositive)} ${verb}と、今の計画は得でなくなります`);
  return parts.length ? parts.join('。') : null;
}

export function rangeLines(range: RobustnessResult['range'], hasPlan: boolean): string[] {
  const up = directionLine('up', range.up, hasPlan);
  const down = directionLine('down', range.down, hasPlan);
  if (!up && !down) {
    return [
      range.downLimit >= 0.03 - 1e-9
        ? '±3% の範囲では答えは変わりません'
        : `+3%〜−${fmtShift(range.downLimit)}（金利0%）の範囲では答えは変わりません`,
    ];
  }
  return [
    up ?? '金利の予想全体が +3% まで上がっても、答えは変わりません',
    down ??
      (range.downLimit > 0
        ? `金利の予想全体が −${fmtShift(range.downLimit)} まで下がっても、答えは変わりません`
        : '金利がすでに0%のため、下がる場合は調べていません'),
  ];
}

function planSummary(s: Schedule, thisYear: number) {
  if (s.length === 0) return 'しない';
  return s.map((p) => `${slotLabel(p.slot, thisYear)} ${yen(p.amount)}`).join('、');
}

export function ScenarioCompare({ out }: { out: CalcOutput }) {
  const { state, thisYear } = useApp();
  const { robust, robustBasedOn, outputId, robustRunning, robustError } = state.result;
  const saved = state.scenarios.list.value;
  const r = robust.value;
  const stale = r === null || robustBasedOn.value !== outputId.value;
  const hasPlan = out.budget.schedule.length > 0 && out.budget.gain > 1e-6;

  return (
    <div class={`detail-block${stale && r ? ' is-dim' : ''}`}>
      <h3 class="sub-title">シナリオ比較</h3>
      <p class="calculating" aria-live="polite">
        {robustRunning.value ? CALCULATING : ''}
      </p>
      {robustError.value && (
        <p class="msg msg-error">
          <span aria-hidden="true">× </span>
          {robustError.value === 'timeout' ? S02 : S03}
        </p>
      )}
      {saved.length === 0 ? (
        <p class="hint">シナリオを保存すると、ここで金利の違いを比べられます</p>
      ) : (
        <div class="table-scroll" tabIndex={0} role="region" aria-label="シナリオ比較（横にスクロールできます）">
          <table class="scenario-table">
            <thead>
              <tr>
                <th scope="col" class="sticky-col">
                  シナリオ名
                </th>
                <th scope="col">今の計画の得する額</th>
                <th scope="col">その金利での最善</th>
                <th scope="col">後悔額</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row" class="sticky-col">
                  今の入力
                </th>
                <td>{fmtGain(out.budget.gain)}</td>
                <td>
                  {planSummary(out.budget.schedule, thisYear)}
                  <br />
                  {fmtGain(out.budget.gain)}
                </td>
                <td>0万円</td>
              </tr>
              {r?.scenarios.map((row) => (
                <tr key={row.id}>
                  <th scope="row" class="sticky-col">
                    {row.name}
                  </th>
                  <td>{fmtGain(row.planGain)}</td>
                  <td>
                    {planSummary(row.bestSchedule, thisYear)}
                    <br />
                    {fmtGain(row.bestGain)}
                    {!row.bestExact && <small>（近似）</small>}
                  </td>
                  <td>{yen(row.regret)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3 class="sub-title">答えが変わる金利の幅</h3>
      {r ? (
        rangeLines(r.range, hasPlan).map((t) => (
          <p key={t} class="range-line">
            {t}
          </p>
        ))
      ) : (
        <p class="hint">{CALCULATING}</p>
      )}
    </div>
  );
}
