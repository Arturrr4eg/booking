import { createDb } from '../src/db.js';
import argon2 from 'argon2';

if (process.env['NODE_ENV'] === 'production') throw new Error('seed только для разработки');
const url = process.env['DATABASE_URL'];
if (!url) throw new Error('DATABASE_URL не задан');

const prisma = createDb(url);

try {
  const owner = await prisma.user.upsert({
    where: { email: 'demo@booking.local' },
    update: {},
    create: {
      email: 'demo@booking.local',
      name: 'Анна',
      passwordHash: await argon2.hash('demo12345'),
    },
  });
  const business = await prisma.business.upsert({
    where: { slug: 'demo' },
    update: {
      name: 'Студия Анны',
      description: 'Стрижки и окрашивание',
      timezone: 'Europe/Moscow',
    },
    create: {
      slug: 'demo',
      ownerId: owner.id,
      name: 'Студия Анны',
      description: 'Стрижки и окрашивание',
      timezone: 'Europe/Moscow',
    },
  });

  await prisma.service.upsert({
    where: { businessId_name: { businessId: business.id, name: 'Стрижка' } },
    update: { durationMin: 60, priceCents: 150000, isActive: true },
    create: {
      businessId: business.id,
      name: 'Стрижка',
      durationMin: 60,
      priceCents: 150000,
      isActive: true,
    },
  });
  await prisma.service.upsert({
    where: { businessId_name: { businessId: business.id, name: 'Укладка' } },
    update: { durationMin: 60, priceCents: 15000, isActive: false },
    create: {
      businessId: business.id,
      name: 'Укладка',
      durationMin: 60,
      priceCents: 15000,
      isActive: false,
    },
  });
  await prisma.service.upsert({
    where: { businessId_name: { businessId: business.id, name: 'Хим Завивка' } },
    update: { durationMin: 60, priceCents: 140000, isActive: true },
    create: {
      businessId: business.id,
      name: 'Хим Завивка',
      durationMin: 60,
      priceCents: 140000,
      isActive: true,
    },
  });

  const newHours = [
    { businessId: business.id, weekday: 0, startMinute: 600, endMinute: 840 },
    { businessId: business.id, weekday: 0, startMinute: 900, endMinute: 1140 },
    { businessId: business.id, weekday: 1, startMinute: 600, endMinute: 840 },
    { businessId: business.id, weekday: 1, startMinute: 900, endMinute: 1140 },
    { businessId: business.id, weekday: 2, startMinute: 600, endMinute: 840 },
    { businessId: business.id, weekday: 2, startMinute: 900, endMinute: 1140 },
    { businessId: business.id, weekday: 3, startMinute: 600, endMinute: 840 },
    { businessId: business.id, weekday: 3, startMinute: 900, endMinute: 1140 },
    { businessId: business.id, weekday: 4, startMinute: 600, endMinute: 840 },
    { businessId: business.id, weekday: 4, startMinute: 900, endMinute: 1140 },
    { businessId: business.id, weekday: 5, startMinute: 600, endMinute: 840 },
    { businessId: business.id, weekday: 5, startMinute: 900, endMinute: 1140 },
    // вс (6) — строк нет = выходной
  ];
  await prisma.$transaction([
    prisma.workingHours.deleteMany({ where: { businessId: business.id } }),
    prisma.workingHours.createMany({ data: newHours }),
  ]);
} finally {
  await prisma.$disconnect();
}
