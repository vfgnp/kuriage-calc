// OUT-22 金利予想の階段グラフ。満期までの年ごとの金利を縦棒で並べ、控除率の高さに点線を引く。
// 読み上げ用に、同じ内容の表を画面外に置く。
import { useState } from 'preact/hooks';
import { ratesFrom } from '../../app/helpers';
import type { RateRow } from '../../domain/types';
import { useApp } from '../context';
import { rate as fmtRate } from '../format';

const W = 320;
const H = 160;
const PAD = { l: 38, r: 8, t: 16, b: 24 };

function rateAt(rows: ReadonlyArray<RateRow>, y: number) {
  let r = rows[0]?.annualRate ?? 0;
  for (const row of [...rows].sort((a, b) => a.fromYear - b.fromYear)) if (row.fromYear <= y) r = row.annualRate;
  return r;
}

export function RateChart() {
  const { state } = useApp();
  const [active, setActive] = useState<number | null>(null);
  const raw = state.input.raw.value;
  const v = state.input.validation.value;
  const rows = ratesFrom(raw.rates);
  if (rows.length === 0) return null;

  const years = Math.max(1, Math.ceil((v.input?.termMonths ?? 35 * 12) / 12));
  const deduction = v.input?.deduction.rate ?? 0;
  const values = Array.from({ length: years }, (_, y) => rateAt(rows, y));
  const top = Math.max(...values, deduction, 0.005) * 1.15;
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const bw = plotW / years;
  const yOf = (r: number) => PAD.t + plotH - (r / top) * plotH;

  // 読み上げ用：金利が同じ年をまとめる
  const segments: { from: number; to: number; rate: number }[] = [];
  values.forEach((r, y) => {
    const last = segments[segments.length - 1];
    if (last && last.rate === r) last.to = y;
    else segments.push({ from: y, to: y, rate: r });
  });

  const tickEvery = years > 30 ? 10 : 5;

  return (
    <div class="rate-chart">
      <p class="chart-tip" aria-live="polite">
        {active !== null ? `${active === 0 ? '今年' : `${active}年後`} ${fmtRate(values[active] ?? 0)}` : '\u00a0'}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="金利予想の階段グラフ"
        aria-describedby="rate-chart-table"
        onMouseLeave={() => setActive(null)}
      >
        <line x1={PAD.l} x2={W - PAD.r} y1={yOf(0)} y2={yOf(0)} class="axis" />
        <text x={PAD.l - 4} y={yOf(top / 1.15) + 4} class="tick" text-anchor="end">
          {fmtRate(top / 1.15)}
        </text>
        <text x={PAD.l - 4} y={yOf(0) + 4} class="tick" text-anchor="end">
          0%
        </text>
        {values.map((r, y) => (
          <rect
            key={y}
            x={PAD.l + y * bw + bw * 0.1}
            y={yOf(r)}
            width={bw * 0.8}
            height={Math.max(0, yOf(0) - yOf(r))}
            class={`bar${active === y ? ' is-active' : ''}`}
            onMouseEnter={() => setActive(y)}
            onClick={() => setActive(active === y ? null : y)}
          >
            <title>{`${y === 0 ? '今年' : `${y}年後`} ${fmtRate(r)}`}</title>
          </rect>
        ))}
        {values.map((_, y) =>
          y % tickEvery === 0 ? (
            <text key={`t${y}`} x={PAD.l + y * bw + bw / 2} y={H - 6} class="tick" text-anchor="middle">
              {y === 0 ? '今' : `${y}年`}
            </text>
          ) : null,
        )}
        {deduction > 0 && (
          <g>
            <line x1={PAD.l} x2={W - PAD.r} y1={yOf(deduction)} y2={yOf(deduction)} class="ref-line" />
            <text x={W - PAD.r} y={yOf(deduction) - 4} class="ref-label" text-anchor="end">
              控除率{fmtRate(deduction)}
            </text>
          </g>
        )}
      </svg>
      <div class="sr-only">
        <table id="rate-chart-table">
        <caption>年ごとの金利の予想</caption>
        <tbody>
          {segments.map((s) => (
            <tr key={s.from}>
              <th scope="row">{s.from === s.to ? `${s.from}年後` : `${s.from}〜${s.to}年後`}</th>
              <td>{fmtRate(s.rate)}</td>
            </tr>
          ))}
          <tr>
            <th scope="row">控除率</th>
            <td>{fmtRate(deduction)}</td>
          </tr>
        </tbody>
      </table>
      </div>
    </div>
  );
}
