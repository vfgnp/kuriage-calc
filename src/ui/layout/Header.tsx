// A ヘッダー：アプリ名、シナリオメニュー（A-2）、アプリメニュー（A-3）。
import { useRef } from 'preact/hooks';
import { Menu, type MenuEntry } from '../common/Menu';
import { useApp } from '../context';
import { APP_NAME, UNSAVED_NAME } from '../text';

export function Header() {
  const { state, actions } = useApp();
  const file = useRef<HTMLInputElement>(null);
  const { list, current, dirty, currentId } = state.scenarios;
  const cur = current.value;
  const noScenario = cur === null;
  const label = `${cur?.name ?? UNSAVED_NAME}${dirty.value ? ' ●' : ''}`;

  const scenarioEntries: MenuEntry[] = [
    ...(list.value.length
      ? list.value.map(
          (s): MenuEntry => ({
            kind: 'item',
            label: s.name,
            current: s.id === currentId.value,
            onSelect: () => actions.selectScenario(s.id),
          }),
        )
      : [{ kind: 'label', label: '保存したシナリオはありません' } as const]),
    { kind: 'separator' },
    { kind: 'item', label: '上書き保存', disabled: noScenario, onSelect: actions.saveOverwrite },
    { kind: 'item', label: '名前を付けて保存', onSelect: actions.openSaveAs },
    { kind: 'item', label: '名前の変更', disabled: noScenario, onSelect: actions.openRename },
    { kind: 'item', label: '複製', disabled: noScenario, onSelect: actions.duplicate },
    { kind: 'item', label: '削除', disabled: noScenario, onSelect: actions.openDelete },
    { kind: 'separator' },
    { kind: 'item', label: 'URL をコピー', onSelect: () => void actions.copyUrl() },
    { kind: 'label', label: 'JSON で保存' },
    { kind: 'item', label: '　今のシナリオ', onSelect: () => void actions.exportJson('current') },
    { kind: 'item', label: '　すべてのシナリオ', disabled: list.value.length === 0, onSelect: () => void actions.exportJson('all') },
    { kind: 'item', label: 'JSON を読み込む', onSelect: () => file.current?.click() },
  ];

  const appEntries: MenuEntry[] = [
    { kind: 'item', label: '既定値に戻す', onSelect: actions.openReset },
    { kind: 'item', label: 'すべてのデータを削除', onSelect: actions.openClearAll },
    { kind: 'item', label: '診断情報をコピー', onSelect: () => void actions.copyDiagnostics() },
  ];

  return (
    <header class="header">
      <div class="header-inner">
        <h1 class="app-name">{APP_NAME}</h1>
        <div class="header-menus">
          <Menu
            label={
              <>
                <span class="scenario-name">{label}</span>
                <span aria-hidden="true"> ▾</span>
              </>
            }
            ariaLabel={`シナリオ：${label}`}
            entries={scenarioEntries}
            buttonClass="btn btn-scenario"
          />
          <Menu label="…" ariaLabel="アプリのメニュー" entries={appEntries} buttonClass="btn btn-icon" />
        </div>
      </div>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        class="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (f) void actions.importJsonFile(f);
        }}
      />
    </header>
  );
}
