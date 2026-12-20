// ログ（基本設計書 8章）。端末の中だけに残し、外部へは送らない。
// 金額・金利・シナリオ名・URL の中身は入れない（呼ぶ側で件数や長さだけを渡す）。
import type { LogArea, Logger } from '../app/ports';

type Level = 'debug' | 'info' | 'warn' | 'error';
const ORDER: Record<Level, number> = { debug: 0, info: 1, warn: 2, error: 3 };

export interface LogEntry {
  readonly time: string;
  readonly level: Level;
  readonly area: LogArea;
  readonly event: string;
  readonly detail?: Record<string, unknown>;
}

export const LOG_LIMIT = 200;

export class MemoryLogger implements Logger {
  private readonly entries: LogEntry[] = [];

  constructor(
    private readonly appVersion: string,
    private readonly consoleLevel: Level = 'warn',
    private readonly out: Pick<Console, 'debug' | 'info' | 'warn' | 'error'> | null = console,
  ) {}

  private log(level: Level, area: LogArea, event: string, detail?: Record<string, unknown>) {
    const entry: LogEntry = detail
      ? { time: new Date().toISOString(), level, area, event, detail }
      : { time: new Date().toISOString(), level, area, event };
    this.entries.push(entry);
    if (this.entries.length > LOG_LIMIT) this.entries.shift();
    if (this.out && ORDER[level] >= ORDER[this.consoleLevel]) this.out[level](`[${area}] ${event}`, detail ?? '');
  }

  debug(area: LogArea, event: string, detail?: Record<string, unknown>) {
    this.log('debug', area, event, detail);
  }
  info(area: LogArea, event: string, detail?: Record<string, unknown>) {
    this.log('info', area, event, detail);
  }
  warn(area: LogArea, event: string, detail?: Record<string, unknown>) {
    this.log('warn', area, event, detail);
  }
  error(area: LogArea, event: string, detail?: Record<string, unknown>) {
    this.log('error', area, event, detail);
  }

  recent(): ReadonlyArray<LogEntry> {
    return this.entries;
  }

  diagnostics(): string {
    const nav = typeof navigator === 'undefined' ? null : navigator;
    const lines = [
      `kuriage-calc v${this.appVersion}`,
      `browser: ${nav?.userAgent ?? 'unknown'}`,
      `screen: ${typeof window === 'undefined' ? '?' : `${window.innerWidth}x${window.innerHeight}`}`,
      '--- warn / error ---',
      ...this.entries
        .filter((e) => ORDER[e.level] >= ORDER.warn)
        .slice(-50)
        .map((e) => `${e.time} ${e.level} ${e.area} ${e.event}${e.detail ? ` ${JSON.stringify(e.detail)}` : ''}`),
    ];
    return lines.join('\n');
  }
}
