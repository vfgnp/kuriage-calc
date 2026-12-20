// 計算ワーカーへの依頼と受け取り（基本設計書 4.3）。
// - 最新の依頼の結果だけを採用する
// - 新しい依頼が来た時点で前の計算が 300 ミリ秒以上続いていたら、ワーカーを作り直す
// - 10 秒で返事がなければワーカーを終了して作り直す
import type { CalcGateway, CalcReply, Logger, RobustnessRequest } from '../../app/ports';
import type { RobustnessResult } from '../../calc';
import type { CalcInput, CalcOutput } from '../../domain/types';
import type { CalcRequest, CalcResponse } from './protocol';

export interface WorkerLike {
  postMessage(message: CalcRequest): void;
  terminate(): void;
  onmessage: ((ev: MessageEvent<CalcResponse>) => void) | null;
  onerror: ((ev: Event) => void) | null;
}

export const RESTART_AFTER_MS = 300;
export const TIMEOUT_MS = 10_000;

interface Pending<T> {
  readonly id: number;
  readonly resolve: (r: CalcReply<T>) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

/** 1つのワーカーを受け持つ。main と robustness で1つずつ使う。 */
class Lane<T> {
  private worker: WorkerLike | null = null;
  private latest: Pending<T> | null = null;
  /** 送ったが返事のない依頼の番号。 */
  private unanswered: number[] = [];
  /** 今ワーカーが計算している依頼を始めた時刻。 */
  private busySince = 0;

  constructor(
    private readonly name: string,
    private readonly factory: () => WorkerLike,
    private readonly logger: Logger,
    private readonly now: () => number,
    private readonly timeoutMs: number,
  ) {}

  request(req: CalcRequest): Promise<CalcReply<T>> {
    const prev = this.latest;
    if (prev) {
      if (prev.timer) clearTimeout(prev.timer);
      prev.resolve({ status: 'superseded' });
    }
    if (this.worker && this.unanswered.length > 0 && this.now() - this.busySince >= RESTART_AFTER_MS) {
      this.logger.warn('worker', 'restart', { lane: this.name, busyMs: Math.round(this.now() - this.busySince) });
      this.reset();
    }

    return new Promise<CalcReply<T>>((resolve) => {
      const pending: Pending<T> = { id: req.id, resolve, timer: null };
      this.latest = pending;
      const worker = this.ensureWorker();
      if (!worker) {
        this.latest = null;
        resolve({ status: 'error', code: 'unavailable' });
        return;
      }
      if (this.unanswered.length === 0) this.busySince = this.now();
      this.unanswered.push(req.id);
      pending.timer = setTimeout(() => {
        this.logger.warn('worker', 'timeout', { lane: this.name, ms: this.timeoutMs });
        this.reset();
        if (this.latest === pending) this.latest = null;
        resolve({ status: 'error', code: 'timeout' });
      }, this.timeoutMs);
      worker.postMessage(req);
    });
  }

  private ensureWorker(): WorkerLike | null {
    if (this.worker) return this.worker;
    try {
      const w = this.factory();
      w.onmessage = (ev) => this.onResponse(ev.data);
      w.onerror = (ev) => {
        ev.preventDefault?.();
        this.logger.error('worker', 'error', { lane: this.name });
        this.reset();
        const p = this.latest;
        if (p) {
          if (p.timer) clearTimeout(p.timer);
          this.latest = null;
          p.resolve({ status: 'error', code: 'internal' });
        }
      };
      this.worker = w;
      return w;
    } catch (e) {
      this.logger.error('worker', 'create-failed', { lane: this.name, message: e instanceof Error ? e.message : String(e) });
      return null;
    }
  }

  private onResponse(res: CalcResponse) {
    const idx = this.unanswered.indexOf(res.id);
    if (idx >= 0) {
      this.unanswered.splice(0, idx + 1);
      this.busySince = this.now();
    }
    const p = this.latest;
    if (!p || p.id !== res.id) return;
    if (p.timer) clearTimeout(p.timer);
    this.latest = null;
    if (res.ok) p.resolve({ status: 'ok', output: res.output as T, elapsedMs: res.elapsedMs });
    else {
      this.logger.error('worker', 'calc-failed', { lane: this.name, code: res.error.code, message: res.error.message });
      p.resolve({ status: 'error', code: 'internal' });
    }
  }

  private reset() {
    this.worker?.terminate();
    this.worker = null;
    this.unanswered = [];
  }

  dispose() {
    if (this.latest?.timer) clearTimeout(this.latest.timer);
    this.latest = null;
    this.reset();
  }
}

export class CalcClient implements CalcGateway {
  private readonly main: Lane<CalcOutput>;
  private readonly robust: Lane<RobustnessResult>;
  private robustId = 0;

  constructor(
    factory: () => WorkerLike,
    logger: Logger,
    opts: { now?: () => number; timeoutMs?: number } = {},
  ) {
    const now = opts.now ?? (() => performance.now());
    const timeout = opts.timeoutMs ?? TIMEOUT_MS;
    this.main = new Lane('main', factory, logger, now, timeout);
    this.robust = new Lane('robustness', factory, logger, now, timeout);
  }

  calcMain(input: CalcInput, id: number): Promise<CalcReply<CalcOutput>> {
    return this.main.request({ id, kind: 'main', input });
  }

  calcRobustness(req: RobustnessRequest): Promise<CalcReply<RobustnessResult>> {
    return this.robust.request({ id: ++this.robustId, kind: 'robustness', ...req });
  }

  dispose() {
    this.main.dispose();
    this.robust.dispose();
  }
}
