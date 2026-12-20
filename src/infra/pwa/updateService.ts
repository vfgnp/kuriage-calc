// 新しい版の検出と切り替え（基本設計書 6.4、画面設計書 BNR-01・ACT-39）。
// Service Worker の登録は vite-plugin-pwa が出力する registerSW.js が行う（injectRegister: 'script'）。
// ここではブラウザ標準の API だけで、待機中の新しい版を見つけて知らせ、「更新する」で切り替える。
import type { Logger, UpdateGateway } from '../../app/ports';

/** 長く開いたままのときに、新しい版を確かめに行く間隔の下限。 */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

export interface UpdateEnv {
  readonly sw: ServiceWorkerContainer | undefined;
  readonly reload: () => void;
  readonly onVisible: (cb: () => void) => void;
  readonly now: () => number;
}

export function browserUpdateEnv(win: Window): UpdateEnv {
  return {
    sw: 'serviceWorker' in win.navigator ? win.navigator.serviceWorker : undefined,
    reload: () => win.location.reload(),
    onVisible: (cb) =>
      win.document.addEventListener('visibilitychange', () => {
        if (win.document.visibilityState === 'visible') cb();
      }),
    now: () => Date.now(),
  };
}

export class ServiceWorkerUpdates implements UpdateGateway {
  private lastCheck: number;

  constructor(
    private readonly env: UpdateEnv,
    private readonly logger: Logger,
  ) {
    this.lastCheck = env.now();
  }

  watch(onAvailable: () => void): void {
    const sw = this.env.sw;
    if (!sw) return;
    let notified = false;
    const notify = () => {
      if (notified) return;
      notified = true;
      onAvailable();
    };
    // 初めての起動（controller がない）では、入った版がそのまま使われるので知らせない
    const isUpdate = () => sw.controller !== null;
    // 別のタブで「更新する」が押されると、このタブも新しい版の制御に移る。古い画面のままなので知らせる
    // （「更新する」は待機中の版がないので、そのまま再読み込みになる）
    const hadController = sw.controller !== null;
    // 「あとで」で閉じたあとでも、もう一度知らせる
    sw.addEventListener('controllerchange', () => {
      if (hadController) onAvailable();
    });

    void sw.ready
      .then((reg) => {
        if (reg.waiting && isUpdate()) notify();
        reg.addEventListener('updatefound', () => {
          const w = reg.installing;
          if (!w) return;
          w.addEventListener('statechange', () => {
            if (w.state === 'installed' && isUpdate()) notify();
          });
        });
        // 開いたままの画面に戻ってきたとき、1時間に1回まで新しい版を確かめる
        this.env.onVisible(() => {
          const now = this.env.now();
          if (now - this.lastCheck < UPDATE_CHECK_INTERVAL_MS) return;
          this.lastCheck = now;
          reg.update().catch((e: unknown) => this.logger.info('pwa', 'update-check-failed', { message: String(e) }));
        });
      })
      .catch((e: unknown) => this.logger.warn('pwa', 'sw-not-ready', { message: String(e) }));
  }

  apply(): void {
    const sw = this.env.sw;
    if (!sw) {
      this.env.reload();
      return;
    }
    void sw
      .getRegistration()
      .then((reg) => {
        const waiting = reg?.waiting;
        if (!waiting) {
          this.env.reload();
          return;
        }
        // 新しい版が制御を始めたら再読み込みする（1回だけ）
        let done = false;
        sw.addEventListener('controllerchange', () => {
          if (done) return;
          done = true;
          this.env.reload();
        });
        waiting.postMessage({ type: 'SKIP_WAITING' });
      })
      .catch((e: unknown) => {
        this.logger.error('pwa', 'update-failed', { message: String(e) });
        this.env.reload();
      });
  }
}
