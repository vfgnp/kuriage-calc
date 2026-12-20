import type { WorkerLike } from './calcClient';

/** 計算ワーカーを別ファイルとして作る（blob URL を使わない。CSP の worker-src 'self' に合わせる）。 */
export function createCalcWorker(): WorkerLike {
  return new Worker(new URL('./calc.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike;
}
