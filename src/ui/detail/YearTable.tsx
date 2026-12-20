// G-3 年ごとの明細（OUT-32）。タブで計画を切り替える（計算はし直さない）。
import type { YearTab } from '../../app/ports';
import type { CalcOutput, YearRow } from '../../domain/types';
import { useApp } from '../context';
import { detail, rate, rateNumber, yearLabel } from '../format';
import { PLAN_NAME } from '../text';
import { PLAN_KEYS, planViews } from './plans';

function rateCell(r: YearRow) {
  return Math.abs(r.rateFirst - r.rateLast) < 1e-12 ? rate(r.rateFirst) : `${rateNumber(r.rateFirst)}→${rate(r.rateLast)}`;
}

function paymentCell(r: YearRow) {
  return Math.abs(r.paymentFirst - r.paymentLast) < 0.05 ? detail(r.paymentFirst) : `${detail(r.paymentFirst)}→${detail(r.paymentLast)}`;
}

export function YearTable({ out }: { out: CalcOutput }) {
  const { state, actions, thisYear } = useApp();
  const views = planViews(out);
  const selected: YearTab = views[state.ui.yearTab.value] ? state.ui.yearTab.value : 'budget';
  const rows = views[selected]?.result.years ?? [];

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const keys = PLAN_KEYS.filter((k) => views[k]);
    const i = keys.indexOf(selected);
    const next = keys[(i + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length];
    if (next) {
      actions.setYearTab(next);
      document.getElementById(`tab-${next}`)?.focus();
    }
  };

  return (
    <div class="detail-block">
      <h3 class="sub-title">年ごとの明細</h3>
      <div class="tabs" role="tablist" aria-label="明細を見る計画" onKeyDown={onKey}>
        {PLAN_KEYS.map((k) => (
          <button
            key={k}
            id={`tab-${k}`}
            type="button"
            role="tab"
            class="tab"
            aria-selected={k === selected}
            aria-controls="year-panel"
            tabIndex={k === selected ? 0 : -1}
            disabled={!views[k]}
            onClick={() => actions.setYearTab(k)}
          >
            {PLAN_NAME[k]}
          </button>
        ))}
      </div>
      <div id="year-panel" role="tabpanel" aria-labelledby={`tab-${selected}`}>
        <p class="hint">金額の単位は万円（小数第1位まで）</p>
        <div class="table-scroll" tabIndex={0} role="region" aria-label="年ごとの明細（横にスクロールできます）">
          <table class="year-table">
            <thead>
              <tr>
                <th scope="col" class="sticky-col">
                  年
                </th>
                <th scope="col">金利</th>
                <th scope="col">毎月の返済額</th>
                <th scope="col">利息</th>
                <th scope="col">元金の返済</th>
                <th scope="col">繰上返済</th>
                <th scope="col">年末の残高</th>
                <th scope="col">未払利息</th>
                <th scope="col">控除額</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.calendarYear}>
                  <th scope="row" class="sticky-col">
                    {yearLabel(r.calendarYear, thisYear)}
                  </th>
                  <td>{rateCell(r)}</td>
                  <td>{paymentCell(r)}</td>
                  <td>{detail(r.interest)}</td>
                  <td>{detail(r.principal)}</td>
                  <td>{detail(r.prepayment)}</td>
                  <td>{detail(r.endBalance)}</td>
                  <td>{detail(r.endUnpaid)}</td>
                  <td>{r.deductionStopped ? '0（10年要件）' : detail(r.deduction)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
