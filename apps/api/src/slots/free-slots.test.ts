import { describe, expect, it } from 'vitest';
import { getFreeSlots, overlaps, type FreeSlotsInput } from './free-slots.js';

// Вторник, Москва. Вечер нарочно раньше утра, понедельник не должен попасть в ответ.
const base: FreeSlotsInput = {
  date: '2026-12-01',
  timeZone: 'Europe/Moscow',
  workingHours: [
    { weekday: 1, startMinute: 900, endMinute: 1140 }, // 15:00–19:00
    { weekday: 1, startMinute: 600, endMinute: 840 }, // 10:00–14:00
    { weekday: 0, startMinute: 480, endMinute: 540 },
  ],
  durationMin: 60,
  bookings: [],
  now: new Date('2026-11-30T00:00:00Z'),
};

type Status = FreeSlotsInput['bookings'][number]['status'];

/** Время на часах в Москве 1 декабря. */
function msk(time: string): Date {
  return new Date(`2026-12-01T${time}:00+03:00`);
}

function booking(from: string, to: string, status: Status = 'CONFIRMED') {
  return { startsAt: msk(from), endsAt: msk(to), status };
}

/** Слоты как время на московских часах. */
function slots(overrides: Partial<FreeSlotsInput> = {}): string[] {
  return getFreeSlots({ ...base, ...overrides }).map((slot) =>
    new Date(slot.getTime() + 3 * 3_600_000).toISOString().slice(11, 16),
  );
}

const morning =
  '10:00 10:15 10:30 10:45 11:00 11:15 11:30 11:45 12:00 12:15 12:30 12:45 13:00'.split(' ');
const evening =
  '15:00 15:15 15:30 15:45 16:00 16:15 16:30 16:45 17:00 17:15 17:30 17:45 18:00'.split(' ');

describe('overlaps', () => {
  it.each([
    ['до', 0, 5, false],
    ['встык до', 5, 10, false],
    ['заходит на начало', 5, 11, true],
    ['внутри', 12, 15, true],
    ['совпадает', 10, 20, true],
    ['накрывает целиком', 5, 25, true],
    ['заходит на конец', 19, 25, true],
    ['встык после', 20, 25, false],
    ['после', 25, 30, false],
  ])('%s: %i–%i и 10–20 → %s', (_name, start, end, expected) => {
    expect(overlaps({ start, end }, { start: 10, end: 20 })).toBe(expected);
  });
});

describe('getFreeSlots', () => {
  it('без записей — весь день, кроме перерыва', () => {
    expect(slots()).toEqual([...morning, ...evening]);
  });

  it('возвращает моменты в UTC', () => {
    expect(getFreeSlots(base)[0]).toEqual(new Date('2026-12-01T07:00:00Z'));
  });

  it('считает в таймзоне бизнеса', () => {
    const free = getFreeSlots({ ...base, timeZone: 'Asia/Vladivostok' });

    expect(free).toHaveLength(26);
    expect(free[0]).toEqual(new Date('2026-12-01T00:00:00Z')); // 10:00
    // Последний слот зависит от конца интервала: он тоже в таймзоне бизнеса.
    expect(free.at(-1)).toEqual(new Date('2026-12-01T08:00:00Z')); // 18:00
  });

  it('выходной — пусто', () => {
    expect(slots({ date: '2026-12-06' })).toEqual([]);
  });

  it('услуга ровно во весь интервал — один слот на интервал', () => {
    expect(slots({ durationMin: 240 })).toEqual(['10:00', '15:00']);
  });

  it('услуга длиннее интервала — пусто', () => {
    expect(slots({ durationMin: 241 })).toEqual([]);
  });

  it('сетка идёт от начала интервала', () => {
    const workingHours = [{ weekday: 1, startMinute: 610, endMinute: 690 }];
    expect(slots({ workingHours })).toEqual(['10:10', '10:25']);
  });

  it('запись посередине: встык до и после можно', () => {
    const free = ['10:00', '12:00', '12:15', '12:30', '12:45', '13:00', ...evening];
    expect(slots({ bookings: [booking('11:00', '12:00')] })).toEqual(free);
  });

  it('короткая запись внутри слота мешает', () => {
    const free = slots({ bookings: [booking('11:20', '11:40')] });
    expect(free.slice(0, 4)).toEqual(['10:00', '10:15', '11:45', '12:00']);
  });

  it('учитывает все записи, а не только первую', () => {
    const bookings = [booking('10:00', '14:00'), booking('15:00', '18:00')];
    expect(slots({ bookings })).toEqual(['18:00']);
  });

  it.each<[Status, boolean]>([
    ['PENDING', false],
    ['CONFIRMED', false],
    ['COMPLETED', false],
    ['CANCELLED', true],
  ])('запись %s: время свободно — %s', (status, free) => {
    const bookings = [booking('11:00', '12:00', status)];
    expect(slots({ bookings }).includes('11:00')).toBe(free);
  });

  it.each([
    ['10:07', '10:15'],
    ['10:15', '10:30'],
    ['14:30', '15:00'],
  ])('сейчас %s — первый слот %s', (now, first) => {
    expect(slots({ now: msk(now) })[0]).toBe(first);
  });

  it('рабочий день закончился — пусто', () => {
    expect(slots({ now: msk('18:30') })).toEqual([]);
  });
});
