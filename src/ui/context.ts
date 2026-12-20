import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { AppActions, AppState } from '../app/actions';

export interface UiContext {
  readonly state: AppState;
  readonly actions: AppActions;
  /** 暦の今年（端末の日付から）。 */
  readonly thisYear: number;
  readonly version: string;
}

export const AppContext = createContext<UiContext | null>(null);

export function useApp(): UiContext {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('AppContext is missing');
  return ctx;
}

/** 次の描画のあとで、その id の要素にフォーカスを移す（行を足したときなど）。 */
export function focusAfterRender(domId: string, tries = 5) {
  setTimeout(() => {
    const el = document.getElementById(domId);
    if (el) el.focus();
    else if (tries > 0) focusAfterRender(domId, tries - 1);
  }, 0);
}

/** 欄の DOM の id（エラーの見出しから移るときに使う）。 */
export const fieldDomId = (field: string) => `f-${field.replace(/\./g, '-')}`;
