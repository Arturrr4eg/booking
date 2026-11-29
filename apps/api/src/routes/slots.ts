import type { FastifyInstance } from 'fastify';
import z from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { getFreeSlots } from '../slots/free-slots.js';
import { zonedTimeToUtc } from '../slots/time-zone.js';
import { slugParamsSchema } from './slug.js';

export interface SlotDeps {
  db: {
    business: Pick<PrismaClient['business'], 'findUnique'>;
    booking: Pick<PrismaClient['booking'], 'findMany'>;
  };
  now: () => Date;
}

const MAX_DAYS_AHEAD = 60;
const MAX_AHEAD_MS = MAX_DAYS_AHEAD * 24 * 60 * 60_000;

const querySchema = z.object({ serviceId: z.uuid(), date: z.iso.date() });

export function slotRoutes(app: FastifyInstance, { db, now: getNow }: SlotDeps) {
  // Публичный: без authenticate, свободное время видит кто угодно.
  app.get('/businesses/:slug/slots', async (request, reply) => {
    // Слот могут занять через секунду: ответ нельзя хранить ни браузеру, ни прокси.
    reply.header('cache-control', 'no-store');

    const params = slugParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(400).send({ error: z.flattenError(params.error) });
    }
    const query = querySchema.safeParse(request.query);
    if (!query.success) {
      return reply.status(400).send({ error: z.flattenError(query.error) });
    }
    const { serviceId, date } = query.data;

    const business = await db.business.findUnique({
      where: { slug: params.data.slug },
      include: {
        services: { where: { id: serviceId, isActive: true } },
        workingHours: true,
      },
    });
    if (!business) {
      return reply.status(404).send({ error: 'Business not found' });
    }

    // Нет, выключена или чужая — ответ один: посторонним незачем знать разницу.
    const [service] = business.services;
    if (!service) {
      return reply.status(404).send({ error: 'Service not found' });
    }

    const now = getNow();
    const dayStart = zonedTimeToUtc(date, 0, business.timezone);
    const dayEnd = zonedTimeToUtc(date, 24 * 60, business.timezone);

    if (dayStart.getTime() - now.getTime() > MAX_AHEAD_MS) {
      return reply.status(400).send({ error: 'Date is too far' });
    }
    // Прошедший день — не ошибка: страницу могли открыть до полуночи.
    if (dayEnd <= now) {
      return { slots: [] };
    }

    const bookings = await db.booking.findMany({
      where: {
        businessId: business.id,
        // Пересечение с днём, а не «началась в этот день»: запись может идти через полночь.
        startsAt: { lt: dayEnd },
        endsAt: { gt: dayStart },
      },
      // Имя и телефон клиента публичному маршруту не нужны — не достаём их из базы.
      select: { startsAt: true, endsAt: true, status: true },
    });

    const slots = getFreeSlots({
      date,
      timeZone: business.timezone,
      workingHours: business.workingHours,
      durationMin: service.durationMin,
      bookings,
      now,
    });

    return { slots: slots.map((slot) => slot.toISOString()) };
  });
}
