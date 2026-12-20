// 住宅ローン控除の満額ライン：年末の残高（しない場合・最適な計画）と、控除を満額もらえる残高の線、
// 毎年もらえる控除額を並べて、「どこまで返しても控除が減らないか」を見せる。
// 読み上げ用に、同じ内容の表を画面外に置く。
import { useState } from 'preact/hooks';
import { fullDeductionAmount, fullDeductionBalance, fullDeductionBy } from '../../app/helpers';
import type { CalcOutput, YearRow } from '../../domain/types';
import { useApp } from '../context';
import { detail, rate as fmtRate, slotShort, yen } from '../format';
import { DEDUCTION_VIEW as T } from '../text';

const W = 330;
const H = 236;
/** 右の余白は、線の端に書く名前と残高のため。 */
const PAD = { l: 44, r: 80, t: 30, b: 40 };
const BH = 160;
const BPAD = { l: 44, r: 80, t: 30, b: 40 };
/** 線の端の名前どうしが重ならない最小の間隔。 */
const LABEL_GAP = 24;

/** 控除の期間のあと、何年分まで残高を描くか。 */
const AFTER_YEARS = 3;
/** 控除がないときに描く年数。 */
const NO_DEDUCTION_YEARS = 10;

const roundDown = (v: number, step: number) => Math.floor(v / step) * step;
const roundUp = (v: number, step: number) => Math.ceil(v / step) * step;

/** 控除の期間の中で、年末の残高が初めて満額ラインを下回る年。下回らなければ null。 */
export function firstBelow(years: ReadonlyArray<YearRow>, line: number, dedYears: number): number | null {
  for (const y of years) if (y.calendarYear < dedYears && y.endBalance < line - 1e-6) return y.calendarYear;
  return null;
}

/** 最初の結果が届くまでの枠。結果と同じ高さを先に取っておき、届いたときに下の表示がずれないようにする（CLS）。 */
export function DeductionViewPending() {
  return (
    <div class="deduction-view" aria-hidden="true">
      <h3 class="sub-title">{T.title}</h3>
      <p class="chart-tip">&nbsp;</p>
      <svg viewBox={`0 0 ${W} ${H}`} class="chart-svg" />
      <svg viewBox={`0 0 ${W} ${BH}`} class="chart-svg" />
    </div>
  );
}

/** ok = 繰上返済で得になる計画があるか（ないときは「しない場合」だけを描く）。 */
export function DeductionView({ out, ok }: { out: CalcOutput; ok: boolean }) {
  const { state, thisYear } = useApp();
  const [active, setActive] = useState<number | null>(null);
  const input = state.result.outputInput.value;
  if (!input) return <DeductionViewPending />;

  const ded = input.deduction;
  const line = fullDeductionBalance(ded);
  const full = fullDeductionAmount(ded);
  const base = out.base.years;
  const plan = ok ? out.budget.result.years : null;

  const want = line === null ? NO_DEDUCTION_YEARS : ded.years + AFTER_YEARS;
  const n = Math.max(1, Math.min(base.length, want));
  const baseY = base.slice(0, n);
  const planY = plan ? plan.slice(0, n) : null;
  const dedN = line === null ? 0 : Math.min(ded.years, n);

  // 残高の目盛り：線と残高がすべて入る範囲。0 から始めず、差が見える高さにする
  const values = [...baseY.map((y) => y.endBalance), ...(planY ?? []).map((y) => y.endBalance), ...(line === null ? [] : [line])];
  const hi = Math.max(...values, 1);
  const lo = Math.min(...values, hi);
  const step = hi - lo > 2000 ? 500 : hi - lo > 500 ? 100 : 50;
  const yMax = roundUp(hi + (hi - lo) * 0.08 + 1, step);
  const yMin = Math.max(0, roundDown(lo - (hi - lo) * 0.15, step));

  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const bw = plotW / n;
  const xOf = (i: number) => PAD.l + (i + 0.5) * bw;
  const yOf = (v: number) => PAD.t + plotH - ((Math.min(Math.max(v, yMin), yMax) - yMin) / (yMax - yMin)) * plotH;
  const path = (rows: ReadonlyArray<YearRow>) => rows.map((r, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(r.endBalance).toFixed(1)}`).join(' ');

  // 控除額の目盛り
  const bPlotH = BH - BPAD.t - BPAD.b;
  const dMax = Math.max(full, ...baseY.slice(0, dedN).map((y) => y.deduction), 0.1) * 1.2;
  const dOf = (v: number) => BPAD.t + bPlotH - (Math.max(0, v) / dMax) * bPlotH;

  const tickEvery = n > 20 ? 5 : n > 10 ? 2 : 1;
  const yearOf = (i: number) => thisYear + (baseY[i]?.calendarYear ?? i);

  const baseBelow = line === null ? null : firstBelow(baseY, line, ded.years);
  const planBelow = line === null || !planY ? null : firstBelow(planY, line, ded.years);
  const lost = ok ? out.base.deduction - out.budget.result.deduction : 0;
  const saved = ok ? out.base.interest - out.budget.result.interest : 0;

  const tip =
    active === null
      ? T.tipIdle(yen(input.balance))
      : T.tip(
          yearOf(active),
          yen(baseY[active]?.endBalance ?? 0),
          planY ? yen(planY[active]?.endBalance ?? 0) : null,
          active < dedN ? detail(baseY[active]?.deduction ?? 0) : null,
          active < dedN && planY ? detail(planY[active]?.deduction ?? 0) : null,
        );

  // 線の端の名前と残高。2本が近いときは上下に離す
  const last = n - 1;
  const endBase = yOf(baseY[last]?.endBalance ?? 0);
  const endPlan = planY ? yOf(planY[last]?.endBalance ?? 0) : null;
  let lb = endBase;
  let lp = endPlan;
  if (lp !== null && Math.abs(lb - lp) < LABEL_GAP) {
    const mid = (lb + lp) / 2;
    const up = lb <= lp;
    lb = mid + (up ? -LABEL_GAP / 2 : LABEL_GAP / 2);
    lp = mid + (up ? LABEL_GAP / 2 : -LABEL_GAP / 2);
  }
  const xEnd = xOf(last) + 8;

  // 繰上返済する時期の注釈（最適な計画の点の下に「↑◯万円返す」）
  const prepays = planY ? out.budget.schedule.filter((x) => x.slot < n && planY[x.slot]) : [];

  // 控除の合計（控除の期間の分）
  const sum = (rows: ReadonlyArray<YearRow>) => rows.slice(0, dedN).reduce((a, r) => a + r.deduction, 0);

  return (
    <div class="deduction-view">
      <h3 class="sub-title">{T.title}</h3>
      <ul class="legend">
        <li>
          <span class="swatch swatch-base" aria-hidden="true" />
          {T.base}
        </li>
        {planY && (
          <li>
            <span class="swatch swatch-plan" aria-hidden="true" />
            {T.plan}
          </li>
        )}
        {line !== null && (
          <li>
            <span class="swatch swatch-line" aria-hidden="true" />
            {T.lineLegend(yen(line), detail(full))}
          </li>
        )}
        {prepays.length >= 2 && (
          <li>
            <span class="swatch swatch-guide" aria-hidden="true" />
            {T.prepayLegend(prepays.map((x) => `${slotShort(x.slot, thisYear)} ${yen(x.amount)}`).join('、'))}
          </li>
        )}
        {dedN > 0 && (
          <li>
            <span class="swatch swatch-band" aria-hidden="true" />
            {T.band(yearOf(dedN - 1))}
          </li>
        )}
      </ul>
      <p class="chart-tip" aria-live="polite">
        {tip}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        class="chart-svg"
        role="img"
        aria-label={T.balanceLabel}
        aria-describedby="deduction-table"
        onMouseLeave={() => setActive(null)}
      >
        {dedN > 0 && <rect x={PAD.l} y={PAD.t} width={dedN * bw} height={plotH} class="ded-band" />}
        <text x={4} y={14} class="axis-title">
          {T.balanceAxis}
        </text>
        <text x={PAD.l + plotW / 2} y={H - 4} class="axis-title" text-anchor="middle">
          {T.yearAxis}
        </text>
        <line x1={PAD.l} x2={W - PAD.r} y1={PAD.t + plotH} y2={PAD.t + plotH} class="axis" />
        {[yMax, yMin].map((v) =>
          // 満額ラインの目盛りと重なるときは省く
          line !== null && Math.abs(yOf(v) - yOf(line)) < 12 ? null : (
            <text key={v} x={PAD.l - 4} y={yOf(v) + 4} class="tick" text-anchor="end">
              {T.man(v)}
            </text>
          ),
        )}
        {baseY.map((_, i) =>
          i % tickEvery === 0 ? (
            <text key={`t${i}`} x={xOf(i)} y={PAD.t + plotH + 15} class="tick" text-anchor="middle">
              {i === 0 ? T.thisYear : `${yearOf(i)}`}
            </text>
          ) : null,
        )}
        {line !== null && (
          <g>
            <line x1={PAD.l} x2={xOf(last) + bw / 2} y1={yOf(line)} y2={yOf(line)} class="ref-line" />
            <text x={PAD.l - 4} y={yOf(line) + 4} class="ref-tick" text-anchor="end">
              {T.man(Math.round(line))}
            </text>
          </g>
        )}
        <path d={path(baseY)} class="line-base" />
        {planY && <path d={path(planY)} class="line-plan" />}
        {baseY.map((r, i) => (
          <circle key={`b${i}`} cx={xOf(i)} cy={yOf(r.endBalance)} r={active === i ? 3.5 : 2} class="dot-base" />
        ))}
        {planY?.map((r, i) => (
          <circle key={`p${i}`} cx={xOf(i)} cy={yOf(r.endBalance)} r={active === i ? 4 : 2.5} class="dot-plan" />
        ))}
        <text x={xEnd} y={lb - 2} class="end-label">
          <tspan class="end-name">{T.endBase}</tspan>
          <tspan x={xEnd} dy={13}>
            {(baseY[last]?.endBalance ?? 0) < 0.5 ? T.paidOff : yen(baseY[last]?.endBalance ?? 0)}
          </tspan>
        </text>
        {planY && lp !== null && (
          <text x={xEnd} y={lp - 2} class="end-label end-plan">
            <tspan class="end-name">{T.endPlan}</tspan>
            <tspan x={xEnd} dy={13}>
              {(planY[last]?.endBalance ?? 0) < 0.5 ? T.paidOff : yen(planY[last]?.endBalance ?? 0)}
            </tspan>
          </text>
        )}
        {planY &&
          prepays.map((x, k) => {
            // 最適な計画の点から下へ点線を引き、グラフの下の空いたところに返す額を書く（いちばん下の線なので、ほかの線と重ならない）
            const cx = xOf(x.slot);
            const cy = yOf(planY[x.slot]!.endBalance);
            const ty = PAD.t + plotH - 5;
            const labeled = prepays.length === 1 && k === 0;
            const anchor = cx < PAD.l + 60 ? 'start' : cx > xOf(last) - 60 ? 'end' : 'middle';
            return (
              <g key={`pp${x.slot}`}>
                <line x1={cx} x2={cx} y1={cy + 4} y2={PAD.t + plotH} class="prepay-guide" />
                {labeled && (
                  <text x={anchor === 'start' ? cx + 4 : anchor === 'end' ? cx - 4 : cx} y={ty} class="note-plan" text-anchor={anchor}>
                    {T.prepayNote(x.slot === 0, yen(x.amount))}
                  </text>
                )}
              </g>
            );
          })}
        {active !== null && <line x1={xOf(active)} x2={xOf(active)} y1={PAD.t} y2={PAD.t + plotH} class="cursor" />}
        {baseY.map((_, i) => (
          <rect
            key={`h${i}`}
            x={PAD.l + i * bw}
            y={PAD.t}
            width={bw}
            height={plotH}
            class="hit"
            onMouseEnter={() => setActive(i)}
            onClick={() => setActive(i)}
          />
        ))}
      </svg>

      {dedN > 0 && (
        <>
          <p class="chart-caption">{T.deductionTitle}</p>
          <svg viewBox={`0 0 ${W} ${BH}`} class="chart-svg" role="img" aria-label={T.deductionLabel} onMouseLeave={() => setActive(null)}>
            <text x={4} y={14} class="axis-title">
              {T.deductionAxis}
            </text>
            <text x={BPAD.l + (dedN * bw) / 2} y={BH - 4} class="axis-title" text-anchor="middle">
              {T.yearAxisDeduction}
            </text>
            <line x1={BPAD.l} x2={PAD.l + dedN * bw} y1={dOf(0)} y2={dOf(0)} class="axis" />
            <text x={PAD.l + dedN * bw + 8} y={BPAD.t + 10} class="end-label">
              <tspan class="end-name">{T.totalTitle}</tspan>
              <tspan x={PAD.l + dedN * bw + 8} dy={15}>
                {T.totalBase(yen(sum(baseY)))}
              </tspan>
              {planY && (
                <tspan x={PAD.l + dedN * bw + 8} dy={15} class="end-plan">
                  {T.totalPlan(yen(sum(planY)))}
                </tspan>
              )}
            </text>
            <text x={BPAD.l - 4} y={dOf(0) + 4} class="tick" text-anchor="end">
              0
            </text>
            {baseY.slice(0, dedN).map((r, i) => {
              const slot = bw * 0.8;
              const one = planY ? slot / 2 : slot;
              const x0 = PAD.l + i * bw + bw * 0.1;
              const p = planY?.[i];
              return (
                <g key={i} class={active === i ? 'is-active' : ''}>
                  <rect x={x0} y={dOf(r.deduction)} width={Math.max(1, one - 1)} height={dOf(0) - dOf(r.deduction)} class="bar-base" />
                  {p && <rect x={x0 + one} y={dOf(p.deduction)} width={Math.max(1, one - 1)} height={dOf(0) - dOf(p.deduction)} class="bar-plan" />}
                </g>
              );
            })}
            <line x1={BPAD.l} x2={PAD.l + dedN * bw} y1={dOf(full)} y2={dOf(full)} class="ref-line" />
            <text x={BPAD.l - 4} y={dOf(full) + 4} class="ref-tick" text-anchor="end">
              {detail(full)}
            </text>
            <text x={BPAD.l - 4} y={dOf(full) + 15} class="tick" text-anchor="end">
              {T.fullShort}
            </text>
            {baseY.slice(0, dedN).map((_, i) =>
              i % tickEvery === 0 ? (
                <text key={`t${i}`} x={xOf(i)} y={dOf(0) + 15} class="tick" text-anchor="middle">
                  {i === 0 ? T.thisYear : `${yearOf(i)}`}
                </text>
              ) : null,
            )}
            {baseY.slice(0, dedN).map((_, i) => (
              <rect
                key={`h${i}`}
                x={PAD.l + i * bw}
                y={BPAD.t}
                width={bw}
                height={bPlotH}
                class="hit"
                onMouseEnter={() => setActive(i)}
                onClick={() => setActive(i)}
              />
            ))}
          </svg>
        </>
      )}

      <ul class="deduction-notes">
        {line === null ? (
          <li>{T.noDeduction}</li>
        ) : (
          <>
            <li>
              {T.lineWhy(yen(line), detail(full), fullDeductionBy(ded) === 'cap' ? T.byCap(yen(ded.cap)) : T.byTax(ded.taxLimit, fmtRate(ded.rate)))}
            </li>
            <li>{T.when(T.base, baseBelow === null ? null : thisYear + baseBelow)}</li>
            {planY && <li>{T.when(T.plan, planBelow === null ? null : thisYear + planBelow)}</li>}
            {ok && <li>{lost > 0.05 ? T.tradeoff(yen(lost), yen(saved), yen(out.budget.gain)) : T.noLoss}</li>}
          </>
        )}
      </ul>

      <div class="sr-only">
        <table id="deduction-table">
          <caption>{T.tableCaption}</caption>
          <thead>
            <tr>
              <th scope="col">年</th>
              <th scope="col">{T.base}：年末残高</th>
              {planY && <th scope="col">{T.plan}：年末残高</th>}
              {dedN > 0 && <th scope="col">{T.base}：控除</th>}
              {dedN > 0 && planY && <th scope="col">{T.plan}：控除</th>}
            </tr>
          </thead>
          <tbody>
            {baseY.map((r, i) => (
              <tr key={i}>
                <th scope="row">{yearOf(i)}年</th>
                <td>{yen(r.endBalance)}</td>
                {planY && <td>{yen(planY[i]?.endBalance ?? 0)}</td>}
                {dedN > 0 && <td>{i < dedN ? `${detail(r.deduction)}万円` : '−'}</td>}
                {dedN > 0 && planY && <td>{i < dedN ? `${detail(planY[i]?.deduction ?? 0)}万円` : '−'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
