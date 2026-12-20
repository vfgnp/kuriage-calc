// シナリオの状態：保存済みの一覧と、開いているシナリオ。
import { computed, signal, type ReadonlySignal } from '@preact/signals';
import { DEFAULT_STORED, sameStored, toStored, type RawInput } from '../../domain/raw';
import type { SavedScenario } from '../ports';

export function createScenarioState(raw: ReadonlySignal<RawInput>) {
  const list = signal<ReadonlyArray<SavedScenario>>([]);
  const currentId = signal<string | null>(null);
  const current = computed(() => list.value.find((s) => s.id === currentId.value) ?? null);
  /** 開いているシナリオから入力が変わったか（名前の末尾の「●」）。 */
  const dirty = computed(() => {
    const sc = current.value;
    return sc !== null && !sameStored(toStored(raw.value), sc.input);
  });
  /** 今の入力が、どこにも保存されていないか（シナリオ未選択で既定値から変えた、または「●」）。 */
  const unsaved = computed(() => (current.value === null ? !sameStored(toStored(raw.value), DEFAULT_STORED) : dirty.value));
  return { list, currentId, current, dirty, unsaved };
}

export type ScenarioState = ReturnType<typeof createScenarioState>;
