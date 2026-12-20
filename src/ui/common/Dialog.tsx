// <dialog> の共通部品（画面設計書 2.3）。Esc と背景のクリックは「取り消し」と同じ。
import type { ComponentChildren } from 'preact';
import { useId, useLayoutEffect, useRef } from 'preact/hooks';

export function Dialog(props: {
  readonly title: string;
  readonly onCancel: () => void;
  readonly children: ComponentChildren;
  readonly actions: ComponentChildren;
  /** 開いたときに最初にフォーカスする要素の選択子。既定は「取り消し」。 */
  readonly initialFocus?: string;
  readonly onSubmit?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // 描画の直後に開く（useEffect だと1フレーム閉じたまま見える）
  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    const opener = document.activeElement as HTMLElement | null;
    if (typeof d.showModal === 'function' && !d.open) d.showModal();
    else d.setAttribute('open', '');
    const target = d.querySelector<HTMLElement>(props.initialFocus ?? '[data-cancel]');
    target?.focus();
    return () => opener?.focus?.();
  }, []);

  return (
    <dialog
      ref={ref}
      class="dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        props.onCancel();
      }}
      onClick={(e) => {
        // 背景（dialog 要素そのもの）のクリック
        if (e.target === ref.current) props.onCancel();
      }}
    >
      <form
        method="dialog"
        class="dialog-body"
        onSubmit={(e) => {
          e.preventDefault();
          props.onSubmit?.();
        }}
      >
        <h2 id={titleId} class="dialog-title">
          {props.title}
        </h2>
        <div class="dialog-content">{props.children}</div>
        <div class="dialog-actions">{props.actions}</div>
      </form>
    </dialog>
  );
}
