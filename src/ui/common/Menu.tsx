// ボタン＋メニュー。Esc と外側のクリックで閉じ、矢印キーで項目を移る。
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

export type MenuEntry =
  | { readonly kind: 'item'; readonly label: string; readonly onSelect: () => void; readonly disabled?: boolean; readonly current?: boolean }
  | { readonly kind: 'separator' }
  | { readonly kind: 'label'; readonly label: string };

export function Menu(props: {
  readonly label: ComponentChildren;
  readonly ariaLabel: string;
  readonly entries: ReadonlyArray<MenuEntry>;
  readonly buttonClass?: string;
  readonly align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    list.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(list.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
    next?.focus();
  };

  return (
    <div class={`menu menu-${props.align ?? 'right'}`} ref={root} onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        class={props.buttonClass ?? 'btn'}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={props.ariaLabel}
        onClick={() => setOpen(!open)}
      >
        {props.label}
      </button>
      {open && (
        <ul class="menu-list" ref={list}>
          {props.entries.map((e, i) =>
            e.kind === 'separator' ? (
              <li key={i} class="menu-sep" role="separator" />
            ) : e.kind === 'label' ? (
              <li key={i} class="menu-label">
                {e.label}
              </li>
            ) : (
              <li key={i}>
                <button
                  type="button"
                  class={`menu-item${e.current ? ' is-current' : ''}`}
                  disabled={e.disabled}
                  aria-current={e.current ? 'true' : undefined}
                  onClick={() => {
                    close(false);
                    e.onSelect();
                  }}
                >
                  {e.label}
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
