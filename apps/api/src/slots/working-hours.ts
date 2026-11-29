import type { WorkingHours } from '../generated/prisma/client.js';

type WorkingHoursRow = Pick<WorkingHours, 'weekday' | 'startMinute' | 'endMinute'>;
export type MinuteInterval = Pick<WorkingHours, 'startMinute' | 'endMinute'>;

/** День недели для даты YYYY-MM-DD: 0 — понедельник, 6 — воскресенье. */
export function getWeekday(date: string): number {
  // Дата без времени разбирается как полночь UTC, поэтому и день спрашиваем в UTC:
  // getDay() ответил бы в таймзоне сервера.
  const jsDay = new Date(date).getUTCDay();
  // В JS 0 — воскресенье. Сдвигаем на день назад по кругу.
  return (jsDay + 6) % 7;
}

/** Рабочие интервалы на дату, по возрастанию. Выходной — пустой массив. */
export function getDayIntervals(workingHours: WorkingHoursRow[], date: string): MinuteInterval[] {
  const weekday = getWeekday(date);
  return workingHours
    .filter((row) => row.weekday === weekday)
    .map(({ startMinute, endMinute }) => ({ startMinute, endMinute }))
    .sort((a, b) => a.startMinute - b.startMinute);
}
