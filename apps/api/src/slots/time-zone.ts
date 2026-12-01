const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;

/**
 * Сервис работает только в России: летнего времени нет, смещение от UTC постоянное.
 * На каждое смещение — одна таймзона. Map, а не объект: у объекта по ключу 'toString'
 * нашлось бы унаследованное свойство.
 */
export const RUSSIAN_OFFSET_HOURS: ReadonlyMap<string, number> = new Map([
  ['Europe/Kaliningrad', 2],
  ['Europe/Moscow', 3],
  ['Europe/Samara', 4],
  ['Asia/Yekaterinburg', 5],
  ['Asia/Omsk', 6],
  ['Asia/Novosibirsk', 7],
  ['Asia/Irkutsk', 8],
  ['Asia/Yakutsk', 9],
  ['Asia/Vladivostok', 10],
  ['Asia/Magadan', 11],
  ['Asia/Kamchatka', 12],
]);

/** Момент, когда на часах в timeZone прошло minutes минут от полуночи даты YYYY-MM-DD. */
export function zonedTimeToUtc(date: string, minutes: number, timeZone: string): Date {
  const utcMidnight = new Date(date).getTime();
  return new Date(utcMidnight + minutes * MS_PER_MINUTE - getOffsetMs(timeZone));
}

/** Какая дата (YYYY-MM-DD) на календаре в timeZone в этот момент. */
export function utcToZonedDate(moment: Date, timeZone: string): string {
  return new Date(moment.getTime() + getOffsetMs(timeZone)).toISOString().slice(0, 10);
}

function getOffsetMs(timeZone: string): number {
  const offsetHours = RUSSIAN_OFFSET_HOURS.get(timeZone);
  // Не подставляем Москву: клиент молча записался бы не на то время.
  if (offsetHours === undefined) throw new Error(`Неизвестная таймзона: ${timeZone}`);
  return offsetHours * MS_PER_HOUR;
}
