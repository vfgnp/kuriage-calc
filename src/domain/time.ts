// 画面の表示に使う時間の数え方（外部設計書 5.1・5.2）。計算の slotMonth と同じ決まり。

/** 候補 k の月の番号（0 = 今月）。k ≥ 1 は k 年目の1月。 */
export function slotMonthIndex(currentMonth: number, k: number): number {
  return k === 0 ? 0 : 12 * k - (currentMonth - 1);
}

/** 満期より前にある候補の数（今すぐ〜満期の前の1月）。 */
export function slotCount(termMonths: number, currentMonth: number): number {
  let k = 0;
  while (slotMonthIndex(currentMonth, k) < termMonths) k++;
  return k;
}

/** 月の番号 m の暦（年は今年からの差、月は 1〜12）。 */
export function calendarOf(currentMonth: number, m: number): { yearOffset: number; month: number } {
  return { yearOffset: Math.floor((currentMonth - 1 + m) / 12), month: ((currentMonth - 1 + m) % 12) + 1 };
}
