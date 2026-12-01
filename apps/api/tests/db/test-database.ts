const DEFAULT_URL = 'postgresql://booking:booking@localhost:5432/booking_test';

/** Адрес тестовой базы. DATABASE_URL нарочно не читаем: там рабочая база. */
export function getTestDatabaseUrl(): string {
  const url = process.env['TEST_DATABASE_URL'] ?? DEFAULT_URL;
  // Тесты пишут и удаляют строки. Предохранитель от чужой базы в переменной.
  const name = new URL(url).pathname.slice(1);
  if (!name.endsWith('_test')) {
    throw new Error(`Имя тестовой базы должно кончаться на _test, а это «${name}»`);
  }
  return url;
}
