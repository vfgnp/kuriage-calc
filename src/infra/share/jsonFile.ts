// JSON ファイルの書き出しと読み込み（基本設計書 6.3、外部設計書 7.3）。
import type { ImportedScenario, LoadErrorCode, Result } from '../../app/ports';
import { buildExportFile, parseExportFile } from '../storage/schema';

export const MAX_FILE_BYTES = 1024 * 1024;

const pad = (n: number) => String(n).padStart(2, '0');

/** 端末の時差を付けた ISO 8601（例：2026-12-19T10:00:00+09:00）。 */
export function isoLocal(d: Date): string {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`
  );
}

export function exportFileName(d: Date): string {
  return `kuriage-calc-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`;
}

export function exportText(scenarios: ReadonlyArray<ImportedScenario>, now: Date): string {
  return JSON.stringify(buildExportFile(scenarios, isoLocal(now)), null, 2);
}

/** iPhone・iPad か（共有シートで「ファイルに保存」させる）。 */
export function isIos(nav: Navigator): boolean {
  return /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.userAgent.includes('Macintosh') && nav.maxTouchPoints > 1);
}

export async function saveJsonFile(scenarios: ReadonlyArray<ImportedScenario>, now: Date): Promise<void> {
  const name = exportFileName(now);
  const blob = new Blob([exportText(scenarios, now)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (isIos(navigator) && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return;
      // 共有できなければダウンロードに切り替える
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function readJsonFile(file: Blob): Promise<Result<ReadonlyArray<ImportedScenario>, LoadErrorCode>> {
  if (file.size > MAX_FILE_BYTES) return { ok: false, error: 'tooLarge' };
  let json: unknown;
  try {
    json = JSON.parse(await file.text());
  } catch {
    return { ok: false, error: 'invalid' };
  }
  const r = parseExportFile(json);
  return r.ok ? { ok: true, value: r.value } : { ok: false, error: r.error };
}
