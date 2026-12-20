import type { Clock } from '../app/ports';

/** 端末の日付（暦の年の表示と「今月にする」）。 */
export const systemClock: Clock = { now: () => new Date() };
