import type { FastifyInstance } from 'fastify';
import z from 'zod';
import type { Business, PrismaClient, Service } from '../generated/prisma/client.js';

export interface BusinessDeps {
  db: { business: Pick<PrismaClient['business'], 'findUnique'> };
}

const paramsSchema = z.object({
  // Только маленькие латинские буквы, цифры и дефис.
  slug: z.string().regex(/^[a-z0-9-]{1,64}$/),
});

// Типы строк берём из сгенерированных моделей Prisma: поменяется схема — поменяются и они.
type ServiceRow = Pick<Service, 'id' | 'name' | 'description' | 'durationMin' | 'priceCents'>;
type BusinessRow = Pick<Business, 'slug' | 'name' | 'description' | 'timezone'> & {
  services: ServiceRow[];
};

// Перечисляем, что отдать, а не удаляем лишнее: новое поле в схеме само наружу не утечёт.
function toPublicService(s: ServiceRow) {
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    durationMin: s.durationMin,
    priceCents: s.priceCents,
  };
}

function toPublicBusiness(b: BusinessRow) {
  return {
    slug: b.slug,
    name: b.name,
    description: b.description,
    timezone: b.timezone,
    services: b.services.map(toPublicService),
  };
}

export function businessRoutes(app: FastifyInstance, { db }: BusinessDeps) {
  // Публичный: без authenticate, страницу бизнеса видит кто угодно.
  app.get('/businesses/:slug', async (request, reply) => {
    const parsed = paramsSchema.safeParse(request.params);
    if (!parsed.success) {
      return reply.status(400).send({ error: z.flattenError(parsed.error) });
    }

    const business = await db.business.findUnique({
      where: { slug: parsed.data.slug },
      include: {
        services: { where: { isActive: true }, orderBy: { name: 'asc' } },
      },
    });

    if (!business) {
      return reply.status(404).send({ error: 'Business not found' });
    }

    return toPublicBusiness(business);
  });
}
