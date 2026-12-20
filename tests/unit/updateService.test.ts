// 新しい版の検出と切り替え（基本設計書 6.4、画面設計書 BNR-01・ACT-39）。
import { ServiceWorkerUpdates, UPDATE_CHECK_INTERVAL_MS, type UpdateEnv } from '../../src/infra/pwa/updateService';
import { silentLogger } from '../fakes';

class FakeTarget {
  private listeners = new Map<string, Array<() => void>>();
  addEventListener(type: string, cb: () => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), cb]);
  }
  fire(type: string) {
    for (const cb of this.listeners.get(type) ?? []) cb();
  }
}

class FakeWorker extends FakeTarget {
  state = 'installing';
  messages: unknown[] = [];
  postMessage(m: unknown) {
    this.messages.push(m);
  }
}

class FakeRegistration extends FakeTarget {
  waiting: FakeWorker | null = null;
  installing: FakeWorker | null = null;
  updates = 0;
  async update() {
    this.updates++;
  }
}

class FakeContainer extends FakeTarget {
  controller: object | null = {};
  constructor(public reg: FakeRegistration) {
    super();
  }
  get ready() {
    return Promise.resolve(this.reg);
  }
  async getRegistration() {
    return this.reg;
  }
}

function setup(opts: { controller?: boolean; waiting?: boolean } = {}) {
  const reg = new FakeRegistration();
  if (opts.waiting) reg.waiting = new FakeWorker();
  const sw = new FakeContainer(reg);
  if (opts.controller === false) sw.controller = null;
  let now = 0;
  let onVisible: () => void = () => {};
  const env = {
    sw: sw as unknown as ServiceWorkerContainer,
    reload: vi.fn(),
    onVisible: (cb: () => void) => {
      onVisible = cb;
    },
    now: () => now,
  } satisfies UpdateEnv;
  const updates = new ServiceWorkerUpdates(env, silentLogger());
  return {
    reg,
    sw,
    env,
    updates,
    visible: () => onVisible(),
    advance: (ms: number) => {
      now += ms;
    },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('ServiceWorkerUpdates', () => {
  it('起動したときに新しい版が待機中なら知らせる（「あとで」のあと次の起動でまた出す）', async () => {
    const t = setup({ waiting: true });
    const cb = vi.fn();
    t.updates.watch(cb);
    await flush();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('開いている間に新しい版が入り終えたら知らせる', async () => {
    const t = setup();
    const cb = vi.fn();
    t.updates.watch(cb);
    await flush();
    expect(cb).not.toHaveBeenCalled();
    const w = new FakeWorker();
    t.reg.installing = w;
    t.reg.fire('updatefound');
    w.state = 'installed';
    w.fire('statechange');
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('初めての起動（まだ制御していない）では知らせない', async () => {
    const t = setup({ controller: false });
    const cb = vi.fn();
    t.updates.watch(cb);
    await flush();
    const w = new FakeWorker();
    t.reg.installing = w;
    t.reg.fire('updatefound');
    w.state = 'installed';
    w.fire('statechange');
    expect(cb).not.toHaveBeenCalled();
  });

  it('「更新する」で待機中の版に SKIP_WAITING を送り、切り替わったら1回だけ再読み込みする', async () => {
    const t = setup({ waiting: true });
    t.updates.apply();
    await flush();
    expect(t.reg.waiting?.messages).toEqual([{ type: 'SKIP_WAITING' }]);
    expect(t.env.reload).not.toHaveBeenCalled(); // 勝手に再読み込みしない
    t.sw.fire('controllerchange');
    t.sw.fire('controllerchange');
    expect(t.env.reload).toHaveBeenCalledTimes(1);
  });

  it('待機中の版がなければ、そのまま再読み込みする', async () => {
    const t = setup();
    t.updates.apply();
    await flush();
    expect(t.env.reload).toHaveBeenCalledTimes(1);
  });

  it('画面に戻ってきたとき、1時間に1回まで新しい版を確かめる', async () => {
    const t = setup();
    t.updates.watch(() => {});
    await flush();
    t.visible();
    expect(t.reg.updates).toBe(0);
    t.advance(UPDATE_CHECK_INTERVAL_MS);
    t.visible();
    t.visible();
    expect(t.reg.updates).toBe(1);
  });

  it('別のタブで更新されて制御が移ったら、「あとで」のあとでも知らせる', async () => {
    const t = setup({ waiting: true });
    const cb = vi.fn();
    t.updates.watch(cb);
    await flush();
    expect(cb).toHaveBeenCalledTimes(1);
    t.sw.fire('controllerchange');
    expect(cb).toHaveBeenCalledTimes(2);
  });

  it('初めての起動で制御が始まったときは知らせない', async () => {
    const t = setup({ controller: false });
    const cb = vi.fn();
    t.updates.watch(cb);
    await flush();
    t.sw.fire('controllerchange');
    expect(cb).not.toHaveBeenCalled();
  });

  it('Service Worker が使えないブラウザでは何もしない', () => {
    const env: UpdateEnv = { sw: undefined, reload: vi.fn(), onVisible: () => {}, now: () => 0 };
    const u = new ServiceWorkerUpdates(env, silentLogger());
    const cb = vi.fn();
    u.watch(cb);
    expect(cb).not.toHaveBeenCalled();
    u.apply();
    expect(env.reload).toHaveBeenCalledTimes(1);
  });
});
