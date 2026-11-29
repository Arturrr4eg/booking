import { describe, expect, it, vi } from 'vitest';
import { API_URL } from '../config';
import { getBusiness } from './business';

// server-only в обычном Node бросает ошибку — в тесте охрана не нужна.
vi.mock('server-only', () => ({}));

const service = {
  id: 'service-1',
  name: 'Стрижка',
  description: null,
  durationMin: 60,
  priceCents: 150000,
};

const business = {
  slug: 'demo',
  name: 'Студия Анны',
  description: null,
  timezone: 'Europe/Moscow',
  services: [service],
};

const notFound = { ok: false, kind: 'not_found' };
const unknown = { ok: false, kind: 'unknown' };

function stubFetch(response: Response) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('getBusiness', () => {
  it('ходит напрямую в API, с таймаутом и без cookie', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetchMock = stubFetch(jsonResponse(200, business));

    await getBusiness('demo');

    // Точный набор опций: лишний headers с cookie уронит тест.
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`${API_URL}/businesses/demo`, {
      signal: expect.any(AbortSignal),
    });
    expect(timeout).toHaveBeenCalledExactlyOnceWith(2000);
    timeout.mockRestore();
  });

  it('200: возвращает бизнес', async () => {
    stubFetch(jsonResponse(200, business));

    await expect(getBusiness('demo')).resolves.toEqual({ ok: true, business });
  });

  it('200: описание может быть строкой, услуг может не быть', async () => {
    const other = { ...business, description: 'Стрижки', services: [] };
    stubFetch(jsonResponse(200, other));

    await expect(getBusiness('demo')).resolves.toEqual({ ok: true, business: other });
  });

  it.each([400, 404])('%i: not_found', async (status) => {
    stubFetch(jsonResponse(status, { error: 'нет' }));

    await expect(getBusiness('demo')).resolves.toEqual(notFound);
  });

  // Тело правильное нарочно: решать должен статус.
  it.each([201, 401, 429, 500, 503])('%i: unknown', async (status) => {
    stubFetch(jsonResponse(status, business));

    await expect(getBusiness('demo')).resolves.toEqual(unknown);
  });

  it.each([
    ['services не массив', { ...business, services: 'нет' }],
    ['нет name', { ...business, name: undefined }],
    ['нет description', { ...business, description: undefined }],
    ['цена строкой', { ...business, services: [{ ...service, priceCents: '1500' }] }],
    ['цена дробная', { ...business, services: [{ ...service, priceCents: 0.5 }] }],
    ['длительность дробная', { ...business, services: [{ ...service, durationMin: 0.5 }] }],
    ['null', null],
  ])('200, тело не той формы (%s): unknown', async (_name, body) => {
    stubFetch(jsonResponse(200, body));

    await expect(getBusiness('demo')).resolves.toEqual(unknown);
  });

  it('200, тело не JSON: unknown', async () => {
    stubFetch(new Response('<html>ok</html>', { status: 200 }));

    await expect(getBusiness('demo')).resolves.toEqual(unknown);
  });

  it.each([
    ['сеть', new TypeError('fetch failed')],
    ['таймаут', new DOMException('timeout', 'TimeoutError')],
  ])('запрос не удался (%s): unknown', async (_name, error) => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(error));

    await expect(getBusiness('demo')).resolves.toEqual(unknown);
  });

  it.each(['', '..', '../auth/me', 'DEMO', 'demo!', 'demo?x=1', 'a'.repeat(65)])(
    'кривой slug «%s»: not_found и в API не ходит',
    async (slug) => {
      const fetchMock = stubFetch(jsonResponse(200, business));

      await expect(getBusiness(slug)).resolves.toEqual(notFound);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('slug из 64 символов ещё допустим', async () => {
    const fetchMock = stubFetch(jsonResponse(200, business));

    await getBusiness('a'.repeat(64));

    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
