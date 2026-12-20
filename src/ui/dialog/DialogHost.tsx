// DLG-01〜07。ダイアログは同時に1つだけ開く。
import { useState } from 'preact/hooks';
import type { NameError } from '../../app/actions';
import { Dialog } from '../common/Dialog';
import { useApp } from '../context';
import { duration, rate as fmtRate, yen } from '../format';
import { L06, NAME_ERROR, UNSAVED_NAME } from '../text';

const Cancel = ({ onClick, label = '取り消し' }: { onClick: () => void; label?: string }) => (
  <button type="button" class="btn" data-cancel onClick={onClick}>
    {label}
  </button>
);

function NameDialog({ mode, initial }: { mode: 'saveAs' | 'rename'; initial: string }) {
  const { actions } = useApp();
  const [text, setText] = useState(initial);
  const [error, setError] = useState<NameError | null>(null);
  const submit = () => setError(actions.submitName(text));
  return (
    <Dialog
      title={mode === 'saveAs' ? '名前を付けて保存' : '名前の変更'}
      onCancel={actions.closeDialog}
      onSubmit={submit}
      initialFocus="#scenario-name"
      actions={
        <>
          <Cancel onClick={actions.closeDialog} />
          <button type="submit" class="btn btn-primary">
            保存
          </button>
        </>
      }
    >
      <label for="scenario-name" class="field-label">
        シナリオ名
      </label>
      <div class={`input-wrap${error ? ' has-error' : ''}`}>
        <input
          id="scenario-name"
          type="text"
          maxLength={40}
          value={text}
          autoComplete="off"
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? 'scenario-name-msg' : undefined}
          onInput={(e) => {
            setText(e.currentTarget.value);
            setError(null);
          }}
          onFocus={(e) => e.currentTarget.select()}
        />
      </div>
      {error && (
        <p id="scenario-name-msg" class="msg msg-error">
          <span aria-hidden="true">× </span>
          {NAME_ERROR[error]}
        </p>
      )}
    </Dialog>
  );
}

function ImportDialog() {
  const { state, actions } = useApp();
  const d = state.ui.dialog.value;
  const list = d?.kind === 'import' ? d.scenarios : [];
  const [checked, setChecked] = useState<ReadonlyArray<boolean>>(() => list.map(() => true));
  const selected = checked.flatMap((c, i) => (c ? [i] : []));
  const room = actions.importRoom();
  const over = selected.length > room;
  return (
    <Dialog
      title="JSON の読み込み"
      onCancel={actions.closeDialog}
      onSubmit={() => actions.confirmImport(selected)}
      actions={
        <>
          <Cancel onClick={actions.closeDialog} />
          <button type="submit" class="btn btn-primary" disabled={selected.length === 0 || over}>
            追加する
          </button>
        </>
      }
    >
      <p>追加するシナリオを選んでください。入力中の内容は変わりません。</p>
      <ul class="check-list">
        {list.map((s, i) => (
          <li key={i}>
            <label class="check">
              <input
                type="checkbox"
                checked={checked[i] ?? false}
                onChange={(e) => {
                  const on = e.currentTarget.checked;
                  setChecked(checked.map((c, j) => (j === i ? on : c)));
                }}
              />
              <span>{s.name}</span>
            </label>
          </li>
        ))}
      </ul>
      {over && (
        <p class="msg msg-warn">
          <span aria-hidden="true">! </span>
          {L06(room)}
        </p>
      )}
    </Dialog>
  );
}

export function DialogHost() {
  const { state, actions } = useApp();
  const d = state.ui.dialog.value;
  if (!d) return null;
  switch (d.kind) {
    case 'urlImport': {
      const i = d.input;
      const months = (i.termYears ?? 0) * 12 + (i.termMonths ?? 0);
      return (
        <Dialog
          title="この内容を読み込みますか？"
          onCancel={actions.cancelUrlImport}
          onSubmit={actions.confirmUrlImport}
          actions={
            <>
              <Cancel onClick={actions.cancelUrlImport} label="やめる" />
              <button type="submit" class="btn btn-primary">
                読み込む
              </button>
            </>
          }
        >
          <dl class="summary">
            <dt>残高</dt>
            <dd>{i.balance === null ? '−' : yen(i.balance)}</dd>
            <dt>残りの期間</dt>
            <dd>{duration(months)}</dd>
            <dt>金利の行数</dt>
            <dd>
              {i.rates.length}行（今は{fmtRate((i.rates[0]?.rate ?? 0) / 100)}）
            </dd>
          </dl>
          <p class="hint">読み込むと、新しいシナリオとして保存し、その内容に切り替えます。</p>
          {state.scenarios.unsaved.value && (
            <p class="msg msg-info">保存していない今の入力は、先にシナリオとして保存してから切り替えます。</p>
          )}
        </Dialog>
      );
    }
    case 'name':
      return <NameDialog key={d.mode} mode={d.mode} initial={d.initial} />;
    case 'unsaved':
      return (
        <Dialog
          title={`「${d.name ?? UNSAVED_NAME}」の変更を保存しますか？`}
          onCancel={actions.closeDialog}
          onSubmit={actions.unsavedSave}
          actions={
            <>
              <Cancel onClick={actions.closeDialog} />
              <button type="button" class="btn" onClick={actions.unsavedDiscard}>
                保存しない
              </button>
              <button type="submit" class="btn btn-primary">
                保存して切り替える
              </button>
            </>
          }
        >
          {d.name === null && <p class="hint">保存すると、新しいシナリオとして名前を付けて残します。</p>}
        </Dialog>
      );
    case 'delete':
      return (
        <Dialog
          title="シナリオの削除"
          onCancel={actions.closeDialog}
          onSubmit={actions.confirmDelete}
          actions={
            <>
              <Cancel onClick={actions.closeDialog} />
              <button type="submit" class="btn btn-danger">
                削除
              </button>
            </>
          }
        >
          <p>「{d.name}」を削除します。元には戻せません</p>
        </Dialog>
      );
    case 'import':
      return <ImportDialog />;
    case 'reset':
      return (
        <Dialog
          title="既定値に戻す"
          onCancel={actions.closeDialog}
          onSubmit={actions.confirmReset}
          actions={
            <>
              <Cancel onClick={actions.closeDialog} />
              <button type="submit" class="btn btn-primary">
                戻す
              </button>
            </>
          }
        >
          <p>入力中の内容を既定値に戻します。保存済みのシナリオは消えません</p>
        </Dialog>
      );
    case 'clearAll':
      return (
        <Dialog
          title="すべてのデータを削除"
          onCancel={actions.closeDialog}
          onSubmit={actions.confirmClearAll}
          actions={
            <>
              <Cancel onClick={actions.closeDialog} />
              <button type="submit" class="btn btn-danger">
                すべて削除
              </button>
            </>
          }
        >
          <p>この端末に保存した入力とシナリオをすべて削除します。元には戻せません</p>
        </Dialog>
      );
  }
}
