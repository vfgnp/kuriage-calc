// B〜E 結果：計算中の表示、見出し、指標、時期ごとの得する額。
import { SINGLE_MAX_SLOT, slotCount } from '../../app/helpers';
import type { CalcInput, CalcOutput } from '../../domain/types';
import { fieldDomId, useApp } from '../context';
import { DASH, exceedsYear, gain as fmtGain, rate as fmtRate, slotLabel, yen } from '../format';
import { CALCULATING, E09, FIELD_LABEL, HEADLINE, I01, I02, KPI, S02, S03 } from '../text';
import { GainBars, GainBarsPending } from './GainBars';

/** 得になる計画か（丸めの誤差より大きく得するときだけ）。 */
export const GAIN_TOL = 1e-6;
export const profitable = (out: CalcOutput) => out.budget.gain > GAIN_TOL && out.budget.schedule.length > 0;

function ErrorHeadline({ fields }: { fields: ReadonlyArray<string> }) {
  const names = fields.map((f) => FIELD_LABEL[f] ?? f);
  return (
    <div class="headline">
      <h2 class="headline-title headline-error">
        <button
          type="button"
          class="link-button"
          onClick={() => {
            const first = fields[0];
            if (first) document.getElementById(fieldDomId(first))?.focus();
          }}
        >
          {E09(names.join('、'))}
        </button>
      </h2>
      <p class="headline-gain">{DASH}</p>
    </div>
  );
}

function Headline({ out }: { out: CalcOutput }) {
  const { thisYear } = useApp();
  const plan = out.budget;
  const ok = profitable(out);
  const n = plan.schedule.length;
  const first = plan.schedule[0];
  let title: string = HEADLINE.none;
  if (ok && n === 1 && first) title = first.slot === 0 ? HEADLINE.now : HEADLINE.at(slotLabel(first.slot, thisYear));
  else if (ok && n >= 2) title = HEADLINE.split(n);

  const single = out.single;
  const singleFirst = single.schedule[0];
  const notices: string[] = [];
  if (!plan.exact && plan.approxReason) notices.push(I01(plan.approxReason));
  if (plan.result.deductionStopYear !== null) notices.push(I02(thisYear + plan.result.deductionStopYear));

  return (
    <div class="headline">
      <h2 class="headline-title">{title}</h2>
      <p class="headline-gain">{ok ? fmtGain(plan.gain) : '0万円'}</p>
      <p class="headline-note">{HEADLINE.gainNote}</p>
      {ok && n === 1 && first && <p class="headline-plan">{HEADLINE.repay(first.amount)}</p>}
      {ok && n >= 2 && (
        <ul class="headline-list">
          {plan.schedule.map((p) => (
            <li key={p.slot}>
              <span>{slotLabel(p.slot, thisYear)}</span> <span class="num">{yen(p.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      {ok && n >= 2 && singleFirst && single.gain > GAIN_TOL && (
        <p class="headline-single">
          {HEADLINE.singleOnly(slotLabel(singleFirst.slot, thisYear), singleFirst.amount, fmtGain(single.gain))}
        </p>
      )}
      {notices.map((t) => (
        <p key={t} class="notice">
          {t}
        </p>
      ))}
    </div>
  );
}

/** 最初の結果が届くまでの見出し。結果と同じ行の並びにして、届いたときに下の表示がずれないようにする（CLS）。 */
function PendingHeadline() {
  return (
    <div class="headline" aria-hidden="true">
      <p class="headline-title">{CALCULATING}</p>
      <p class="headline-gain is-pending">−</p>
      <p class="headline-note">{HEADLINE.gainNote}</p>
      <p class="headline-plan">&nbsp;</p>
    </div>
  );
}

function Kpi({ name, value, sub }: { name: string; value: string; sub?: string }) {
  return (
    <div class="kpi">
      <p class="kpi-name">{name}</p>
      <p class="kpi-value">{value}</p>
      {sub && <p class="kpi-sub">{sub}</p>}
    </div>
  );
}

function KpiGrid({ out, blocked }: { out: CalcOutput | null; blocked: boolean }) {
  const { state, thisYear } = useApp();
  const show = !blocked && out !== null;
  const ok = show && profitable(out);
  const deductionRate = state.result.outputInput.value?.deduction.rate ?? 0;
  return (
    <div class="kpis">
      <Kpi name={KPI.baseNet} value={show ? yen(out.base.net) : DASH} sub={KPI.netSub} />
      <Kpi name={KPI.bestNet} value={ok ? yen(out.budget.result.net) : DASH} sub={KPI.netSub} />
      <Kpi
        name={KPI.deduction}
        value={show ? yen(ok ? out.budget.result.deduction : out.base.deduction) : DASH}
        {...(show ? { sub: KPI.deductionSub(yen(out.base.deduction)) } : {})}
      />
      <Kpi
        name={KPI.exceeds}
        value={show ? exceedsYear(out.rateExceedsYear, thisYear) : DASH}
        sub={KPI.exceedsSub(fmtRate(deductionRate))}
      />
      <Kpi name={KPI.baseLump} value={show ? yen(out.base.lump) : DASH} sub={KPI.lumpSub} />
      <Kpi name={KPI.bestLump} value={ok ? yen(out.budget.result.lump) : DASH} sub={KPI.lumpSub} />
    </div>
  );
}

/** 時期ごとの得する額の行数の見込み（1回だけの最適と同じ数え方：最大 SINGLE_MAX_SLOT + 1 行、予算がなければ0行）。 */
function pendingBarCount(i: CalcInput): number {
  if (i.annualBudget <= 0 || i.totalBudget <= 0) return 0;
  return Math.min(slotCount(i.termMonths, i.currentMonth), SINGLE_MAX_SLOT + 1);
}

export function ResultPanel() {
  const { state } = useApp();
  const { output, running, slow, error } = state.result;
  const errorFields = state.input.errorFields.value;
  const blocked = errorFields.length > 0;
  const out = output.value;
  const pendingInput = out ? null : state.input.validation.value.input;

  return (
    <section class="panel result-panel" aria-labelledby="h-result" aria-busy={running.value}>
      <h2 id="h-result" class="sr-only">
        結果
      </h2>
      <p class="calculating" aria-live="polite">
        {running.value ? CALCULATING : ''}
      </p>
      {error.value && !blocked && (
        <p class="msg msg-error" role="alert">
          <span aria-hidden="true">× </span>
          {error.value === 'timeout' ? S02 : S03}
        </p>
      )}
      <div class={`result-body${slow.value ? ' is-dim' : ''}`}>
        {blocked ? <ErrorHeadline fields={errorFields} /> : out ? <Headline out={out} /> : <PendingHeadline />}
        <KpiGrid out={out} blocked={blocked} />
        {!blocked && out && <GainBars out={out} />}
        {!blocked && !out && pendingInput && <GainBarsPending count={pendingBarCount(pendingInput)} />}
      </div>
    </section>
  );
}
