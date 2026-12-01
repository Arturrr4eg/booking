import { describe, expect, it } from 'vitest';
import { bookingBodySchema } from './booking-body.js';

const valid = {
  serviceId: '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b',
  startsAt: '2026-12-01T07:00:00.000Z',
  clientName: 'Анна',
  clientPhone: '+79001234567',
};

function parse(overrides: Record<string, unknown> = {}) {
  return bookingBodySchema.safeParse({ ...valid, ...overrides });
}

describe('bookingBodySchema', () => {
  it('минимальное тело; startsAt становится Date', () => {
    expect(parse().data).toEqual({ ...valid, startsAt: new Date(valid.startsAt) });
  });

  it('обрезает пробелы, email — в нижний регистр', () => {
    const result = parse({ clientName: ' Анна ', clientEmail: ' A@B.ru ', comment: ' привет ' });

    expect(result.data).toMatchObject({
      clientName: 'Анна',
      clientEmail: 'a@b.ru',
      comment: 'привет',
    });
  });

  it.each(['clientEmail', 'comment'] as const)('пустой %s — то же, что не заполнен', (field) => {
    const result = parse({ [field]: '  ' });

    expect(result.success).toBe(true);
    expect(result.data?.[field]).toBeUndefined();
  });

  it('лишние поля отбрасывает: клиент не задаёт конец, статус и бизнес', () => {
    const extra = { endsAt: valid.startsAt, status: 'CONFIRMED', businessId: 'x' };
    expect(parse(extra).data).toEqual(parse().data);
  });

  it.each(['+79001234567', '89001234567', '8 (900) 123-45-67', '+7 900 123 45 67'])(
    'телефон %s → +79001234567',
    (clientPhone) => {
      expect(parse({ clientPhone }).data?.clientPhone).toBe('+79001234567');
    },
  );

  it.each([
    ['serviceId', 'не-uuid'],
    ['startsAt', 'завтра'],
    ['startsAt', '2026-12-01T07:00:00'],
    ['startsAt', '2026-12-01T10:00:00+03:00'],
    ['startsAt', '2026-02-30T07:00:00Z'],
    ['startsAt', 1796108400000],
    ['clientName', ''],
    ['clientName', '   '],
    ['clientName', 'а'.repeat(101)],
    ['clientName', 'Ан\u0000на'],
    ['clientPhone', '+7900123456'],
    ['clientPhone', '+790012345678'],
    ['clientPhone', '+19001234567'],
    ['clientPhone', '+7900abc4567'],
    ['clientPhone', '+79001234567' + ' '.repeat(21)],
    ['clientEmail', 'не почта'],
    ['clientEmail', `${'a'.repeat(60)}@${'b.'.repeat(100)}ru`],
    ['comment', 'а'.repeat(501)],
    ['comment', 'при\u0000вет'],
  ])('%s = %j — ошибка именно этого поля', (field, value) => {
    const result = parse({ [field]: value });
    const fields = new Set(result.error?.issues.map((issue) => issue.path[0]));

    expect([...fields]).toEqual([field]);
  });

  it.each(Object.keys(valid))('без %s — ошибка', (field) => {
    expect(parse({ [field]: undefined }).success).toBe(false);
  });
});
