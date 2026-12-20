// 起動処理：インフラの部品を組み立ててアプリに渡し、画面を描く。
import { render } from 'preact';
import { createApp } from './app/actions';
import type { Ports } from './app/ports';
import { systemClock } from './infra/clock';
import { MemoryLogger } from './infra/logger';
import { ServiceWorkerUpdates, browserUpdateEnv } from './infra/pwa/updateService';
import { ShareService } from './infra/share/shareService';
import { ScenarioRepository, getLocalStorage } from './infra/storage/scenarioRepository';
import { CalcClient } from './infra/worker/calcClient';
import { createCalcWorker } from './infra/worker/createWorker';
import './styles/tokens.css';
import './styles/app.css';
import { AppContext } from './ui/context';
import { App } from './ui/layout/App';

const debug = new URLSearchParams(window.location.search).get('debug') === '1';
const logger = new MemoryLogger(__APP_VERSION__, debug ? 'debug' : 'warn');

window.addEventListener('error', (e) => logger.error('ui', 'uncaught', { message: e.message }));
window.addEventListener('unhandledrejection', (e) =>
  logger.error('ui', 'unhandled-rejection', { message: e.reason instanceof Error ? e.reason.message : String(e.reason) }),
);

const ports: Ports = {
  calc: new CalcClient(createCalcWorker, logger),
  updates: new ServiceWorkerUpdates(browserUpdateEnv(window), logger),
  store: new ScenarioRepository(getLocalStorage(), logger, window),
  share: new ShareService(),
  clock: systemClock,
  logger,
  newId: () => crypto.randomUUID(),
};

const app = createApp(ports, { version: __APP_VERSION__ });
// ページを離れるときは、待っている保存をすぐ行う
window.addEventListener('pagehide', app.actions.saveNow);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') app.actions.saveNow();
});
const root = document.getElementById('app');
if (root) {
  render(
    <AppContext.Provider value={{ ...app, thisYear: systemClock.now().getFullYear(), version: __APP_VERSION__ }}>
      <App onError={(e) => logger.error('ui', 'render', { message: e instanceof Error ? e.message : String(e) })} />
    </AppContext.Provider>,
    root,
  );
}
void app.actions.init();
