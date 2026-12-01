import z from 'zod';

// PostgreSQL не хранит символ с кодом 0 в тексте: без проверки вместо 400 был бы 500.
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((value) => !value.includes('\u0000'), 'Недопустимый символ');

/** Пустое поле формы приходит строкой '': для нас это то же, что «не заполнено». */
const emptyToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

// Сервис только для России: любую привычную запись номера приводим к +7XXXXXXXXXX.
const phoneSchema = z
  .string()
  .max(32)
  .transform((value) => value.replace(/[\s()-]/g, '').replace(/^8(?=\d{10}$)/, '+7'))
  .pipe(z.string().regex(/^\+7\d{10}$/));

export const bookingBodySchema = z.object({
  serviceId: z.uuid(),
  // Только UTC с Z на конце: без таймзоны время зависело бы от настроек сервера.
  startsAt: z.iso.datetime().transform((value) => new Date(value)),
  clientName: text(100).min(1),
  clientPhone: phoneSchema,
  clientEmail: z.preprocess(
    emptyToUndefined,
    z.string().trim().toLowerCase().max(254).pipe(z.email()).optional(),
  ),
  comment: z.preprocess(emptyToUndefined, text(500).optional()),
});
