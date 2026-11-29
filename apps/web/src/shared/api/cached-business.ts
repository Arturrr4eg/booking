import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { getBusiness, type GetBusinessResult } from './business';
import { isBusinessSlug } from './business-slug';

async function loadBusiness(slug: string) {
  'use cache';
  // По этому тегу кабинет мастера сбросит кэш после правок.
  cacheTag(`business:${slug}`);

  const result = await getBusiness(slug);
  if (result.ok) {
    cacheLife('hours');
    return result;
  }
  if (result.kind === 'not_found') {
    // Бизнес могут создать в любой момент: «не найден» помним недолго.
    cacheLife('minutes');
    return result;
  }
  // Возвращённый unknown попал бы в кэш, и секундный сбой API растянулся бы на минуты.
  // Брошенная ошибка не запоминается.
  throw new Error('API бизнеса недоступен');
}

// Данные бизнеса одинаковы для всех посетителей, поэтому кэш общий.
export async function getCachedBusiness(slug: string): Promise<GetBusinessResult> {
  // До кэша: иначе каждый мусорный адрес заводил бы в нём запись.
  if (!isBusinessSlug(slug)) return { ok: false, kind: 'not_found' };

  try {
    return await loadBusiness(slug);
  } catch {
    return { ok: false, kind: 'unknown' };
  }
}
