// prototype.html の計算部分を、比較用にそのまま移したもの（アプリでは使わない）。
// 前提：今の月 = 1月、10年要件なし。金利は % 表記、金額は万円。

export interface ProtoParams {
  bal: number;
  yrs: number;
  pay: number; // 0 = 空欄
  nr: number;
  rs: { y: number; r: number }[];
  pre: number;
  fee: number;
  typ: 's' | 'r';
  dr: number; // %
  dy: number;
  cap: number;
  lim: number;
  bp?: number[];
}

const ann = (b: number, r: number, m: number) =>
  m <= 0 ? b : r === 0 ? b / m : (b * r) / (1 - Math.pow(1 + r, -m));

function rateAt(y: number, p: ProtoParams) {
  let r = p.rs[0] ? p.rs[0].r : 0;
  for (const x of p.rs) if (x.y <= y) r = x.r;
  return r / 100;
}

export function protoSim(p: ProtoParams, t: number, base: boolean) {
  let bal = p.bal,
    un = 0,
    int = 0,
    ded = 0,
    pay = 0;
  const pays: number[] = [];
  const M = Math.round(p.yrs * 12),
    R5 = p.pay > 0;
  for (let m = 0; m < M && bal + un > 0.0001; m++) {
    const y = Math.floor(m / 12),
      r = rateAt(y, p) / 12;
    if (m % 12 === 0) {
      const pre = y === t;
      if (pre) {
        const a = Math.min(p.pre, un);
        un -= a;
        bal = Math.max(0, bal - (p.pre - a));
      }
      if (base || p.typ === 'r') {
        if (!R5) pay = ann(bal, r, M - m);
        else if (m === 0) pay = pre ? Math.min(p.pay, ann(bal, r, M - m)) : p.pay;
        else if (pre) pay = ann(bal, r, M - m);
        else if (y >= p.nr && (y - p.nr) % 5 === 0) pay = Math.min(ann(bal, r, M - m), pay * 1.25);
      }
    }
    if (!base && p.typ === 's') pay = p.bp![m] ?? pay;
    pays.push(pay);
    const i = bal * r;
    int += i;
    if (pay >= i) {
      const ex = pay - i,
        a = Math.min(un, ex);
      un -= a;
      bal = Math.max(0, bal - (ex - a));
    } else un += i - pay;
    if (m % 12 === 11 && y < p.dy) ded += Math.min((Math.min(bal, p.cap) * p.dr) / 100, p.lim);
  }
  return { int, ded, net: int - ded + (t >= 0 && p.pre > 0 ? p.fee : 0), pays, lump: bal + un };
}

/** prototype の run()：1回だけ・金額固定で、時期ごとの得する額。 */
export function protoRun(p: ProtoParams) {
  const base = protoSim(p, -1, true);
  const q = { ...p, bp: base.pays };
  const maxT = Math.min(Math.ceil(p.yrs) - 1, 25);
  const rows: { t: number; gain: number; net: number; lump: number }[] = [];
  for (let t = 0; t <= maxT; t++) {
    const s = protoSim(q, t, false);
    rows.push({ t, gain: base.net - s.net, net: s.net, lump: s.lump });
  }
  let best = rows[0]!;
  for (const r of rows) if (r.gain > best.gain) best = r;
  return { base, rows, best };
}
