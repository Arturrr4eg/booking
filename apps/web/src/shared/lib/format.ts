const rubles = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  // У целых сумм ,00 не показываем, а копейки — всегда двумя цифрами.
  trailingZeroDisplay: 'stripIfInteger',
});

export function formatPrice(priceCents: number): string {
  return rubles.format(priceCents / 100);
}

export function formatDuration(durationMin: number): string {
  const hours = Math.floor(durationMin / 60);
  const minutes = durationMin % 60;

  if (hours === 0) return `${minutes} мин`;
  return minutes === 0 ? `${hours} ч` : `${hours} ч ${minutes} мин`;
}
