import solver, { type SolveResult } from 'javascript-lp-solver';

/**
 * 混合整数計画（最小化）。javascript-lp-solver に依存するのはこのファイルだけ。
 * 線形計画（連続緩和）はライブラリで解き、整数条件は自前の分枝限定法で扱う
 * （ライブラリの分枝限定はこの問題では遅いため）。変数は 0 以上。
 */
export interface MilpModel {
  /** 変数名 → 目的関数の係数。 */
  readonly objective: Record<string, number>;
  /** 制約：Σ coef × 変数 (≤ | ≥) rhs。 */
  readonly constraints: ReadonlyArray<Constraint>;
  /** 整数変数（0/1 変数は上限 1 の制約と一緒にここへ入れる）。 */
  readonly ints?: ReadonlyArray<string>;
  /** 目的関数の定数項。 */
  readonly constant?: number;
  /** これ以上の目的関数値（定数項込み）しか出ないなら探索しない（暫定解）。 */
  readonly cutoff?: number;
  /** 先に分ける変数（0/1 変数など）。端数があればこちらから分ける。 */
  readonly branchFirst?: ReadonlyArray<string>;
  /** branchFirst の変数を分けるとき、0 の側を先に調べる（既定は近い側）。 */
  readonly zeroFirst?: boolean;
  /** この時刻（Date.now()）を過ぎたら、そこまでの最良を返す。 */
  readonly deadline?: number;
}

export interface Constraint {
  readonly terms: Record<string, number>;
  readonly op: '<=' | '>=';
  readonly rhs: number;
}

export interface MilpSolution {
  readonly feasible: boolean;
  readonly objective: number;
  readonly values: Record<string, number>;
  readonly timedOut: boolean;
  /** 解いた線形計画の数（計測用）。 */
  readonly nodes: number;
}

interface LpResult {
  feasible: boolean;
  objective: number;
  values: Record<string, number>;
}

const INT_TOL = 1e-6;

function solveLp(
  objective: Record<string, number>,
  constraints: ReadonlyArray<Constraint>,
  varNames: ReadonlyArray<string>,
): LpResult {
  const variables: Record<string, Record<string, number>> = {};
  for (const v of varNames) variables[v] = {};
  for (const [v, c] of Object.entries(objective)) (variables[v] ??= {})['__obj'] = c;
  const cons: Record<string, { max?: number; min?: number }> = {};
  constraints.forEach((con, idx) => {
    const name = `c${idx}`;
    cons[name] = con.op === '<=' ? { max: con.rhs } : { min: con.rhs };
    for (const [v, c] of Object.entries(con.terms)) if (c !== 0) (variables[v] ??= {})[name] = c;
  });
  const res = solver.Solve({ optimize: '__obj', opType: 'min', constraints: cons, variables }) as SolveResult;
  const values: Record<string, number> = {};
  for (const v of Object.keys(variables)) {
    const x = res[v];
    values[v] = typeof x === 'number' ? x : 0;
  }
  // ライブラリの result は最適値だが、念のため自分で計算し直す
  let obj = 0;
  for (const [v, c] of Object.entries(objective)) obj += c * (values[v] ?? 0);
  return { feasible: res.feasible === true && res.bounded !== false, objective: obj, values };
}

export function solveMilp(model: MilpModel): MilpSolution {
  const varSet = new Set<string>(Object.keys(model.objective));
  for (const c of model.constraints) for (const v of Object.keys(c.terms)) varSet.add(v);
  const varNames = [...varSet];
  const ints = model.ints ?? [];

  const constant = model.constant ?? 0;
  let incumbent = (model.cutoff ?? Infinity) - constant;
  let bestValues: Record<string, number> | null = null;
  let timedOut = false;
  let nodes = 0;

  // 深さ優先。bounds は分枝で足した変数の上下限
  const stack: Constraint[][] = [[]];
  while (stack.length) {
    if (model.deadline !== undefined && Date.now() > model.deadline) {
      timedOut = true;
      break;
    }
    const extra = stack.pop()!;
    nodes++;
    const lp = solveLp(model.objective, [...model.constraints, ...extra], varNames);
    if (!lp.feasible || lp.objective >= incumbent - 1e-9) continue;
    // 端数のいちばん大きい整数変数で分ける（branchFirst を優先）
    let branchVar: string | null = null;
    let worst = INT_TOL;
    for (const v of model.branchFirst ?? []) {
      const x = lp.values[v] ?? 0;
      const f = Math.abs(x - Math.round(x));
      if (f > worst) {
        worst = f;
        branchVar = v;
      }
    }
    const preferred = branchVar !== null;
    if (!preferred) for (const v of ints) {
      const x = lp.values[v] ?? 0;
      const f = Math.abs(x - Math.round(x));
      if (f > worst) {
        worst = f;
        branchVar = v;
      }
    }
    if (branchVar === null) {
      incumbent = lp.objective;
      bestValues = lp.values;
      continue;
    }
    const x = lp.values[branchVar]!;
    const down: Constraint = { terms: { [branchVar]: 1 }, op: '<=', rhs: Math.floor(x) };
    const up: Constraint = { terms: { [branchVar]: 1 }, op: '>=', rhs: Math.ceil(x) };
    // 近い方を先に調べる（後に積んだ方が先）
    if ((preferred && model.zeroFirst) || (!(preferred && model.zeroFirst) && x - Math.floor(x) < 0.5)) stack.push([...extra, up], [...extra, down]);
    else stack.push([...extra, down], [...extra, up]);
  }

  if (!bestValues) return { feasible: false, objective: Infinity, values: {}, timedOut, nodes };
  const values: Record<string, number> = {};
  for (const [v, x] of Object.entries(bestValues)) values[v] = ints.includes(v) ? Math.round(x) : x;
  return { feasible: true, objective: incumbent + constant, values, timedOut, nodes };
}
