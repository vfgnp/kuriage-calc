// 表示の書式（画面設計書 4.1）。丸めは表示のときだけ行う。
import { calendarOf } from '../app/helpers';

/** 値がないとき。 */
export const DASH = '−';
const MINUS = '−';

const group = (n: number, frac = 0) =>
  n.toLocaleString('ja-JP', { minimumFractionDigits: frac, maximumFractionDigits: frac });

/** 万円の整数、3桁ごとにカンマ（例：1,234万円）。 */
export function yen(v: number): string {
  const r = Math.round(v);
  return r < 0 ? `${MINUS}${group(-r)}万円` : `${group(r === 0 ? 0 : r)}万円`;
}

/** 得する額：「+」「−」を付ける。0 は符号なし。 */
export function gain(v: number): string {
  const r = Math.round(v);
  if (r > 0) return `+${group(r)}万円`;
  if (r < 0) return `${MINUS}${group(-r)}万円`;
  return '0万円';
}

/** 年ごとの明細の金額：小数第1位まで（単位なし）。 */
export function detail(v: number): string {
  const r = Math.round(v * 10) / 10;
  return r < 0 ? `${MINUS}${group(-r, 1)}` : group(r === 0 ? 0 : r, 1);
}

/** 金利・控除率（年利の小数 0.015 → 「1.5%」）。小数第2位まで、末尾の0は省くが小数1桁は残す。 */
export function rate(annual: number): string {
  return `${rateNumber(annual)}%`;
}
export function rateNumber(annual: number): string {
  const p = Math.round(annual * 10000) / 100;
  const s = p.toFixed(2).replace(/0$/, '');
  return s;
}

/** 金利の幅（0.008 → 「0.8%」）。 */
export function shift(v: number): string {
  const p = Math.round(Math.abs(v) * 10000) / 100;
  return `${p.toFixed(2).replace(/\.?0+$/, '')}%`;
}

/** 期間（例：28年3か月）。 */
export function duration(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y === 0) return `${m}か月`;
  return m === 0 ? `${y}年` : `${y}年${m}か月`;
}

/** 候補の時期（例：今すぐ、2027年1月（1年後））。 */
export function slotLabel(k: number, thisYear: number): string {
  return k === 0 ? '今すぐ' : `${thisYear + k}年1月（${k}年後）`;
}

/** 候補の時期の短い形（グラフの行など）。 */
export function slotShort(k: number, thisYear: number): string {
  return k === 0 ? '今すぐ' : `${thisYear + k}年1月`;
}

/** 完済の時期（例：2055年4月（28年3か月後））。payoffMonths は返済した月数。 */
export function payoff(payoffMonths: number, currentMonth: number, thisYear: number): string {
  const m = Math.max(0, payoffMonths - 1);
  const c = calendarOf(currentMonth, m);
  return `${thisYear + c.yearOffset}年${c.month}月（${m === 0 ? '今月' : `${duration(m)}後`}）`;
}

/** 暦の年（例：2027年（1年後））。 */
export function yearLabel(offset: number, thisYear: number): string {
  return `${thisYear + offset}年（${offset === 0 ? '今年' : `${offset}年後`}）`;
}

/** 金利が控除率を超える年（OUT-14）。 */
export function exceedsYear(y: number | null, thisYear: number): string {
  if (y === null) return '超えない';
  if (y === 0) return '今すでに';
  return `${thisYear + y}年（${y}年後）`;
}
