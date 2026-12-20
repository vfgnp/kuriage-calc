import type { ManualPlanRow, ManualResult, Schedule } from '../domain/types';
import { budgetOverruns } from './budget';
import type { Ctx } from './context';
import { simulate, type BaseRun } from './simulate';

/** 自分で組んだ計画の行（1回・毎年）を、候補ごとの金額にまとめる。 */
export function expandManualPlan(rows: ReadonlyArray<ManualPlanRow>): Schedule {
  const bySlot = new Map<number, number>();
  const add = (slot: number, amount: number) => {
    if (amount > 0 && slot >= 0) bySlot.set(slot, (bySlot.get(slot) ?? 0) + amount);
  };
  for (const row of rows) {
    if (row.kind === 'once') add(row.slot, row.amount);
    else for (let i = 0; i < row.years; i++) add(row.startSlot + i, row.amount);
  }
  return [...bySlot.entries()].sort((a, b) => a[0] - b[0]).map(([slot, amount]) => ({ slot, amount }));
}

export function evaluateManualPlan(ctx: Ctx, base: BaseRun, rows: ReadonlyArray<ManualPlanRow>): ManualResult | null {
  const schedule = expandManualPlan(rows);
  if (schedule.length === 0) return null;
  const result = simulate(ctx, schedule, base, { detail: true });
  const executedSlots = new Set(result.executed.map((p) => p.slot));
  const skippedSlots = schedule.filter((p) => !executedSlots.has(p.slot)).map((p) => p.slot);
  return {
    schedule,
    result,
    gain: base.result.net - result.net,
    overruns: budgetOverruns(ctx.input, schedule),
    skippedSlots,
  };
}
