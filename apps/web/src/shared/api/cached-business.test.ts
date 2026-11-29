import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheLife, cacheTag } from 'next/cache';
import { getBusiness, type GetBusinessResult } from './business';
import { getCachedBusiness } from './cached-business';

// В Vitest 'use cache' — просто строка, кэша нет. Проверяем решения: что, на сколько
// и под каким тегом просим запомнить.
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock('./business', () => ({ getBusiness: vi.fn() }));

const found: GetBusinessResult = {
  ok: true,
  business: {
    slug: 'demo',
    name: 'Студия Анны',
    description: null,
    timezone: 'Europe/Moscow',
    services: [],
  },
};

describe('getCachedBusiness', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('бизнес найден: помним часы, под тегом бизнеса', async () => {
    vi.mocked(getBusiness).mockResolvedValue(found);

    await expect(getCachedBusiness('demo')).resolves.toEqual(found);

    expect(getBusiness).toHaveBeenCalledExactlyOnceWith('demo');
    expect(cacheLife).toHaveBeenCalledExactlyOnceWith('hours');
    expect(cacheTag).toHaveBeenCalledExactlyOnceWith('business:demo');
  });

  it('бизнеса нет: помним минуты, под тем же тегом', async () => {
    vi.mocked(getBusiness).mockResolvedValue({ ok: false, kind: 'not_found' });

    await expect(getCachedBusiness('nope')).resolves.toEqual({ ok: false, kind: 'not_found' });

    expect(cacheLife).toHaveBeenCalledExactlyOnceWith('minutes');
    expect(cacheTag).toHaveBeenCalledExactlyOnceWith('business:nope');
  });

  it('API недоступен: unknown, срок хранения не назначаем', async () => {
    const failure: GetBusinessResult = { ok: false, kind: 'unknown' };
    vi.mocked(getBusiness).mockResolvedValue(failure);

    const result = await getCachedBusiness('demo');

    expect(result).toEqual({ ok: false, kind: 'unknown' });
    // Не тот же объект: значит, ответ не вернули из кэшируемой функции, а бросили и
    // собрали заново. Возвращённый unknown попал бы в кэш.
    expect(result).not.toBe(failure);

    expect(cacheLife).not.toHaveBeenCalled();
  });

  it.each(['', '../auth/me', 'DEMO', 'a'.repeat(65)])(
    'кривой slug «%s»: not_found и до кэша не доходит',
    async (slug) => {
      await expect(getCachedBusiness(slug)).resolves.toEqual({ ok: false, kind: 'not_found' });

      expect(getBusiness).not.toHaveBeenCalled();
      expect(cacheTag).not.toHaveBeenCalled();
    },
  );
});
