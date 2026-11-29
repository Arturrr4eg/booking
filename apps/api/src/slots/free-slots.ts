import type { Booking, WorkingHours } from '../generated/prisma/client.js';
import { zonedTimeToUtc } from './time-zone.js';
import { getDayIntervals } from './working-hours.js';

const SLOT_STEP_MS = 15 * 60_000;

/** Отрезок времени в миллисекундах UTC. Конец не входит: записи встык не пересекаются. */
interface TimeRange {
  start: number;
  end: number;
}

export interface FreeSlotsInput {
  /** YYYY-MM-DD в календаре бизнеса. */
  date: string;
  timeZone: string;
  workingHours: Pick<WorkingHours, 'weekday' | 'startMinute' | 'endMinute'>[];
  durationMin: number;
  /** Записи на все услуги бизнеса: мастер один, соседняя услуга тоже занимает время. */
  bookings: Pick<Booking, 'startsAt' | 'endsAt' | 'status'>[];
  now: Date;
}

export function overlaps(a: TimeRange, b: TimeRange): boolean {
  return a.start < b.end && a.end > b.start;
}

/** Моменты, в которые можно начать услугу, по возрастанию. */
export function getFreeSlots(input: FreeSlotsInput): Date[] {
  const { date, timeZone, workingHours, bookings } = input;
  const durationMs = input.durationMin * 60_000;
  const now = input.now.getTime();

  const busy = bookings
    .filter((booking) => booking.status !== 'CANCELLED')
    .map((booking) => ({ start: booking.startsAt.getTime(), end: booking.endsAt.getTime() }));

  // Интервалы перебираем по отдельности, поэтому услуга не залезет на перерыв.
  return getDayIntervals(workingHours, date)
    .flatMap(({ startMinute, endMinute }) => {
      const start = zonedTimeToUtc(date, startMinute, timeZone).getTime();
      const end = zonedTimeToUtc(date, endMinute, timeZone).getTime();
      return getCandidates({ start, end }, durationMs);
    })
    .filter((slot) => slot.start > now)
    .filter((slot) => !busy.some((booking) => overlaps(slot, booking)))
    .map((slot) => new Date(slot.start));
}

/** Все места в интервале, куда услуга помещается целиком. */
function getCandidates(interval: TimeRange, durationMs: number): TimeRange[] {
  const candidates: TimeRange[] = [];
  for (let start = interval.start; start + durationMs <= interval.end; start += SLOT_STEP_MS) {
    candidates.push({ start, end: start + durationMs });
  }
  return candidates;
}
