// 比較表と明細で使う、4つの計画の見え方をそろえる。
import type { YearTab } from '../../app/ports';
import type { BudgetOverrun, CalcOutput, Schedule, SimResult } from '../../domain/types';

export interface PlanView {
  readonly key: YearTab;
  readonly schedule: Schedule;
  readonly result: SimResult;
  readonly gain: number;
  readonly approx: boolean;
  readonly overruns: ReadonlyArray<BudgetOverrun>;
  readonly skipped: ReadonlyArray<number>;
}

export function planViews(out: CalcOutput): Record<YearTab, PlanView | null> {
  return {
    base: { key: 'base', schedule: [], result: out.base, gain: 0, approx: false, overruns: [], skipped: [] },
    single: {
      key: 'single',
      schedule: out.single.schedule,
      result: out.single.result,
      gain: out.single.gain,
      approx: !out.single.exact,
      overruns: [],
      skipped: [],
    },
    budget: {
      key: 'budget',
      schedule: out.budget.schedule,
      result: out.budget.result,
      gain: out.budget.gain,
      approx: !out.budget.exact,
      overruns: [],
      skipped: [],
    },
    manual: out.manual
      ? {
          key: 'manual',
          schedule: out.manual.schedule,
          result: out.manual.result,
          gain: out.manual.gain,
          approx: false,
          overruns: out.manual.overruns,
          skipped: out.manual.skippedSlots,
        }
      : null,
  };
}

export const PLAN_KEYS: ReadonlyArray<YearTab> = ['base', 'single', 'budget', 'manual'];
