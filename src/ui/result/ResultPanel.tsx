// B〜E 結果：計算中の表示、見出し、指標、時期ごとの得する額。
import type { CalcOutput } from '../../domain/types';
import { fieldDomId, useApp } from '../context';
import { DASH, detail, exceedsYear, rate as fmtRate, slotLabel, yen } from '../format';
import { CALCULATING, E09, FIELD_LABEL, HEADLINE, I01, I02, KPI, PAYMENT_SHORT, S02, S03 } from '../text';
import { DeductionView, DeductionViewPending } from './DeductionView';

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
      <p class="headline-gain">{ok ? yen(plan.gain) : '0万円'}</p>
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
          {HEADLINE.singleOnly(slotLabel(singleFirst.slot, thisYear), singleFirst.amount, yen(single.gain))}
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

/** 毎月の返済額が最初の利息に足りないとき（W-02）、結果の上に残高の桁を確かめるよう出す。 */
function PaymentShortNotice() {
  const { state } = useApp();
  const v = state.input.validation.value;
  const input = v.input;
  if (!input || input.monthlyPayment === null || !v.messages.some((m) => m.code === 'W-02')) return null;
  const rate0 = input.rates[0]?.annualRate ?? 0;
  const interest = (input.balance * rate0) / 12;
  return (
    <div class="notice notice-strong" role="note">
      <p class="notice-title">{PAYMENT_SHORT.title}</p>
      <p>{PAYMENT_SHORT.body(yen(input.balance), `${detail(interest)}万円`, `${detail(input.monthlyPayment)}万円`)}</p>
      <button type="button" class="link-button" onClick={() => document.getElementById(fieldDomId('balance'))?.focus()}>
        {PAYMENT_SHORT.toBalance}
      </button>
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

function Kpi({ name, value, sub, wide }: { name: string; value: string; sub?: string; wide?: boolean }) {
  return (
    <div class={`kpi${wide ? ' kpi-wide' : ''}`}>
      <p class="kpi-name">{name}</p>
      <p class="kpi-value">{value}</p>
      {sub && <p class="kpi-sub">{sub}</p>}
    </div>
  );
}

function KpiGrid({ out, blocked }: { out: CalcOutput | null; blocked: boolean }) {
  const { state, thisYear } = useApp();
  const input = state.result.outputInput.value;
  const show = !blocked && out !== null && input !== null;
  const ok = show && profitable(out);
  const base = out?.base;
  const best = ok ? out.budget.result : base;
  const balance = input?.balance ?? 0;
  const fromTo = (a: number, b: number) => (ok ? KPI.fromTo(yen(a), yen(b)) : yen(a));
  return (
    <div class="kpis">
      <Kpi
        wide
        name={KPI.total}
        value={show && base && best ? fromTo(balance + base.net, balance + best.net) : DASH}
        sub={KPI.totalSub}
      />
      <Kpi
        name={KPI.interest}
        value={show && base && best ? yen(base.interest - best.interest) : DASH}
        {...(show && base && best ? { sub: fromTo(base.interest, best.interest) } : {})}
      />
      <Kpi
        name={KPI.deduction}
        value={show && base && best ? yen(base.deduction - best.deduction) : DASH}
        {...(show && base && best ? { sub: fromTo(base.deduction, best.deduction) } : {})}
      />
      <Kpi
        name={KPI.exceeds}
        value={show ? exceedsYear(out.rateExceedsYear, thisYear) : DASH}
        sub={KPI.exceedsSub(fmtRate(input?.deduction.rate ?? 0))}
      />
      <Kpi name={KPI.lump} value={show && base && best ? fromTo(base.lump, best.lump) : DASH} sub={KPI.lumpSub} />
    </div>
  );
}

export function ResultPanel() {
  const { state } = useApp();
  const { output, running, slow, error } = state.result;
  const errorFields = state.input.errorFields.value;
  const blocked = errorFields.length > 0;
  const out = output.value;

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
      {!blocked && <PaymentShortNotice />}
      <div class={`result-body${slow.value ? ' is-dim' : ''}`}>
        {blocked ? <ErrorHeadline fields={errorFields} /> : out ? <Headline out={out} /> : <PendingHeadline />}
        <KpiGrid out={out} blocked={blocked} />
        {!blocked && out ? <DeductionView out={out} ok={profitable(out)} /> : <DeductionViewPending />}
      </div>
    </section>
  );
}
