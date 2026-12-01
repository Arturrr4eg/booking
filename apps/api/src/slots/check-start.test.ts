import { describe, expect, it } from 'vitest';
import { checkStart, type CheckStartInput } from './check-start.js';

// 1 декабря 2026 — вторник.
const base: CheckStartInput = {
  startsAt: new Date('2026-12-01T10:00:00+03:00'),
  timeZone: 'Europe/Moscow',
  workingHours: [
    { weekday: 1, startMinute: 600, endMinute: 840 }, // 10:00–14:00
    { weekday: 1, startMinute: 900, endMinute: 1140 }, // 15:00–19:00
  ],
  durationMin: 60,
  now: new Date('2026-11-30T12:00:00Z'),
};

function check(startsAt: string, overrides: Partial<CheckStartInput> = {}) {
  return checkStart({ ...base, startsAt: new Date(startsAt), ...overrides });
}

describe('checkStart', () => {
  it.each([
    ['первый слот', '2026-12-01T10:00:00+03:00', 'ok'],
    ['по сетке', '2026-12-01T10:15:00+03:00', 'ok'],
    ['последний слот до перерыва', '2026-12-01T13:00:00+03:00', 'ok'],
    ['мимо сетки', '2026-12-01T10:07:00+03:00', 'not_a_slot'],
    ['на миллисекунду мимо', '2026-12-01T10:00:00.001+03:00', 'not_a_slot'],
    ['до открытия', '2026-12-01T09:45:00+03:00', 'not_a_slot'],
    ['залезает на перерыв', '2026-12-01T13:15:00+03:00', 'not_a_slot'],
    ['не успеть до закрытия', '2026-12-01T18:15:00+03:00', 'not_a_slot'],
    ['выходной', '2026-12-06T10:00:00+03:00', 'not_a_slot'],
    ['прошлый вторник', '2026-11-24T10:00:00+03:00', 'not_a_slot'],
    // В Москве это уже 10000 год: падать на такой дате нельзя.
    ['10000 год', '9999-12-31T23:59:59Z', 'too_far'],
  ])('%s', (_name, startsAt, expected) => {
    expect(check(startsAt)).toBe(expected);
  });

  it('слот, который начался прямо сейчас, уже недоступен', () => {
    expect(checkStart({ ...base, now: base.startsAt })).toBe('not_a_slot');
  });

  it('день берёт из календаря бизнеса, а не из UTC', () => {
    // На Камчатке вторник, 10:00; в UTC ещё понедельник.
    expect(check('2026-11-30T22:00:00Z', { timeZone: 'Asia/Kamchatka' })).toBe('ok');
  });

  // Начало 1 декабря в Москве минус 60 дней — 1 октября, 21:00 UTC.
  it.each([
    ['2026-10-01T21:00:00Z', 'ok'],
    ['2026-10-01T20:59:59Z', 'too_far'],
  ])('граница 60 дней: сейчас %s → %s', (now, expected) => {
    expect(checkStart({ ...base, now: new Date(now) })).toBe(expected);
  });
});
