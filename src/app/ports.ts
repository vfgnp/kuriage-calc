// アプリケーション層がインフラ層に求めるインターフェース（基本設計書 2章）。
// 実装は main.tsx で組み立てて渡し、テストでは偽物を渡す。
import type { NamedRates, RobustnessResult } from '../calc';
import type { StoredInput } from '../domain/raw';
import type { CalcInput, CalcOutput, Schedule } from '../domain/types';

export type CalcErrorCode = 'timeout' | 'internal' | 'unavailable';

export type CalcReply<T> =
  | { readonly status: 'ok'; readonly output: T; readonly elapsedMs: number }
  /** もっと新しい依頼が来たので、この依頼の結果は使わない。 */
  | { readonly status: 'superseded' }
  | { readonly status: 'error'; readonly code: CalcErrorCode };

export interface RobustnessRequest {
  readonly input: CalcInput;
  readonly plan: Schedule;
  /** 元にした main の依頼の番号。 */
  readonly basedOn: number;
  readonly scenarios: ReadonlyArray<NamedRates>;
}

export interface CalcGateway {
  calcMain(input: CalcInput, id: number): Promise<CalcReply<CalcOutput>>;
  calcRobustness(req: RobustnessRequest): Promise<CalcReply<RobustnessResult>>;
}

export interface SavedScenario {
  readonly id: string;
  readonly name: string;
  /** ISO 8601。 */
  readonly savedAt: string;
  readonly input: StoredInput;
}

export interface CurrentState {
  readonly input: StoredInput;
  /** 元にしたシナリオの ID。なければ null。 */
  readonly scenarioId: string | null;
}

export type YearTab = 'base' | 'single' | 'budget' | 'manual';

export interface UiState {
  readonly detailOpen: boolean;
  readonly yearTab: YearTab;
}

/** 読み込みの結果。'broken' は壊れていたので既定値で始める（元の値は退避済み）。 */
export type LoadResult<T> = { readonly status: 'ok'; readonly value: T } | { readonly status: 'empty' } | { readonly status: 'broken' };

export interface ScenarioStore {
  loadCurrent(): LoadResult<CurrentState>;
  saveCurrent(state: CurrentState): boolean;
  loadScenarios(): LoadResult<ReadonlyArray<SavedScenario>>;
  saveScenarios(list: ReadonlyArray<SavedScenario>): boolean;
  loadUi(): LoadResult<UiState>;
  saveUi(ui: UiState): boolean;
  /** このアプリが端末に保存した値をすべて消す。 */
  clearAll(): void;
  /** 別のタブでシナリオ一覧が変わったときに呼ぶ。 */
  onScenariosChanged(cb: () => void): void;
}

export type LoadErrorCode = 'tooLarge' | 'invalid' | 'newerVersion' | 'brokenUrl' | 'noScenarios';

export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export interface ImportedScenario {
  readonly name: string;
  readonly savedAt: string;
  readonly input: StoredInput;
}

export interface ShareGateway {
  /** 起動時の URL の #s= の中身。なければ null。 */
  readHash(): string | null;
  /** URL から #s= を消す（履歴は増やさない）。 */
  clearHash(): void;
  encodeUrl(input: StoredInput): Promise<string>;
  decodeUrl(payload: string): Promise<Result<StoredInput, LoadErrorCode>>;
  /** 共有シートが使えれば開き、なければクリップボードへコピーする。 */
  shareUrl(url: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'>;
  copyText(text: string): Promise<boolean>;
  exportJson(scenarios: ReadonlyArray<ImportedScenario>, now: Date): Promise<void>;
  parseJsonFile(file: File): Promise<Result<ReadonlyArray<ImportedScenario>, LoadErrorCode>>;
}

export interface Clock {
  now(): Date;
}

export type LogArea = 'calc' | 'worker' | 'storage' | 'share' | 'pwa' | 'ui';

export interface Logger {
  debug(area: LogArea, event: string, detail?: Record<string, unknown>): void;
  info(area: LogArea, event: string, detail?: Record<string, unknown>): void;
  warn(area: LogArea, event: string, detail?: Record<string, unknown>): void;
  error(area: LogArea, event: string, detail?: Record<string, unknown>): void;
  /** 診断情報（アプリの版、ブラウザ、画面の幅、直近の warn と error）。金額は含めない。 */
  diagnostics(): string;
}

/** 新しい版の検出と切り替え（基本設計書 6.4、BNR-01）。 */
export interface UpdateGateway {
  /** 新しい版が待機中になったら（すでに待機中ならすぐに）onAvailable を呼ぶ。 */
  watch(onAvailable: () => void): void;
  /** 待機中の新しい版に切り替えて再読み込みする。 */
  apply(): void;
}

export interface Ports {
  readonly calc: CalcGateway;
  readonly updates: UpdateGateway;
  readonly store: ScenarioStore;
  readonly share: ShareGateway;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly newId: () => string;
}
