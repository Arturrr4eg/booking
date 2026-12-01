import { zonedTimeToUtc } from './time-zone.js';

const MAX_DAYS_AHEAD = 60;
const MAX_AHEAD_MS = MAX_DAYS_AHEAD * 24 * 60 * 60_000;

/** День начинается позже, чем через 60 дней. Правило общее для списка слотов и для записи. */
export function isTooFar(date: string, timeZone: string, now: Date): boolean {
  const dayStart = zonedTimeToUtc(date, 0, timeZone);
  return dayStart.getTime() - now.getTime() > MAX_AHEAD_MS;
}
