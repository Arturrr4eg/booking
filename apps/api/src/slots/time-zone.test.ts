import { describe, expect, it } from 'vitest';
import { RUSSIAN_OFFSET_HOURS, utcToZonedDate, zonedTimeToUtc } from './time-zone.js';

describe('zonedTimeToUtc', () => {
  it.each([
    ['Москва', 'Europe/Moscow', 600, '2026-12-01T07:00:00.000Z'],
    ['Владивосток', 'Asia/Vladivostok', 600, '2026-12-01T00:00:00.000Z'],
    ['Камчатка — в UTC ещё вчера', 'Asia/Kamchatka', 600, '2026-11-30T22:00:00.000Z'],
    ['не целый час', 'Europe/Moscow', 615, '2026-12-01T07:15:00.000Z'],
    ['1440 — конец дня', 'Europe/Moscow', 1440, '2026-12-01T21:00:00.000Z'],
  ])('%s', (_name, timeZone, minutes, expected) => {
    expect(zonedTimeToUtc('2026-12-01', minutes, timeZone).toISOString()).toBe(expected);
  });

  it.each(['Europe/Berlin', 'toString', ''])('таймзоны %j нет в таблице — ошибка', (timeZone) => {
    expect(() => zonedTimeToUtc('2026-12-01', 600, timeZone)).toThrow('Неизвестная таймзона');
  });
});

describe('utcToZonedDate', () => {
  it.each([
    [
      'Москва, за миллисекунду до полуночи',
      'Europe/Moscow',
      '2026-12-01T20:59:59.999Z',
      '2026-12-01',
    ],
    ['Москва, ровно полночь', 'Europe/Moscow', '2026-12-01T21:00:00.000Z', '2026-12-02'],
    ['Камчатка — в UTC ещё вчера', 'Asia/Kamchatka', '2026-11-30T22:00:00.000Z', '2026-12-01'],
  ])('%s', (_name, timeZone, moment, expected) => {
    expect(utcToZonedDate(new Date(moment), timeZone)).toBe(expected);
  });

  it('неизвестная таймзона — ошибка', () => {
    expect(() => utcToZonedDate(new Date(0), 'Europe/Berlin')).toThrow('Неизвестная таймзона');
  });
});

describe('RUSSIAN_OFFSET_HOURS', () => {
  // Сверяем с базой таймзон Node: ловит опечатку и смену времени в регионе.
  it.each([...RUSSIAN_OFFSET_HOURS])('%s: +%i, как в Intl', (timeZone, hours) => {
    const name = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'shortOffset' })
      .formatToParts(new Date())
      .find((part) => part.type === 'timeZoneName')?.value;

    expect(name).toBe(`GMT+${hours}`);
  });

  it('покрывает все смещения России: от +2 до +12', () => {
    expect([...RUSSIAN_OFFSET_HOURS.values()]).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
});
