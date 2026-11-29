import { describe, expect, it } from 'vitest';
import { formatDuration, formatPrice } from './format';

describe('formatPrice', () => {
  it.each([
    [0, '0 ₽'],
    [15000, '150 ₽'],
    [150000, '1 500 ₽'],
    [150050, '1 500,50 ₽'],
    [123456789, '1 234 567,89 ₽'],
  ])('%i копеек → %s', (priceCents, expected) => {
    // Intl ставит неразрывные пробелы: для сравнения меняем на обычные.
    expect(formatPrice(priceCents).replace(/\s/g, ' ')).toBe(expected);
  });
});

describe('formatDuration', () => {
  it.each([
    [30, '30 мин'],
    [59, '59 мин'],
    [60, '1 ч'],
    [90, '1 ч 30 мин'],
    [120, '2 ч'],
  ])('%i мин → %s', (durationMin, expected) => {
    expect(formatDuration(durationMin)).toBe(expected);
  });
});
