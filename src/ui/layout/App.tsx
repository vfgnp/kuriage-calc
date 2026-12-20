// 全体のレイアウト（スマホ1カラム／PC2カラム）。
import { DetailSection } from '../detail/DetailSection';
import { DialogHost } from '../dialog/DialogHost';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { Toasts } from '../common/Toasts';
import { InputPanel } from '../input/InputPanel';
import { ResultPanel } from '../result/ResultPanel';
import { Footer } from './Footer';
import { Header } from './Header';
import { UpdateBanner } from './UpdateBanner';

export function App({ onError }: { onError?: (e: unknown) => void }) {
  return (
    <div class="app">
      <Header />
      <UpdateBanner />
      <main class="layout">
        <div class="area-result">
          <ErrorBoundary onError={onError}>
            <ResultPanel />
          </ErrorBoundary>
        </div>
        <div class="area-input">
          <ErrorBoundary onError={onError}>
            <InputPanel />
          </ErrorBoundary>
        </div>
        <div class="area-detail">
          <ErrorBoundary onError={onError}>
            <DetailSection />
          </ErrorBoundary>
        </div>
      </main>
      <Footer />
      <DialogHost />
      <Toasts />
    </div>
  );
}
