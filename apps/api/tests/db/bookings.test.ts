import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createDb, type Db } from '../../src/db.js';
import type { BookingStatus } from '../../src/generated/prisma/client.js';
import { getTestDatabaseUrl } from './test-database.js';

interface TestBusiness {
  id: string;
  ownerId: string;
  slug: string;
  serviceId: string;
  inactiveServiceId: string;
}

let db: Db;
let app: FastifyInstance;
let own: TestBusiness;
let other: TestBusiness;

beforeAll(async () => {
  db = createDb(getTestDatabaseUrl());
  app = await buildApp({
    db,
    webOrigin: 'http://localhost:3000',
    jwtSecret: 'test-secret-at-least-32-characters-long',
    now: () => new Date('2026-11-30T12:00:00Z'),
  });
});

afterAll(async () => {
  await app.close();
  await db.$disconnect();
});

// Каждому тесту — свежие бизнесы со случайным slug: тесты не зависят друг от друга.
beforeEach(async () => {
  own = await createBusiness();
  other = await createBusiness();
});

// Удаляем только своё. Сначала записи: услугу с записями база удалить не даст (Restrict).
afterEach(async () => {
  await db.booking.deleteMany({ where: { businessId: { in: [own.id, other.id] } } });
  await db.user.deleteMany({ where: { id: { in: [own.ownerId, other.ownerId] } } });
});

async function createBusiness(): Promise<TestBusiness> {
  const slug = `test-${randomUUID()}`;
  const owner = await db.user.create({
    data: { email: `${slug}@test.local`, passwordHash: '-', name: 'Тест' },
  });
  const business = await db.business.create({
    data: {
      ownerId: owner.id,
      slug,
      name: 'Тест',
      timezone: 'Europe/Moscow',
      workingHours: { create: { weekday: 1, startMinute: 600, endMinute: 840 } }, // вт 10:00–14:00
    },
  });
  const service = { businessId: business.id, durationMin: 60, priceCents: 100 };
  const active = await db.service.create({ data: { ...service, name: 'Стрижка' } });
  const inactive = await db.service.create({
    data: { ...service, name: 'Укладка', isActive: false },
  });
  return {
    id: business.id,
    ownerId: owner.id,
    slug,
    serviceId: active.id,
    inactiveServiceId: inactive.id,
  };
}

/** Время на часах в Москве во вторник, 1 декабря. */
function msk(time: string): Date {
  return new Date(`2026-12-01T${time}:00+03:00`);
}

/** Запись через API, как её делает клиент. Возвращает HTTP-статус. */
async function book(time: string, business = own, serviceId = business.serviceId) {
  const response = await app.inject({
    method: 'POST',
    url: `/businesses/${business.slug}/bookings`,
    payload: {
      serviceId,
      startsAt: msk(time).toISOString(),
      clientName: 'Анна',
      clientPhone: '+79001234567',
    },
  });
  return response.statusCode;
}

/** Запись мимо API: так проверяем ограничения самой базы. */
function insert(from: string, to: string, status: BookingStatus = 'PENDING') {
  return db.booking.create({
    data: {
      businessId: own.id,
      serviceId: own.serviceId,
      startsAt: msk(from),
      endsAt: msk(to),
      status,
      clientName: 'Анна',
      clientPhone: '+79001234567',
    },
  });
}

describe('запись через API', () => {
  it('сохраняет запись, и слот пропадает из списка', async () => {
    expect(await book('10:00')).toBe(201);

    const saved = await db.booking.findMany({ where: { businessId: own.id } });
    expect(saved).toMatchObject([
      {
        serviceId: own.serviceId,
        startsAt: msk('10:00'),
        endsAt: msk('11:00'),
        status: 'PENDING',
        clientName: 'Анна',
        clientPhone: '+79001234567',
        clientEmail: null,
        comment: null,
      },
    ]);

    const response = await app.inject(
      `/businesses/${own.slug}/slots?serviceId=${own.serviceId}&date=2026-12-01`,
    );
    expect(response.json<{ slots: string[] }>().slots[0]).toBe(msk('11:00').toISOString());
  });

  it('пересекается с другой записью — 409', async () => {
    await book('10:00');
    expect(await book('10:15')).toBe(409);
  });

  it('встык — 201', async () => {
    await book('10:00');
    expect(await book('11:00')).toBe(201);
  });

  it('другой бизнес на то же время — 201', async () => {
    await book('10:00');
    expect(await book('10:00', other)).toBe(201);
  });

  it('услуга другого бизнеса — 404', async () => {
    expect(await book('10:00', own, other.serviceId)).toBe(404);
  });

  it('выключенная услуга — 404', async () => {
    expect(await book('10:00', own, own.inactiveServiceId)).toBe(404);
  });
});

describe('гонка', () => {
  // Две записи — сценарий из жизни, двадцать — чтобы поймать deadlock.
  it.each([2, 20])('%i одновременных на пересекающееся время: один 201', async (count) => {
    // Одна гонка может случайно пройти и на сломанном коде, десять — вряд ли.
    for (let round = 0; round < 10; round++) {
      const requests = Array.from({ length: count }, (_, i) => book(i % 2 ? '10:15' : '10:00'));
      const statuses = (await Promise.all(requests)).sort();
      expect(statuses).toEqual([201, ...Array<number>(count - 1).fill(409)]);

      // Удаление заодно считает строки: в базе должна быть ровно одна.
      const { count: saved } = await db.booking.deleteMany({ where: { businessId: own.id } });
      expect(saved).toBe(1);
    }
  });

  it('одновременные на разное время не мешают друг другу', async () => {
    const statuses = await Promise.all(['10:00', '11:00', '12:00', '13:00'].map((t) => book(t)));
    expect(statuses).toEqual([201, 201, 201, 201]);
  });
});

describe('ограничения базы', () => {
  const noOverlap = /Booking_no_overlap/;
  const timeOrder = /Booking_time_order/;

  it.each<BookingStatus>(['PENDING', 'CONFIRMED', 'COMPLETED'])(
    'запись %s занимает время',
    async (status) => {
      await insert('10:00', '11:00', status);
      await expect(insert('10:59', '12:00')).rejects.toThrow(noOverlap);
    },
  );

  it('отменённая запись время не занимает', async () => {
    await insert('10:00', '11:00', 'CANCELLED');
    await expect(insert('10:00', '11:00')).resolves.toBeDefined();
  });

  it('вернуть отменённую на занятое время нельзя', async () => {
    const { id } = await insert('10:00', '11:00', 'CANCELLED');
    await insert('10:30', '11:30');

    const restore = db.booking.update({ where: { id }, data: { status: 'CONFIRMED' } });
    await expect(restore).rejects.toThrow(noOverlap);
  });

  it.each([
    ['нулевой длины', '10:00', '10:00'],
    ['задом наперёд', '11:00', '10:00'],
  ])('запись %s — ошибка', async (_name, from, to) => {
    await expect(insert(from, to)).rejects.toThrow(timeOrder);
  });
});
