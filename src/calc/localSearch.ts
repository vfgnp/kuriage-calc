import type { CalcInput } from '../domain/types';
import { unitsFeasible } from './budget';
import { GAIN_TOL } from './optimizeSingle';

/**
 * 候補ごとの金額（unit 単位の整数）を少しずつ動かして、得する額を上げる。
 * 同じ得する額なら、回数の少ないもの → 早いもの → 金額の少ないもの を選ぶ（外部設計書 5.7）。
 */
export interface Evaluator {
  (units: ReadonlyArray<number>): number; // 得する額
}

export function betterTie(a: ReadonlyArray<number>, b: ReadonlyArray<number>): boolean {
  // a の方が「同点のときに選ぶ方」なら true
  const count = (u: ReadonlyArray<number>) => u.filter((n) => n > 0).length;
  const ca = count(a);
  const cb = count(b);
  if (ca !== cb) return ca < cb;
  for (let k = 0; k < Math.max(a.length, b.length); k++) {
    const x = a[k] ?? 0;
    const y = b[k] ?? 0;
    if ((x > 0) !== (y > 0)) return x > 0; // 早い方
  }
  const sum = (u: ReadonlyArray<number>) => u.reduce((s, n) => s + n, 0);
  return sum(a) < sum(b);
}

export function localSearch(
  input: CalcInput,
  start: ReadonlyArray<number>,
  unit: number,
  evaluate: Evaluator,
  steps: ReadonlyArray<number> = [1],
  maxIter = 400,
  deadline = Infinity,
): { units: number[]; gain: number } {
  let cur = [...start];
  let curGain = evaluate(cur);
  const K = cur.length;
  const accept = (cand: number[]): boolean => {
    if (!unitsFeasible(input, cand, unit)) return false;
    const g = evaluate(cand);
    if (g > curGain + GAIN_TOL || (g > curGain - GAIN_TOL && betterTie(cand, cur))) {
      cur = cand;
      curGain = g;
      return true;
    }
    return false;
  };

  for (const step of steps) {
    let iter = 0;
    let improved = true;
    while (improved && iter++ < maxIter && Date.now() <= deadline) {
      improved = false;
      // 1回分を丸ごと消す・前に寄せる
      for (let i = 0; i < K && !improved; i++) {
        if (cur[i]! === 0) continue;
        const del = [...cur];
        del[i] = 0;
        if (accept(del)) improved = true;
        for (let j = 0; j < K && !improved; j++) {
          if (j === i) continue;
          const mv = [...cur];
          mv[j]! += mv[i]!;
          mv[i] = 0;
          if (accept(mv)) improved = true;
        }
      }
      // step ずつ増やす・減らす・移す
      for (let i = 0; i < K && !improved; i++) {
        const up = [...cur];
        up[i]! += step;
        if (accept(up)) {
          improved = true;
          break;
        }
        if (cur[i]! >= step) {
          const down = [...cur];
          down[i]! -= step;
          if (accept(down)) {
            improved = true;
            break;
          }
          for (let j = 0; j < K && !improved; j++) {
            if (j === i) continue;
            const mv = [...cur];
            mv[i]! -= step;
            mv[j]! += step;
            if (accept(mv)) improved = true;
          }
        }
      }
    }
  }
  return { units: cur, gain: curGain };
}
