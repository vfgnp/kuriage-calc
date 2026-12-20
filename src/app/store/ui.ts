// 画面の状態：くわしく見るの開閉、明細のタブ、ダイアログ、お知らせ。
import { signal } from '@preact/signals';
import type { StoredInput } from '../../domain/raw';
import type { ImportedScenario, LoadErrorCode, YearTab } from '../ports';

export type Dialog =
  | { readonly kind: 'urlImport'; readonly input: StoredInput }
  | { readonly kind: 'name'; readonly mode: 'saveAs' | 'rename'; readonly initial: string }
  | { readonly kind: 'unsaved'; readonly targetId: string; readonly name: string | null }
  | { readonly kind: 'delete'; readonly name: string }
  | { readonly kind: 'import'; readonly scenarios: ReadonlyArray<ImportedScenario> }
  | { readonly kind: 'reset' }
  | { readonly kind: 'clearAll' };

export type ToastCode =
  | 'saved'
  | 'duplicated'
  | 'deleted'
  | 'urlCopied'
  | 'urlShared'
  | 'loaded'
  | 'loadedKept'
  | 'imported'
  | 'clearedAll'
  | 'taxLimitSet'
  | 'diagnosticsCopied'
  | 'D-04'
  | 'S-01'
  | 'S-04'
  | 'S-05'
  | LoadErrorCode;

export interface Toast {
  readonly id: number;
  readonly code: ToastCode;
  readonly value?: number;
  /** エラーは「閉じる」を押すまで残す。 */
  readonly error: boolean;
}

export function createUiState() {
  const detailOpen = signal(false);
  const yearTab = signal<YearTab>('budget');
  const dialog = signal<Dialog | null>(null);
  const toasts = signal<ReadonlyArray<Toast>>([]);
  /** Service Worker が新しい版を見つけた（③で使う）。 */
  const updateAvailable = signal(false);
  return { detailOpen, yearTab, dialog, toasts, updateAvailable };
}

export type UiStore = ReturnType<typeof createUiState>;
