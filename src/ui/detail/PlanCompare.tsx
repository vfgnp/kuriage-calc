// G-1 計画の比較（OUT-31）。得する額がいちばん大きい列をアクセント色で強調する。
import type { ComponentChildren } from 'preact';
import type { CalcOutput } from '../../domain/types';
import { useApp } from '../context';
import { DASH, gain as fmtGain, payoff, slotLabel, yen } from '../format';
import { COMPARE_ROWS, PLAN_NAME, W03, W04 } from '../text';
import { PLAN_KEYS, planViews, type PlanView } from './plans';

export function PlanCompare({ out }: { out: CalcOutput }) {
  const { thisYear, state } = useApp();
  const c = state.result.outputInput.value?.currentMonth ?? 1;
  const views = planViews(out);
  const maxGain = Math.max(...PLAN_KEYS.map((k) => views[k]?.gain ?? 0));
  const isBest = (v: PlanView | null) => v !== null && maxGain > 1e-6 && v.gain >= maxGain - 1e-6;

  const notes = (v: PlanView): string[] => {
    const list: string[] = [];
    for (const o of v.overruns) list.push(W03(slotLabel(o.slot, thisYear), o.exceed));
    if (v.skipped.length) list.push(W04);
    if (v.result.deductionStopYear !== null) list.push(`${thisYear + v.result.deductionStopYear}年から控除なし（10年要件）`);
    if (v.approx) list.push('近似');
    return list;
  };

  type Row = { name: string; cell: (v: PlanView) => ComponentChildren };
  const rows: Row[] = [
    {
      name: COMPARE_ROWS.prepay,
      cell: (v) =>
        v.result.executed.length === 0 ? (
          'なし'
        ) : (
          <ul class="cell-list">
            {v.result.executed.map((p) => (
              <li key={p.slot}>
                {slotLabel(p.slot, thisYear)} {yen(p.amount)}
              </li>
            ))}
          </ul>
        ),
    },
    {
      name: COMPARE_ROWS.count,
      cell: (v) => `${v.result.executed.length}回・${yen(v.result.executed.reduce((s, p) => s + p.amount, 0))}`,
    },
    { name: COMPARE_ROWS.interest, cell: (v) => yen(v.result.interest) },
    { name: COMPARE_ROWS.deduction, cell: (v) => yen(v.result.deduction) },
    { name: COMPARE_ROWS.fees, cell: (v) => yen(v.result.fees) },
    { name: COMPARE_ROWS.net, cell: (v) => yen(v.result.net) },
    { name: COMPARE_ROWS.gain, cell: (v) => fmtGain(v.gain) },
    { name: COMPARE_ROWS.payoff, cell: (v) => payoff(v.result.payoffMonths, c, thisYear) },
    { name: COMPARE_ROWS.lump, cell: (v) => yen(v.result.lump) },
    {
      name: COMPARE_ROWS.notes,
      cell: (v) => {
        const n = notes(v);
        return n.length ? (
          <ul class="cell-list">
            {n.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        ) : (
          DASH
        );
      },
    },
  ];

  return (
    <div class="detail-block">
      <h3 class="sub-title">計画の比較</h3>
      <div class="table-scroll" tabIndex={0} role="region" aria-label="計画の比較（横にスクロールできます）">
        <table class="compare-table">
          <thead>
            <tr>
              <th scope="col" class="sticky-col">
                <span class="sr-only">項目</span>
              </th>
              {PLAN_KEYS.map((k) => (
                <th key={k} scope="col" class={isBest(views[k]) ? 'is-best' : ''}>
                  {PLAN_NAME[k]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <th scope="row" class="sticky-col">
                  {r.name}
                </th>
                {PLAN_KEYS.map((k) => {
                  const v = views[k];
                  return (
                    <td key={k} class={isBest(v) ? 'is-best' : ''}>
                      {v ? r.cell(v) : DASH}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
