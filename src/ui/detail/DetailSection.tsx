// G くわしく見る：開閉（G-0）と、計画の比較・自分の計画・明細・シナリオ比較・控除の上限の計算補助。
import { taxLimitFrom } from '../../app/helpers';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { GainBars } from '../result/GainBars';
import { useApp } from '../context';
import { useField } from '../input/InputPanel';
import { HINT } from '../text';
import { ManualPlanEditor } from './ManualPlanEditor';
import { PlanCompare } from './PlanCompare';
import { ScenarioCompare } from './ScenarioCompare';
import { YearTable } from './YearTable';

function TaxLimitHelper() {
  const { state, actions } = useApp();
  const f = useField();
  const value = taxLimitFrom(state.input.raw.value);
  return (
    <div class="detail-block">
      <h3 class="sub-title">控除の上限の計算補助</h3>
      <div class="helper-fields">
        {f('incomeTax', '万円', { hint: HINT.incomeTax })}
        {f('taxableIncome', '万円')}
      </div>
      {value !== null && (
        <div class="helper-result">
          <p>
            上限 ＝ 所得税額 ＋ min(課税総所得金額 × 5%, 9.75万円) ＝ <strong>{value}万円</strong>
          </p>
          <button type="button" class="btn" onClick={actions.applyTaxLimit}>
            上限に入れる
          </button>
        </div>
      )}
    </div>
  );
}

export function DetailSection() {
  const { state, actions } = useApp();
  const open = state.ui.detailOpen.value;
  const out = state.result.output.value;
  const blocked = state.input.errorFields.value.length > 0;

  return (
    <section class="panel detail-panel" aria-labelledby="h-detail">
      <h2 id="h-detail" class="detail-heading">
        <button type="button" class="detail-toggle" aria-expanded={open} aria-controls="detail-body" onClick={actions.toggleDetail}>
          <span class="chevron" aria-hidden="true">
            {open ? '▾' : '▸'}
          </span>
          くわしく見る
        </button>
      </h2>
      {open && (
        <div id="detail-body" class="detail-body">
          <ErrorBoundary>
            {out && !blocked ? <PlanCompare out={out} /> : null}
          </ErrorBoundary>
          <ErrorBoundary>{out && !blocked ? <div class="detail-block"><GainBars out={out} /></div> : null}</ErrorBoundary>
          <ErrorBoundary>
            <ManualPlanEditor out={blocked ? null : out} />
          </ErrorBoundary>
          <ErrorBoundary>{out && !blocked ? <YearTable out={out} /> : null}</ErrorBoundary>
          <ErrorBoundary>{out && !blocked ? <ScenarioCompare out={out} /> : null}</ErrorBoundary>
          <ErrorBoundary>
            <TaxLimitHelper />
          </ErrorBoundary>
        </div>
      )}
    </section>
  );
}
