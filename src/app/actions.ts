// 操作の流れ（入力 → 整形 → 計算依頼 → 保存）とシナリオ操作（画面設計書 5章）。
// 画面の部品は状態を直接書き換えず、ここの関数を呼ぶ。
import { batch } from '@preact/signals';
import type { NamedRates } from '../calc';
import {
  MAX_MANUAL_ROWS,
  MAX_RATE_ROWS,
  defaultRaw,
  fromStored,
  parseNumber,
  toStored,
  type NumField,
  type RawInput,
  type RawManualRow,
  type StoredInput,
} from '../domain/raw';
import { ratesFrom, taxLimitFrom, validate } from '../domain/validate';
import type { ImportedScenario, LoadErrorCode, Ports, SavedScenario, UiState, YearTab } from './ports';
import { createInputState } from './store/input';
import { createResultState } from './store/result';
import { createScenarioState } from './store/scenarios';
import { createUiState, type ToastCode } from './store/ui';

export const MAX_SCENARIOS = 50;
export const MAX_NAME_LENGTH = 40;
export const TOAST_MS = 4000;

export interface AppOptions {
  readonly debounceMs?: number;
  readonly saveDelayMs?: number;
  readonly slowMs?: number;
  /** ログに残すアプリの版。 */
  readonly version?: string;
}

export type NameError = 'D-01' | 'D-02' | 'D-03';

const pad = (n: number) => String(n).padStart(2, '0');

/** 同じ名前があれば末尾に「（2）」「（3）」…を付ける。40文字に収まるよう元の名前を削る。 */
export function uniqueName(base: string, taken: ReadonlyArray<string>): string {
  const fit = (s: string, suffix: string) => s.slice(0, MAX_NAME_LENGTH - suffix.length) + suffix;
  let name = fit(base, '');
  for (let n = 2; taken.includes(name); n++) name = fit(base, `（${n}）`);
  return name;
}

export function createApp(ports: Ports, opts: AppOptions = {}) {
  const debounceMs = opts.debounceMs ?? 150;
  const saveDelayMs = opts.saveDelayMs ?? 300;
  const slowMs = opts.slowMs ?? 300;
  const version = opts.version ?? 'dev';
  const { calc, store, share, clock, logger, newId, updates } = ports;

  const input = createInputState(defaultRaw(newId));
  const result = createResultState();
  const scenarios = createScenarioState(input.raw);
  const ui = createUiState();

  let mainId = 0;
  let validateTimer: ReturnType<typeof setTimeout> | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let slowTimer: ReturnType<typeof setTimeout> | null = null;
  let toastId = 0;
  let storageWarned = false;

  // ---- お知らせ ----
  function toast(code: ToastCode, value?: number) {
    const error = /^[DLS]-/.test(code) || ['tooLarge', 'invalid', 'newerVersion', 'brokenUrl', 'noScenarios'].includes(code);
    const id = ++toastId;
    const t = value === undefined ? { id, code, error } : { id, code, value, error };
    ui.toasts.value = [...ui.toasts.value, t];
    if (!error) setTimeout(() => dismissToast(t.id), TOAST_MS);
  }
  function dismissToast(id: number) {
    ui.toasts.value = ui.toasts.value.filter((t) => t.id !== id);
  }
  function saved(ok: boolean) {
    if (!ok && !storageWarned) {
      storageWarned = true;
      toast('S-01');
    }
  }

  // ---- 計算 ----
  function revalidateNow() {
    if (validateTimer) clearTimeout(validateTimer);
    validateTimer = null;
    const v = validate(input.raw.value);
    input.validation.value = v;
    if (v.input) void runMain();
  }

  async function runMain() {
    const v = input.validation.value;
    if (!v.input) return;
    const id = ++mainId;
    const calcInput = v.input;
    result.running.value = true;
    if (slowTimer) clearTimeout(slowTimer);
    slowTimer = setTimeout(() => {
      if (id === mainId) result.slow.value = true;
    }, slowMs);
    const reply = await calc.calcMain(calcInput, id);
    if (reply.status === 'superseded' || id !== mainId) return;
    if (slowTimer) clearTimeout(slowTimer);
    batch(() => {
      result.running.value = false;
      result.slow.value = false;
      if (reply.status === 'ok') {
        result.output.value = reply.output;
        result.outputId.value = id;
        result.outputInput.value = calcInput;
        result.error.value = null;
      } else {
        result.error.value = reply.code;
      }
    });
    if (reply.status === 'ok') {
      logger.debug('calc', 'done', { ms: Math.round(reply.elapsedMs), exact: reply.output.budget.exact });
      if (reply.output.budget.approxReason) logger.info('calc', 'approx', { reason: reply.output.budget.approxReason });
      if (reply.elapsedMs > 1000) logger.warn('calc', 'slow', { ms: Math.round(reply.elapsedMs) });
      if (ui.detailOpen.value) void runRobustness();
    } else {
      logger.warn('calc', 'failed', { code: reply.code });
    }
  }

  function scenarioRates(): NamedRates[] {
    return scenarios.list.value.map((sc) => ({ id: sc.id, name: sc.name, rates: ratesFrom(fromStored(sc.input, newId).rates) }));
  }

  async function runRobustness() {
    const out = result.output.value;
    const calcInput = result.outputInput.value;
    if (!out || !calcInput) return;
    const basedOn = result.outputId.value;
    result.robustRunning.value = true;
    const reply = await calc.calcRobustness({ input: calcInput, plan: out.budget.schedule, basedOn, scenarios: scenarioRates() });
    if (reply.status === 'superseded') return;
    batch(() => {
      result.robustRunning.value = false;
      if (reply.status === 'ok') {
        // その間に入力が変わって basedOn が古くなった応答は捨てる
        if (basedOn !== result.outputId.value) return;
        result.robust.value = reply.output;
        result.robustBasedOn.value = basedOn;
        result.robustError.value = null;
      } else {
        result.robustError.value = reply.code;
      }
    });
  }

  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      saved(store.saveCurrent({ input: toStored(input.raw.value), scenarioId: scenarios.currentId.value }));
    }, saveDelayMs);
  }

  /** 待っている保存をすぐ行う（ページを離れるとき、更新の前）。 */
  function saveNow() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    saveTimer = null;
    saved(store.saveCurrent({ input: toStored(input.raw.value), scenarioId: scenarios.currentId.value }));
  }

  /** 入力を変えたとき（ACT-02）：150 ミリ秒後に検証して計算、300 ミリ秒後に保存する。 */
  function changed(next: RawInput) {
    input.raw.value = next;
    if (validateTimer) clearTimeout(validateTimer);
    validateTimer = setTimeout(revalidateNow, debounceMs);
    scheduleSave();
  }

  /** 入力をまるごと入れ替える（シナリオの切り替え、既定値に戻すなど）。すぐ計算する。 */
  function replaceInput(next: RawInput, scenarioId: string | null) {
    batch(() => {
      input.raw.value = next;
      scenarios.currentId.value = scenarioId;
      input.focused.value = null;
    });
    revalidateNow();
    scheduleSave();
  }

  const raw = () => input.raw.value;

  // ---- 入力欄 ----
  function setField(name: NumField, text: string) {
    changed({ ...raw(), [name]: text });
  }
  function setMonth(month: number) {
    changed({ ...raw(), currentMonth: month });
  }
  function setThisMonth() {
    setMonth(clock.now().getMonth() + 1);
  }
  function setMethod(method: RawInput['method']) {
    changed({ ...raw(), method });
  }

  function addRate(): string | null {
    const rows = raw().rates;
    if (rows.length >= MAX_RATE_ROWS) return null;
    const last = rows[rows.length - 1];
    const from = last ? parseNumber(last.fromYear) : { kind: 'blank' as const };
    const fromYear = rows.length === 0 ? 0 : (from.kind === 'num' ? from.value : 0) + 5;
    const row = { id: newId(), fromYear: String(Math.min(50, fromYear)), rate: last?.rate ?? '1.0' };
    changed({ ...raw(), rates: [...rows, row] });
    return row.id;
  }
  function removeRate(id: string) {
    const rows = raw().rates;
    if (rows[0]?.id === id) return; // 1行目は消さない
    changed({ ...raw(), rates: rows.filter((r) => r.id !== id) });
  }
  function setRate(id: string, key: 'fromYear' | 'rate', text: string) {
    changed({ ...raw(), rates: raw().rates.map((r) => (r.id === id ? { ...r, [key]: text } : r)) });
  }
  /** 欄からフォーカスが外れたときに「何年後から」の順に並べ替える（1行目は動かさない）。 */
  function sortRates() {
    const [first, ...rest] = raw().rates;
    if (!first) return;
    const key = (t: string) => {
      const p = parseNumber(t);
      return p.kind === 'num' ? p.value : 0;
    };
    const sorted = [...rest].sort((a, b) => key(a.fromYear) - key(b.fromYear));
    if (sorted.every((r, i) => r === rest[i])) return;
    changed({ ...raw(), rates: [first, ...sorted] });
  }

  function addManual(type: 'once' | 'yearly'): string | null {
    const rows = raw().manualPlan;
    if (rows.length >= MAX_MANUAL_ROWS) return null;
    const row: RawManualRow =
      type === 'once'
        ? { id: newId(), type, slot: 0, amount: '100' }
        : { id: newId(), type, startSlot: 0, years: '5', amount: '100' };
    changed({ ...raw(), manualPlan: [...rows, row] });
    return row.id;
  }
  function removeManual(id: string) {
    changed({ ...raw(), manualPlan: raw().manualPlan.filter((r) => r.id !== id) });
  }
  function setManual(id: string, patch: { slot?: number; amount?: string; years?: string }) {
    changed({
      ...raw(),
      manualPlan: raw().manualPlan.map((r) => {
        if (r.id !== id) return r;
        if (r.type === 'once')
          return { ...r, ...(patch.slot !== undefined && { slot: patch.slot }), ...(patch.amount !== undefined && { amount: patch.amount }) };
        return {
          ...r,
          ...(patch.slot !== undefined && { startSlot: patch.slot }),
          ...(patch.amount !== undefined && { amount: patch.amount }),
          ...(patch.years !== undefined && { years: patch.years }),
        };
      }),
    });
  }

  function focus(field: string) {
    input.focused.value = field;
  }
  function blur(field: string) {
    if (input.focused.value === field) input.focused.value = null;
  }

  // ---- くわしく見る ----
  function saveUi() {
    const state: UiState = { detailOpen: ui.detailOpen.value, yearTab: ui.yearTab.value };
    saved(store.saveUi(state));
  }
  function toggleDetail() {
    ui.detailOpen.value = !ui.detailOpen.value;
    saveUi();
    if (ui.detailOpen.value && result.output.value && result.robustBasedOn.value !== result.outputId.value) void runRobustness();
  }
  function setYearTab(tab: YearTab) {
    ui.yearTab.value = tab;
    saveUi();
  }
  /** 「上限に入れる」（ACT-08）。 */
  function applyTaxLimit() {
    const v = taxLimitFrom(raw());
    if (v === null) return;
    setField('taxLimit', String(v));
    toast('taxLimitSet', v);
  }

  // ---- シナリオ ----
  function setScenarios(list: ReadonlyArray<SavedScenario>) {
    scenarios.list.value = list;
    saved(store.saveScenarios(list));
    if (ui.detailOpen.value) void runRobustness();
  }
  const names = (exceptId?: string) => scenarios.list.value.filter((s) => s.id !== exceptId).map((s) => s.name);
  const nowIso = () => clock.now().toISOString();

  function addScenario(name: string, stored: StoredInput): SavedScenario {
    const sc: SavedScenario = { id: newId(), name, savedAt: nowIso(), input: stored };
    setScenarios([...scenarios.list.value, sc]);
    return sc;
  }

  function switchTo(id: string) {
    const sc = scenarios.list.value.find((s) => s.id === id);
    if (!sc) return;
    replaceInput(fromStored(sc.input, newId), sc.id);
  }

  /** 一覧からシナリオを選ぶ（ACT-11）。 */
  function selectScenario(id: string) {
    if (id === scenarios.currentId.value && !scenarios.dirty.value) return;
    const cur = scenarios.current.value;
    if (cur ? scenarios.dirty.value : true) {
      ui.dialog.value = { kind: 'unsaved', targetId: id, name: cur?.name ?? null };
      return;
    }
    switchTo(id);
  }

  /** 上書き保存（ACT-12）。 */
  function saveOverwrite() {
    const cur = scenarios.current.value;
    if (!cur) return;
    setScenarios(scenarios.list.value.map((s) => (s.id === cur.id ? { ...s, input: toStored(raw()), savedAt: nowIso() } : s)));
    toast('saved');
  }

  function defaultName() {
    const taken = names();
    let n = 1;
    while (taken.includes(`シナリオ ${n}`)) n++;
    return `シナリオ ${n}`;
  }

  function openSaveAs() {
    if (scenarios.list.value.length >= MAX_SCENARIOS) return toast('D-04');
    ui.dialog.value = { kind: 'name', mode: 'saveAs', initial: defaultName() };
  }
  function openRename() {
    const cur = scenarios.current.value;
    if (cur) ui.dialog.value = { kind: 'name', mode: 'rename', initial: cur.name };
  }

  /** 名前の検証（V-21〜V-23）。 */
  function checkName(text: string, exceptId?: string): NameError | null {
    const name = text.trim();
    if (name.length === 0) return 'D-01';
    if (name.length > MAX_NAME_LENGTH) return 'D-02';
    if (names(exceptId).includes(name)) return 'D-03';
    return null;
  }

  /** DLG-02「保存」（ACT-33）。問題があればエラーを返し、ダイアログは閉じない。 */
  function submitName(text: string): NameError | null {
    const d = ui.dialog.value;
    if (d?.kind !== 'name') return null;
    const name = text.trim().replace(/[\r\n]/g, '');
    if (d.mode === 'rename') {
      const cur = scenarios.current.value;
      if (!cur) return null;
      const err = checkName(name, cur.id);
      if (err) return err;
      setScenarios(scenarios.list.value.map((s) => (s.id === cur.id ? { ...s, name } : s)));
    } else {
      const err = checkName(name);
      if (err) return err;
      if (scenarios.list.value.length >= MAX_SCENARIOS) {
        ui.dialog.value = null;
        toast('D-04');
        return null;
      }
      const sc = addScenario(name, toStored(raw()));
      scenarios.currentId.value = sc.id;
      scheduleSave();
    }
    ui.dialog.value = null;
    toast('saved');
    return null;
  }

  /** 複製（ACT-15）。 */
  function duplicate() {
    const cur = scenarios.current.value;
    if (!cur) return;
    if (scenarios.list.value.length >= MAX_SCENARIOS) return toast('D-04');
    const suffix = 'のコピー';
    const name = uniqueName(cur.name.slice(0, MAX_NAME_LENGTH - suffix.length) + suffix, names());
    const sc = addScenario(name, toStored(raw()));
    scenarios.currentId.value = sc.id;
    scheduleSave();
    toast('duplicated');
  }

  function openDelete() {
    const cur = scenarios.current.value;
    if (cur) ui.dialog.value = { kind: 'delete', name: cur.name };
  }
  /** DLG-04「削除」（ACT-35）：入力中の内容はそのまま残す。 */
  function confirmDelete() {
    const id = scenarios.currentId.value;
    ui.dialog.value = null;
    if (!id) return;
    scenarios.currentId.value = null;
    setScenarios(scenarios.list.value.filter((s) => s.id !== id));
    scheduleSave();
    toast('deleted');
  }

  /** DLG-03（ACT-34）。開いているシナリオがないときは、新しいシナリオとして保存してから切り替える。 */
  function unsavedSave() {
    const d = ui.dialog.value;
    if (d?.kind !== 'unsaved') return;
    ui.dialog.value = null;
    if (scenarios.current.value) saveOverwrite();
    else {
      if (scenarios.list.value.length >= MAX_SCENARIOS) return toast('D-04');
      addScenario(defaultName(), toStored(raw()));
      toast('saved');
    }
    switchTo(d.targetId);
  }
  function unsavedDiscard() {
    const d = ui.dialog.value;
    if (d?.kind !== 'unsaved') return;
    ui.dialog.value = null;
    switchTo(d.targetId);
  }

  // ---- URL ----
  /** URL をコピー（ACT-17）。 */
  async function copyUrl() {
    const url = await share.encodeUrl(toStored(raw()));
    logger.info('share', 'url', { length: url.length });
    const r = await share.shareUrl(url);
    if (r === 'copied') toast('urlCopied');
    else if (r === 'shared') toast('urlShared');
    else if (r === 'failed') toast('S-04');
  }

  /** DLG-01「読み込む」（ACT-31）。 */
  function confirmUrlImport() {
    const d = ui.dialog.value;
    if (d?.kind !== 'urlImport') return;
    ui.dialog.value = null;
    // 保存していない今の入力は、置き換える前にシナリオとして残す（入力を失わない）
    const keep = scenarios.unsaved.value;
    // 入りきらないときは読み込まず、URL も残す（シナリオを削除してから再読み込みすれば、もう一度確認が出る）
    if (scenarios.list.value.length + (keep ? 2 : 1) > MAX_SCENARIOS) return toast('D-04');
    share.clearHash();
    const n = clock.now();
    const date = `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
    if (keep) addScenario(uniqueName(`保存していない入力（${date}）`, names()), toStored(raw()));
    const sc = addScenario(uniqueName(`URL から読み込み（${date}）`, names()), d.input);
    replaceInput(fromStored(sc.input, newId), sc.id);
    toast(keep ? 'loadedKept' : 'loaded');
  }
  /** DLG-01「やめる」（ACT-32）：もう一度聞かないよう URL から #s= を消す。 */
  function cancelUrlImport() {
    ui.dialog.value = null;
    share.clearHash();
  }

  // ---- JSON ----
  /** JSON で保存（ACT-18）。 */
  async function exportJson(scope: 'current' | 'all') {
    const cur = scenarios.current.value;
    const list: ImportedScenario[] =
      scope === 'all'
        ? scenarios.list.value.map((s) => ({ name: s.name, savedAt: s.savedAt, input: s.input }))
        : [{ name: cur?.name ?? '保存していない入力', savedAt: nowIso(), input: toStored(raw()) }];
    if (list.length === 0) return;
    try {
      await share.exportJson(list, clock.now());
      logger.info('share', 'export', { count: list.length });
    } catch (e) {
      logger.error('share', 'export-failed', { error: e instanceof Error ? e.name : 'unknown' });
    }
  }

  /** JSON を読み込む（ACT-19）。 */
  async function importJsonFile(file: File) {
    const r = await share.parseJsonFile(file);
    if (!r.ok) {
      logger.error('share', 'import-failed', { reason: r.error, size: file.size });
      return toast(r.error);
    }
    ui.dialog.value = { kind: 'import', scenarios: r.value };
  }
  /** DLG-05「追加する」（ACT-36）：入力中の内容は変えない。 */
  function confirmImport(indexes: ReadonlyArray<number>) {
    const d = ui.dialog.value;
    if (d?.kind !== 'import') return;
    const room = MAX_SCENARIOS - scenarios.list.value.length;
    if (indexes.length === 0 || indexes.length > room) return;
    const added: SavedScenario[] = [];
    const taken = names();
    for (const i of indexes) {
      const s = d.scenarios[i];
      if (!s) continue;
      const name = uniqueName(s.name, taken);
      taken.push(name);
      added.push({ id: newId(), name, savedAt: s.savedAt || nowIso(), input: s.input });
    }
    ui.dialog.value = null;
    setScenarios([...scenarios.list.value, ...added]);
    toast('imported', added.length);
  }
  const importRoom = () => MAX_SCENARIOS - scenarios.list.value.length;

  // ---- アプリメニュー ----
  function openReset() {
    ui.dialog.value = { kind: 'reset' };
  }
  /** DLG-06「戻す」（ACT-37）：保存済みのシナリオは消さない。 */
  function confirmReset() {
    ui.dialog.value = null;
    replaceInput(defaultRaw(newId), scenarios.currentId.value);
  }
  function openClearAll() {
    ui.dialog.value = { kind: 'clearAll' };
  }
  /** DLG-07「すべて削除」（ACT-38）。 */
  function confirmClearAll() {
    ui.dialog.value = null;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    store.clearAll();
    batch(() => {
      scenarios.list.value = [];
      scenarios.currentId.value = null;
      ui.detailOpen.value = false;
      ui.yearTab.value = 'budget';
      input.raw.value = defaultRaw(newId);
      input.focused.value = null;
      result.robust.value = null;
    });
    revalidateNow();
    toast('clearedAll');
  }
  async function copyDiagnostics() {
    toast((await share.copyText(logger.diagnostics())) ? 'diagnosticsCopied' : 'S-04');
  }

  function closeDialog() {
    ui.dialog.value = null;
  }
  /** BNR-01「あとで」：帯を閉じ、次に起動したときにまた出す。 */
  function dismissUpdate() {
    ui.updateAvailable.value = false;
    logger.info('pwa', 'update-later');
  }

  /** BNR-01「更新する」（ACT-39）：入力を保存してから新しい版に切り替えて再読み込みする。 */
  function applyUpdate() {
    saveNow();
    logger.info('pwa', 'update-apply', { from: version });
    updates.apply();
  }

  // ---- 起動（ACT-01） ----
  async function init() {
    let broken = false;
    const u = store.loadUi();
    if (u.status === 'ok') {
      ui.detailOpen.value = u.value.detailOpen;
      ui.yearTab.value = u.value.yearTab;
    } else broken ||= u.status === 'broken';

    const l = store.loadScenarios();
    if (l.status === 'ok') scenarios.list.value = l.value;
    else broken ||= l.status === 'broken';

    const c = store.loadCurrent();
    if (c.status === 'ok') {
      const id = c.value.scenarioId;
      replaceInput(fromStored(c.value.input, newId), id && scenarios.list.value.some((s) => s.id === id) ? id : null);
    } else {
      broken ||= c.status === 'broken';
      revalidateNow();
    }
    if (broken) toast('S-05');

    store.onScenariosChanged(() => {
      const r = store.loadScenarios();
      if (r.status !== 'ok') return;
      batch(() => {
        scenarios.list.value = r.value;
        if (scenarios.currentId.value && !r.value.some((s) => s.id === scenarios.currentId.value)) scenarios.currentId.value = null;
      });
    });

    updates.watch(() => {
      logger.info('pwa', 'update-available', { from: version });
      ui.updateAvailable.value = true;
    });

    const hash = share.readHash();
    if (hash !== null) {
      const r = await share.decodeUrl(hash);
      if (r.ok) ui.dialog.value = { kind: 'urlImport', input: r.value };
      else {
        logger.error('share', 'url-invalid', { reason: r.error, length: hash.length });
        share.clearHash();
        toast(r.error as LoadErrorCode);
      }
    }
  }

  return {
    state: { input, result, scenarios, ui },
    actions: {
      init,
      setField,
      setMonth,
      setThisMonth,
      setMethod,
      addRate,
      removeRate,
      setRate,
      sortRates,
      addManual,
      removeManual,
      setManual,
      focus,
      blur,
      toggleDetail,
      setYearTab,
      applyTaxLimit,
      selectScenario,
      saveOverwrite,
      openSaveAs,
      openRename,
      submitName,
      duplicate,
      openDelete,
      confirmDelete,
      unsavedSave,
      unsavedDiscard,
      copyUrl,
      confirmUrlImport,
      cancelUrlImport,
      exportJson,
      importJsonFile,
      confirmImport,
      importRoom,
      openReset,
      confirmReset,
      openClearAll,
      confirmClearAll,
      copyDiagnostics,
      closeDialog,
      dismissUpdate,
      applyUpdate,
      saveNow,
      dismissToast,
      /** 入力を止めずにすぐ検証・計算する（フォーカスが外れたときなど）。 */
      flush: revalidateNow,
    },
  };
}

export type App = ReturnType<typeof createApp>;
export type AppState = App['state'];
export type AppActions = App['actions'];
