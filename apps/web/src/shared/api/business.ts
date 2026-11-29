import 'server-only';
import { z } from 'zod';
import { API_URL } from '../config';
import { isBusinessSlug } from './business-slug';

const serviceSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  durationMin: z.number().int(),
  priceCents: z.number().int(),
});

// Публичный бизнес: то, что API отдаёт наружу через toPublicBusiness.
const businessSchema = z.object({
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  timezone: z.string(),
  services: z.array(serviceSchema),
});

export type PublicBusiness = z.infer<typeof businessSchema>;

export type GetBusinessResult =
  | { ok: true; business: PublicBusiness }
  | { ok: false; kind: 'not_found' }
  | { ok: false; kind: 'unknown' };

const notFound = { ok: false, kind: 'not_found' } as const;
const unknown = { ok: false, kind: 'unknown' } as const;

// Только для сервера: страница бизнеса публичная, cookie в API не передаём.
export async function getBusiness(slug: string): Promise<GetBusinessResult> {
  // slug приходит из адресной строки. Без проверки '../auth/me' увёл бы запрос
  // на другой маршрут API.
  if (!isBusinessSlug(slug)) return notFound;

  let response: Response;
  try {
    response = await fetch(`${API_URL}/businesses/${encodeURIComponent(slug)}`, {
      // Без таймаута зависший API подвесит страницу.
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    return unknown;
  }

  // 400 — кривой slug: для посетителя это тоже «такой страницы нет».
  if (response.status === 404 || response.status === 400) return notFound;
  if (response.status !== 200) return unknown;

  const body: unknown = await response.json().catch(() => null);
  const parsed = businessSchema.safeParse(body);
  // Тело не той формы — поломка API, а не «бизнеса нет».
  return parsed.success ? { ok: true, business: parsed.data } : unknown;
}
