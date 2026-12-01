import { Writable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import { buildApp, type AppOptions } from '../app.js';
import { bookingRoutes } from './bookings.js';

const serviceId = '3f2b8c1e-5d4a-4e6f-8a7b-9c0d1e2f3a4b';
const now = new Date('2026-11-30T12:00:00Z');

const businessRow = {
  id: 'business-1',
  timezone: 'Europe/Moscow',
  services: [{ id: serviceId, durationMin: 90 }],
  workingHours: [{ weekday: 1, startMinute: 600, endMinute: 720 }], // вт 10:00–12:00
};

const validBody = {
  serviceId,
  startsAt: '2026-12-01T07:00:00.000Z', // вт 10:00 в Москве
  clientName: 'Анна',
  clientPhone: '8 (900) 123-45-67',
};

const savedRow = {
  id: 'booking-1',
  serviceId,
  startsAt: new Date('2026-12-01T07:00:00Z'),
  endsAt: new Date('2026-12-01T08:30:00Z'),
  status: 'PENDING',
};

const publicSelect = { id: true, serviceId: true, startsAt: true, endsAt: true, status: true };

/** Ошибка в том виде, в каком её отдаёт Prisma 7 с @prisma/adapter-pg. */
function prismaError(code: string, originalCode: string, message = 'ошибка базы') {
  const meta = { driverAdapterError: { cause: { originalCode, message } } };
  return Object.assign(new Error(message), { code, meta });
}

const taken = prismaError('P2039', '23P01');

function createFakeDb() {
  return {
    business: { findUnique: vi.fn().mockResolvedValue(businessRow) },
    booking: { create: vi.fn().mockResolvedValue(savedRow) },
    $queryRaw: vi.fn().mockResolvedValue([]),
    $transaction: vi.fn((queries: unknown[]) => Promise.all(queries)),
  };
}

type FakeDb = ReturnType<typeof createFakeDb>;

async function post(
  db: FakeDb,
  { slug = 'demo', body = {}, at = now }: { slug?: string; body?: object; at?: Date } = {},
) {
  const app = await buildApp({
    // Остальные таблицы этому маршруту не нужны.
    db: db as unknown as AppOptions['db'],
    webOrigin: 'http://localhost:3000',
    jwtSecret: 'test-secret-at-least-32-characters-long',
    now: () => at,
  });
  return app.inject({
    method: 'POST',
    url: `/businesses/${slug}/bookings`,
    payload: { ...validBody, ...body },
  });
}

describe('POST /businesses/:slug/bookings', () => {
  it('создаёт запись: 201 и только публичные поля', async () => {
    const response = await post(createFakeDb());

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      ...savedRow,
      startsAt: '2026-12-01T07:00:00.000Z',
      endsAt: '2026-12-01T08:30:00.000Z',
    });
  });

  it('сам считает конец и не берёт из тела лишнего', async () => {
    const db = createFakeDb();
    await post(db, {
      body: {
        clientEmail: 'A@b.ru',
        comment: 'привет',
        endsAt: '2026-12-01T07:01:00.000Z',
        status: 'CONFIRMED',
        businessId: 'чужой',
      },
    });

    expect(db.booking.create).toHaveBeenCalledExactlyOnceWith({
      data: {
        businessId: 'business-1',
        serviceId,
        startsAt: savedRow.startsAt,
        endsAt: savedRow.endsAt,
        clientName: 'Анна',
        clientPhone: '+79001234567',
        clientEmail: 'a@b.ru',
        comment: 'привет',
      },
      select: publicSelect,
    });
  });

  // Фильтрует база, фейк — нет, поэтому проверяем сам запрос.
  it('ищет активную услугу именно этого бизнеса', async () => {
    const db = createFakeDb();
    await post(db);

    expect(db.business.findUnique).toHaveBeenCalledExactlyOnceWith({
      where: { slug: 'demo' },
      include: {
        services: { where: { id: serviceId, isActive: true } },
        workingHours: true,
      },
    });
  });

  it.each([
    ['кривой slug', { slug: 'Demo!' }],
    ['кривое тело', { body: { clientPhone: '123' } }],
  ])('%s — 400, в базу не ходит', async (_name, options) => {
    const db = createFakeDb();
    const response = await post(db, options);

    expect(response.statusCode).toBe(400);
    expect(db.business.findUnique).not.toHaveBeenCalled();
    expect(db.booking.create).not.toHaveBeenCalled();
  });

  it.each([
    ['нет бизнеса', null, 'Business not found'],
    ['нет, выключена или чужая услуга', { ...businessRow, services: [] }, 'Service not found'],
  ])('%s — 404', async (_name, row, error) => {
    const db = createFakeDb();
    db.business.findUnique.mockResolvedValue(row);
    const response = await post(db);

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error });
    expect(db.booking.create).not.toHaveBeenCalled();
  });

  it.each([
    ['мимо сетки', { body: { startsAt: '2026-12-01T07:07:00Z' } }, 'Not a slot'],
    ['не успеть до закрытия', { body: { startsAt: '2026-12-01T07:45:00Z' } }, 'Not a slot'],
    ['выходной', { body: { startsAt: '2026-12-02T07:00:00Z' } }, 'Not a slot'],
    ['уже прошло', { at: new Date('2026-12-01T07:00:00Z') }, 'Not a slot'],
    ['дальше 60 дней', { body: { startsAt: '2027-03-02T07:00:00Z' } }, 'Date is too far'],
  ])('%s — 400, запись не создаёт', async (_name, options, error) => {
    const db = createFakeDb();
    const response = await post(db, options);

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error });
    expect(db.booking.create).not.toHaveBeenCalled();
  });

  // Что очередь действительно работает, проверит тест гонки на настоящей базе.
  it('в одной транзакции: сначала блокирует строку бизнеса, потом вставляет', async () => {
    const db = createFakeDb();
    await post(db);

    const lock = db.$queryRaw.mock.results[0]?.value as unknown;
    const insert = db.booking.create.mock.results[0]?.value as unknown;
    const queries = db.$transaction.mock.calls[0]?.[0];
    expect(queries).toHaveLength(2);
    expect(queries?.[0]).toBe(lock);
    expect(queries?.[1]).toBe(insert);

    const [sql, ...values] = db.$queryRaw.mock.calls[0] as [string[], ...string[]];
    expect(sql.join('?')).toBe('SELECT 1 FROM "Business" WHERE "id" = ? FOR NO KEY UPDATE');
    expect(values).toEqual(['business-1']);
  });

  it('время занято — 409', async () => {
    const db = createFakeDb();
    db.booking.create.mockRejectedValue(taken);
    const response = await post(db);

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'Time is already taken' });
  });

  it.each([
    ['CHECK — тот же P2039, но не «занято»', prismaError('P2039', '23514')],
    ['deadlock', prismaError('P2034', '40P01')],
    ['услугу удалили', prismaError('P2003', '23503')],
    ['ошибка без кодов', new Error('нет связи')],
    ['брошена не ошибка', null],
  ])('%s — 500', async (_name, error) => {
    const db = createFakeDb();
    db.booking.create.mockRejectedValue(error);
    const response = await post(db);

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: 'Internal Server Error' });
  });

  it('контакты клиента не попадают в лог, а коды ошибки попадают', async () => {
    let log = '';
    const stream = new Writable({
      write(chunk, _encoding, done) {
        log += String(chunk);
        done();
      },
    });
    const db = createFakeDb();
    const secret = 'Failing row contains (Анна, +79001234567)';
    db.booking.create.mockRejectedValue(prismaError('P2039', '23514', secret));

    const app = Fastify({ logger: { stream } });
    bookingRoutes(app, { db: db as unknown as AppOptions['db'], now: () => now });
    await app.inject({ method: 'POST', url: '/businesses/demo/bookings', payload: validBody });

    expect(log).toContain('P2039, SQL 23514');
    expect(log).not.toContain('Анна');
    expect(log).not.toContain('79001234567');
  });
});
