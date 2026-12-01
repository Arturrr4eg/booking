import type { Prisma, PrismaClient } from '../generated/prisma/client.js';

export interface CreateBookingDb {
  booking: Pick<PrismaClient['booking'], 'create'>;
  $queryRaw: (query: TemplateStringsArray, ...values: string[]) => Prisma.PrismaPromise<unknown>;
  $transaction: <T extends Prisma.PrismaPromise<unknown>[]>(
    queries: [...T],
  ) => Promise<{ [K in keyof T]: Awaited<T[K]> }>;
}

// Наружу — только то, что нужно показать клиенту. Контакты из базы даже не возвращаем.
const publicSelect = { id: true, serviceId: true, startsAt: true, endsAt: true, status: true };

export type PublicBooking = Prisma.BookingGetPayload<{ select: typeof publicSelect }>;

export type CreateBookingResult =
  { ok: true; booking: PublicBooking } | { ok: false; kind: 'taken' };

/** Вставляет запись. Свободно ли время, решает ограничение Booking_no_overlap в базе. */
export async function createBooking(
  db: CreateBookingDb,
  data: Prisma.BookingUncheckedCreateInput,
): Promise<CreateBookingResult> {
  try {
    const [, booking] = await db.$transaction([
      // Очередь: записи одного бизнеса вставляются по одной. Без неё встречные вставки
      // ждут друг друга (deadlock), и под нагрузкой ответ занимает секунды.
      // NO KEY — чтобы не мешать проверке внешнего ключа из других таблиц.
      db.$queryRaw`SELECT 1 FROM "Business" WHERE "id" = ${data.businessId} FOR NO KEY UPDATE`,
      db.booking.create({ data, select: publicSelect }),
    ]);
    return { ok: true, booking };
  } catch (error) {
    const { prismaCode, sqlCode } = getErrorCodes(error);

    // 23P01 — сработал EXCLUDE: время успели занять.
    if (sqlCode === '23P01') return { ok: false, kind: 'taken' };

    // Исходную ошибку не пробрасываем и не кладём в cause: в её тексте бывают имя
    // и телефон клиента, а обработчик 500 пишет ошибку в лог целиком.
    // eslint-disable-next-line preserve-caught-error
    throw new Error(`Не удалось создать запись: ${prismaCode ?? '-'}, SQL ${sqlCode ?? '-'}`);
  }
}

interface ErrorCodes {
  /** Код Prisma, например P2039. */
  prismaCode: string | undefined;
  /** Код PostgreSQL, например 23P01. */
  sqlCode: string | undefined;
}

// P2039 — общий код Prisma и для EXCLUDE, и для CHECK. Различить их можно только по коду
// PostgreSQL, а он лежит глубоко: error.meta.driverAdapterError.cause.originalCode.
function getErrorCodes(error: unknown): ErrorCodes {
  const adapterError = getField(getField(error, 'meta'), 'driverAdapterError');
  return {
    prismaCode: toCode(getField(error, 'code')),
    sqlCode: toCode(getField(getField(adapterError, 'cause'), 'originalCode')),
  };
}

function getField(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

function toCode(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}
