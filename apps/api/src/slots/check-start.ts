import { isTooFar } from './booking-window.js';
import { getFreeSlots, type FreeSlotsInput } from './free-slots.js';
import { utcToZonedDate } from './time-zone.js';

export interface CheckStartInput extends Omit<FreeSlotsInput, 'date' | 'bookings'> {
  startsAt: Date;
}

export type StartCheck = 'ok' | 'too_far' | 'not_a_slot';

/** Можно ли вообще начать услугу в этот момент. Занято ли время, решает база. */
export function checkStart({ startsAt, ...input }: CheckStartInput): StartCheck {
  const date = utcToZonedDate(startsAt, input.timeZone);
  if (isTooFar(date, input.timeZone, input.now)) return 'too_far';

  // bookings: [] — нужна сетка без учёта занятости: занятое время — это 409, а не 400.
  const slots = getFreeSlots({ ...input, date, bookings: [] });
  // Сравниваем числа: у двух Date с одним временем === даёт false.
  const isSlot = slots.some((slot) => slot.getTime() === startsAt.getTime());
  return isSlot ? 'ok' : 'not_a_slot';
}
