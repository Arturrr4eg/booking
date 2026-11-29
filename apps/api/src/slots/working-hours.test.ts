import { afterEach, describe, expect, it } from 'vitest';
import { getDayIntervals, getWeekday } from './working-hours.js';

// Запоминаем до подмены. vi.unstubAllEnvs() не подходит: он удаляет TZ, а Node после
// удаления может остаться в подменённой таймзоне.
const originalTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

afterEach(() => {
  process.env['TZ'] = originalTimeZone;
});

describe('getWeekday', () => {
  it.each([
    ['2026-11-30', 0], // пн
    ['2026-12-01', 1],
    ['2026-12-02', 2],
    ['2026-12-03', 3],
    ['2026-12-04', 4],
    ['2026-12-05', 5],
    ['2026-12-06', 6], // вс
  ])('%s → %i', (date, weekday) => {
    expect(getWeekday(date)).toBe(weekday);
  });

  it('не зависит от таймзоны сервера', () => {
    process.env['TZ'] = 'America/New_York';
    // Подмена сработала: в Нью-Йорке в этот момент ещё понедельник.
    expect(new Date('2026-12-01').getDay()).toBe(1);

    expect(getWeekday('2026-12-01')).toBe(1);
  });
});

describe('getDayIntervals', () => {
  // Нарочно не по порядку: база без orderBy его не гарантирует.
  const workingHours = [
    { weekday: 1, startMinute: 900, endMinute: 1140 },
    { weekday: 0, startMinute: 540, endMinute: 720 },
    { weekday: 1, startMinute: 600, endMinute: 840 },
  ];

  it('день с перерывом — два интервала по возрастанию', () => {
    expect(getDayIntervals(workingHours, '2026-12-01')).toEqual([
      { startMinute: 600, endMinute: 840 },
      { startMinute: 900, endMinute: 1140 },
    ]);
  });

  it('выходной — пустой массив', () => {
    expect(getDayIntervals(workingHours, '2026-12-06')).toEqual([]);
  });
});
