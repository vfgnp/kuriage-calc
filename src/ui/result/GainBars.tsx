// G 時期ごとの得する額（OUT-21。「くわしく見る」の中）。候補ごとに1行「時期｜棒｜+◯万円（◯万円を返す）」。
import type { CalcOutput } from '../../domain/types';
import { useApp } from '../context';
import { gain as fmtGain, slotLabel, yen } from '../format';

const TITLE = '1回で返すなら、いつがよいか（返済総額が少なくなる額。−は増える）';

export function GainBars({ out }: { out: CalcOutput }) {
  const { thisYear } = useApp();
  const rows = out.gainBySlot;
  if (rows.length === 0) return null;
  const max = Math.max(...rows.map((r) => r.gain), 0);
  const bestSlot = out.single.gain > 1e-6 ? out.single.schedule[0]?.slot : undefined;
  const planSlots = new Set(out.budget.gain > 1e-6 ? out.budget.schedule.map((p) => p.slot) : []);
  const detail = (amount: number) => (amount > 0 ? `（${yen(amount)}を返す）` : '');

  return (
    <div class="gain-bars">
      <h3 class="sub-title">{TITLE}</h3>
      <p class="hint">
        <span class="plan-mark" aria-hidden="true">
          ●
        </span>
        ＝分けた最適で返す時期
      </p>
      <div class="bars" role="img" aria-label="時期ごとに1回で返したとき、返済総額が少なくなる額の横棒グラフ" aria-describedby="gain-bars-table">
        {rows.map((r) => {
          const best = r.slot === bestSlot;
          const pct = max > 0 && r.gain > 0 ? (r.gain / max) * 100 : 0;
          const [when, rel] = r.slot === 0 ? ['今すぐ', ''] : [`${thisYear + r.slot}年1月`, `${r.slot}年後`];
          return (
            <div key={r.slot} class={`bar-row${best ? ' is-best' : ''}`}>
              <span class="plan-mark">{planSlots.has(r.slot) ? '●' : ''}</span>
              <span class="bar-when">
                {when}
                {rel && <small>{rel}</small>}
              </span>
              <span class="bar-track">
                {pct > 0 && (
                  <svg viewBox="0 0 100 10" preserveAspectRatio="none" class="bar-svg">
                    <rect x="0" y="0" width={pct} height="10" />
                  </svg>
                )}
              </span>
              <span class="bar-value">
                <span class="num">{fmtGain(r.gain)}</span>
                <small>{detail(r.amount)}</small>
              </span>
            </div>
          );
        })}
      </div>
      <div class="sr-only">
        <table id="gain-bars-table">
        <caption>時期ごとに1回で返したとき、返済総額が少なくなる額</caption>
        <thead>
          <tr>
            <th scope="col">時期</th>
            <th scope="col">少なくなる額</th>
            <th scope="col">返す額</th>
            <th scope="col">印</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.slot}>
              <th scope="row">{slotLabel(r.slot, thisYear)}</th>
              <td>{fmtGain(r.gain)}</td>
              <td>{yen(r.amount)}</td>
              <td>
                {[r.slot === bestSlot ? '1回だけの最適' : '', planSlots.has(r.slot) ? '分けた最適で返す時期' : '']
                  .filter(Boolean)
                  .join('、')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
