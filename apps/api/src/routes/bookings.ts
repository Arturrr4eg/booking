import type { FastifyInstance } from 'fastify';
import z from 'zod';
import { createBooking, type CreateBookingDb } from '../bookings/create-booking.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { checkStart } from '../slots/check-start.js';
import { bookingBodySchema } from './booking-body.js';
import { slugParamsSchema } from './slug.js';

export interface BookingDeps {
  db: CreateBookingDb & { business: Pick<PrismaClient['business'], 'findUnique'> };
  now: () => Date;
}

export function bookingRoutes(app: FastifyInstance, { db, now }: BookingDeps) {
  // Публичный: без authenticate, клиент записывается без регистрации.
  app.post('/businesses/:slug/bookings', async (request, reply) => {
    const params = slugParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.status(400).send({ error: z.flattenError(params.error) });
    }
    const body = bookingBodySchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: z.flattenError(body.error) });
    }
    const { serviceId, startsAt, clientName, clientPhone, clientEmail, comment } = body.data;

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

    // Нет, выключена или чужая — ответ один, как в списке слотов.
    const [service] = business.services;
    if (!service) {
      return reply.status(404).send({ error: 'Service not found' });
    }

    const check = checkStart({
      startsAt,
      timeZone: business.timezone,
      workingHours: business.workingHours,
      durationMin: service.durationMin,
      now: now(),
    });
    if (check === 'too_far') {
      return reply.status(400).send({ error: 'Date is too far' });
    }
    if (check === 'not_a_slot') {
      return reply.status(400).send({ error: 'Not a slot' });
    }

    const result = await createBooking(db, {
      businessId: business.id,
      serviceId: service.id,
      startsAt,
      // Конец считаем сами: клиенту его доверять нельзя.
      endsAt: new Date(startsAt.getTime() + service.durationMin * 60_000),
      clientName,
      clientPhone,
      clientEmail,
      comment,
    });
    if (!result.ok) {
      return reply.status(409).send({ error: 'Time is already taken' });
    }

    return reply.status(201).send(result.booking);
  });
}
