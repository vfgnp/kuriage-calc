// 形式の版の変換。今は版1だけなので、そのまま返す。
// 版を上げるときは、ここに「版 n → n+1」の変換を順に足す（足りない項目は schema が既定値で埋める）。
export function migrate(_version: number, data: unknown): unknown {
  return data;
}
