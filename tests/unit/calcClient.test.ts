// CalcClient（基本設計書 4.3）：最新の依頼だけを採用、300 ミリ秒以上続いたら作り直し、10 秒で打ち切り。
import { DEFAULT_INPUT } from '../../src/domain/defaults';
import { CalcClient, type WorkerLike } from '../../src/infra/worker/calcClient';
import type { CalcRequest, CalcResponse } from '../../src/infra/worker/protocol';
import { silentLogger } from '../fakes';

class FakeWorker implements WorkerLike {
  static all: FakeWorker[] = [];
  received: CalcRequest[] = [];
  terminated = false;
  onmessage: ((ev: MessageEvent<CalcResponse>) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(m: CalcRequest) {
    this.received.push(m);
  }
  terminate() {
    this.terminated = true;
  }
  reply(id: number, ok = true) {
    const res: CalcResponse = ok
      ? { id, ok: true, output: { tag: id } as never, elapsedMs: 1 }
      : { id, ok: false, error: { code: 'internal', message: 'x' } };
    this.onmessage?.({ data: res } as MessageEvent<CalcResponse>);
  }
}

describe('CalcClient', () => {
  let now = 0;
  beforeEach(() => {
    FakeWorker.all = [];
    now = 0;
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());
  const client = () => new CalcClient(() => new FakeWorker(), silentLogger(), { now: () => now });

  it('最新の依頼の結果だけを採用し、古い依頼は superseded を返す', async () => {
    const c = client();
    const p1 = c.calcMain(DEFAULT_INPUT, 1);
    now = 100;
    const p2 = c.calcMain(DEFAULT_INPUT, 2);
    expect(await p1).toEqual({ status: 'superseded' });
    const w = FakeWorker.all[0]!;
    expect(FakeWorker.all).toHaveLength(1); // 300 ミリ秒未満なので作り直さない
    w.reply(1);
    w.reply(2);
    expect(await p2).toEqual({ status: 'ok', output: { tag: 2 }, elapsedMs: 1 });
  });

  it('前の計算が 300 ミリ秒以上続いていたらワーカーを作り直す', async () => {
    const c = client();
    void c.calcMain(DEFAULT_INPUT, 1);
    now = 350;
    const p2 = c.calcMain(DEFAULT_INPUT, 2);
    expect(FakeWorker.all).toHaveLength(2);
    expect(FakeWorker.all[0]!.terminated).toBe(true);
    expect(FakeWorker.all[1]!.received.map((r) => r.id)).toEqual([2]);
    FakeWorker.all[1]!.reply(2);
    expect((await p2).status).toBe('ok');
  });

  it('10 秒で返事がなければ打ち切り、次の依頼は新しいワーカーで動く', async () => {
    const c = client();
    const p = c.calcMain(DEFAULT_INPUT, 1);
    vi.advanceTimersByTime(10_000);
    expect(await p).toEqual({ status: 'error', code: 'timeout' });
    expect(FakeWorker.all[0]!.terminated).toBe(true);
    void c.calcMain(DEFAULT_INPUT, 2);
    expect(FakeWorker.all).toHaveLength(2);
  });

  it('計算の失敗は internal、ワーカーが作れなければ unavailable', async () => {
    const c = client();
    const p = c.calcMain(DEFAULT_INPUT, 1);
    FakeWorker.all[0]!.reply(1, false);
    expect(await p).toEqual({ status: 'error', code: 'internal' });
    const broken = new CalcClient(() => {
      throw new Error('no worker');
    }, silentLogger());
    expect(await broken.calcMain(DEFAULT_INPUT, 1)).toEqual({ status: 'error', code: 'unavailable' });
  });

  it('main と robustness は別のワーカーで動く', () => {
    const c = client();
    void c.calcMain(DEFAULT_INPUT, 1);
    void c.calcRobustness({ input: DEFAULT_INPUT, plan: [], basedOn: 1, scenarios: [] });
    expect(FakeWorker.all).toHaveLength(2);
    expect(FakeWorker.all[1]!.received[0]).toMatchObject({ kind: 'robustness', basedOn: 1 });
  });
});
