/// <reference lib="webworker" />
// 計算ワーカー：メッセージを受けて calc を呼び、結果か失敗を返すだけ。
import { calculateAll, calculateRobustness } from '../../calc';
import { hasNonFinite, type CalcRequest, type CalcResponse } from './protocol';

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (ev: MessageEvent<CalcRequest>) => {
  const req = ev.data;
  const started = performance.now();
  let res: CalcResponse;
  try {
    const output =
      req.kind === 'main' ? calculateAll(req.input) : calculateRobustness(req.input, req.plan, req.scenarios);
    res = hasNonFinite(output)
      ? { id: req.id, ok: false, error: { code: 'internal', message: 'non-finite result' } }
      : { id: req.id, ok: true, output, elapsedMs: performance.now() - started };
  } catch (e) {
    res = { id: req.id, ok: false, error: { code: 'internal', message: e instanceof Error ? e.message : String(e) } };
  }
  scope.postMessage(res);
};
