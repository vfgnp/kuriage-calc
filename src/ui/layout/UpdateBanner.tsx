import { useApp } from '../context';

/** BNR-01 新しい版のお知らせ（ACT-39）。 */
export function UpdateBanner() {
  const { state, actions } = useApp();
  if (!state.ui.updateAvailable.value) return null;
  return (
    <div class="banner" role="status">
      <span>新しい版があります</span>
      <div class="banner-actions">
        <button type="button" class="btn" onClick={actions.dismissUpdate}>
          あとで
        </button>
        <button type="button" class="btn btn-primary" onClick={actions.applyUpdate}>
          更新する
        </button>
      </div>
    </div>
  );
}
