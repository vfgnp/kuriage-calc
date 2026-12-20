import { useApp } from '../context';
import { toastText } from '../text';

/** お知らせ（TST-01）。読み上げソフトにも伝わるよう aria-live で通知する。 */
export function Toasts() {
  const { state, actions } = useApp();
  const toasts = state.ui.toasts.value;
  return (
    <div class="toasts" aria-live="polite" aria-atomic="false">
      {toasts.map((t) => (
        <div key={t.id} class={`toast${t.error ? ' toast-error' : ''}`} role={t.error ? 'alert' : 'status'}>
          <span class="toast-text">{toastText(t.code, t.value)}</span>
          <button type="button" class="toast-close" aria-label="閉じる" onClick={() => actions.dismissToast(t.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
