import type { BudgetOverrun, CalcInput, Schedule } from '../domain/types';

/** 予算の条件（外部設計書 5.7）を満たすか。k 番目までの合計 ≤ 毎年の予算 × (k + 1)、全体 ≤ 総額。 */
export function budgetOverruns(input: CalcInput, schedule: Schedule): BudgetOverrun[] {
  const sorted = [...schedule].filter((p) => p.amount > 0).sort((a, b) => a.slot - b.slot);
  const out: BudgetOverrun[] = [];
  let cum = 0;
  for (const p of sorted) {
    cum += p.amount;
    const annualLimit = input.annualBudget * (p.slot + 1);
    if (cum > annualLimit + 1e-9) out.push({ slot: p.slot, exceed: cum - annualLimit, kind: 'annual' });
    if (cum > input.totalBudget + 1e-9) {
      out.push({ slot: p.slot, exceed: cum - input.totalBudget, kind: 'total' });
    }
  }
  return out;
}

/** 候補ごとの金額の配列（units × unit 万円）が予算の条件を満たすか。 */
export function unitsFeasible(input: CalcInput, units: ArrayLike<number>, unit: number): boolean {
  let cum = 0;
  for (let k = 0; k < units.length; k++) {
    const n = units[k]!;
    if (n < 0) return false;
    cum += n * unit;
    if (n > 0 && cum > input.annualBudget * (k + 1) + 1e-9) return false;
  }
  return cum <= input.totalBudget + 1e-9;
}

export function unitsToSchedule(units: ArrayLike<number>, unit: number): Schedule {
  const out: { slot: number; amount: number }[] = [];
  for (let k = 0; k < units.length; k++) if (units[k]! > 0) out.push({ slot: k, amount: units[k]! * unit });
  return out;
}

export function scheduleToUnits(schedule: Schedule, slots: number, unit: number): number[] {
  const units = new Array<number>(slots).fill(0);
  for (const p of schedule) if (p.slot < slots) units[p.slot]! += Math.round(p.amount / unit);
  return units;
}
