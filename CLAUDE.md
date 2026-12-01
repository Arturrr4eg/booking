# Booking — заметки для Claude

Сервис онлайн-записи для мастеров и студий. Учебный проект: цель — набрать навыки
мидл-фронтенда (прод, CI/CD, Sentry, немного бэкенда) и уметь объяснить каждое решение на собесе.

## Как мы работаем

- Код пишет пользователь, Claude — ментор и ревьюер. Готовый код пишет, только когда попросили прямо.
- Объяснения на русском. Новая тема — подробно, с «зачем» и примерами из этого проекта.
  Знакомая тема или «коротко» — коротко.
- На ревью баги и безопасность чиним сразу. Производительность и «джуновские» маркеры фронта
  записываем в GitHub Issues с меткой `tech-debt` — для отдельных PR с замерами метрик.
- Тесты проверяем мутацией: сломай код — тест должен покраснеть.
- Закончили задачу и переходим к следующей (обычно в новой сессии) — Claude обновляет
  раздел «Где мы сейчас»: что сделали и какой следующий этап.

## Стек

- Монорепо pnpm workspaces: `apps/api`, `apps/web`. **Только pnpm**, npm запрещён (`.npmrc` + `engines`).
- `apps/api`: Fastify 5, Prisma 7 (`@prisma/adapter-pg`, клиент в `src/generated/prisma`), PostgreSQL 17
  в docker-compose, zod 4, argon2, JWT в HttpOnly-cookie `access_token` (15 мин) + refresh `refresh_token`, Vitest.
- `apps/web`: Next.js 16 (App Router, `cacheComponents`), React 19, Tailwind 4, react-hook-form + zod,
  Vitest (окружение `node`, конфиг `vitest.config.mts`, тесты `src/**/*.test.ts`).
  Структура по FSD: `app/` (страницы), `features/` (фичи), `shared/` (api, config, ui).
  Браузер ходит в API через `rewrites`: `/api/*` → `API_URL`, чтобы cookie работали без CORS.

@apps/web/AGENTS.md

## Команды (из корня)

- `pnpm dev` — фронт (:3000) и API (:4000). Нужен запущенный Docker Desktop и `pnpm db:up`.
- `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` — то же, что CI.
- `pnpm test:db` — тесты API на настоящем Postgres (база `booking_test`, создаётся сама; нужен `pnpm db:up`).
- `pnpm format` — исправить форматирование.
- `pnpm --filter @booking/api db:migrate` — миграции; `db:generate` — после правки `schema.prisma`.
- Добавить зависимость: `pnpm --filter @booking/web add <пакет>`.

## Соглашения

- Ветка на фичу от свежего `main`, PR, CI, squash merge. Conventional Commits на русском:
  `feat: …`, `fix: …`, `chore: …`, `test: …`, `refactor: …`.
- API: `buildApp(options)` с зависимостями через параметры; тесты через `app.inject` и фейковую `db`.
  Тело запроса проверяется zod; наружу отдаётся только `toPublicUser`.
- Ответы API на фронте тоже проверяются zod-схемами (`shared/api`), запросы возвращают
  discriminated union (`{ ok: true, … } | { ok: false, kind: … }`), а не бросают исключения.
- В git только `.env.example`, никогда `.env`.
- `cacheComponents`: Next не размонтирует прошлые страницы, а прячет в `<Activity>` (до 3 маршрутов)
  вместе с состоянием и DOM. Формы с паролями сбрасывать в cleanup `useLayoutEffect`
  (`useLayoutEffect(() => reset, [reset])`), `id` полей — через `useId`, иначе дубли в DOM.
  Гайд: `node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md`.

## Где мы сейчас

Актуальный план и долги — в GitHub Issues и открытых PR (`gh issue list`, `gh pr list`).

**Публичная страница `/b/[slug]` (#27 закрыт, PR #33 смёржен).** Шаги разбираем
по одному: пользователь — фронтендер, бэкенд объяснять через JS-массивы и фронтовые аналогии. Кратко:

- `shared/api/business.ts`: `getBusiness(slug)` — server-only, без cookie, таймаут 2 с, zod.
  `400`/`404` → `not_found`, остальное → `unknown`. Slug проверяем до запроса (`isBusinessSlug`
  в `business-slug.ts`), иначе path traversal: `../auth/me` увёл бы на другой маршрут API.
- `cached-business.ts`: `getCachedBusiness` — `'use cache'` + `cacheTag('business:' + slug)`; успех —
  `cacheLife('hours')`, `not_found` — `'minutes'`. `unknown` бросаем внутри кэша и ловим снаружи,
  чтобы сбой не закэшировался (Next при этом логирует ошибку).
- `app/b/[slug]`: `page.tsx`, `not-found.tsx`, `error.tsx` (проп `retry`). `params` ждём под
  `Suspense`, маршрут ◐, поэтому у несуществующего бизнеса HTTP 200 + `noindex`.
  Цена и длительность — `shared/lib/format.ts`.
- Не проверено: истечение `cacheLife` и сброс по тегу (до кабинета мастера). Нет автотестов
  на разметку страницы и на саму строку `'use cache'`.

Решения по #29 (запись, ветка `feat/bookings`, код писал Claude после разбора каждого шага):

- `POST /businesses/:slug/bookings` (`routes/bookings.ts`): zod (`booking-body.ts`) → бизнес и его
  активная услуга → `checkStart` → `createBooking`. `400` / `404` / `409` / `201`; `endsAt` считает сервер.
- От пересечений защищает база: `EXCLUDE USING gist` (`Booking_no_overlap`, кроме `CANCELLED`) и
  `CHECK` (`Booking_time_order`). Они только в SQL миграции `booking_no_overlap`. Колонки —
  `timestamp` без зоны, поэтому `tsrange`.
- `createBooking` в той же транзакции блокирует строку бизнеса (`FOR NO KEY UPDATE`): без очереди
  встречные вставки дают deadlock (`40P01`). Повторы вместо блокировки измеряли — хуже, 10+ с.
  Любой новый код, который пишет в `Booking`, должен брать эту же блокировку.
- `23P01` лежит в `error.meta.driverAdapterError.cause.originalCode` (Prisma `P2039` — и EXCLUDE,
  и CHECK). Исходную ошибку не логируем: в ней имя и телефон клиента.
- `checkStart` ищет `startsAt` среди `getFreeSlots` с `bookings: []`. Телефон храним как `+7XXXXXXXXXX`.
- Тесты на базе — `apps/api/tests/db`, отдельный конфиг `vitest.db.config.ts`, в CI — `services: db`.
- Rate limiting записи не сделан: вместе с #9, до публичного деплоя.

Решения по #28 (слоты, PR #34 смёржен, код писал Claude после разбора каждого шага):

- **Сервис только для России** (решил пользователь): летнего времени нет, поэтому в
  `slots/time-zone.ts` таблица из 11 таймзон (+2…+12), неизвестная → ошибка (`500`). Для других
  стран менять внутренности `zonedTimeToUtc`. Не усложнять ради других стран и дальше.
- Чистые функции в `apps/api/src/slots`: `working-hours.ts` (дата → интервалы дня; `weekday` 0 —
  понедельник, в JS 0 — воскресенье), `free-slots.ts` (шаг 15 мин от начала интервала, минус
  прошлое и записи кроме `CANCELLED`; записи встык разрешены). Перерыв — две строки `WorkingHours`,
  выходной — нет строк. Слоты в базе не хранятся.
- `GET /businesses/:slug/slots?serviceId&date` (`routes/slots.ts`) → `{ slots: ISO-строки UTC[] }`,
  `no-store`. Нет, выключена или чужая услуга → один `404`; дальше 60 дней → `400`; прошедший день →
  `[]`. Записи берём по пересечению с днём и без данных клиента.
- «Сейчас» — параметр `now: () => Date` в `buildApp`. Проверка slug общая: `routes/slug.ts`.
- Мастер один: записи на все услуги занимают время, у `Booking` нет поля мастера. Интервал через
  полночь одной строкой не задать. Список слотов — не гарантия, от гонки защищает #29.

Раньше (#26) — публичный API бизнеса и seed:

- `GET /businesses/:slug` (`routes/businesses.ts`): zod на slug (`^[a-z0-9-]{1,64}$`) → `400`,
  нет бизнеса → `404`. Наружу через `toPublicBusiness`: `slug`, `name`, `description`, `timezone`,
  `services[]` (`id`, `name`, `description`, `durationMin`, `priceCents`) — только активные, по `name asc`.
  Типы строк — `Pick` от сгенерированных `Business`/`Service`.
- Фильтр `isActive` делает база, фейк его не применяет — тест проверяет аргументы `findUnique`.
- Seed: `pnpm --filter @booking/api db:seed` (`prisma/seed.ts`, запуск через `migrations.seed`
  в `prisma.config.ts`). Бизнес `demo`, владелец `demo@booking.local` / `demo12345`, 3 услуги (одна
  выключена), пн–сб с перерывом, вс выходной. Идемпотентный: `upsert` + часы через
  `deleteMany`/`createMany` в транзакции. Падает при `NODE_ENV=production`.
- `@@unique([businessId, name])` у `Service` — бизнес-правило и ключ для `upsert`.
- Prisma 7: `migrate dev` не генерирует клиент — после миграции `db:generate`; seed тоже сам не запускается.

Раньше: проверка входа на сервере (#24) — `getServerMe()` в корневом layout без await, промис в
`AuthProvider`, `useAuthState()` под `Suspense`; из-за этого все страницы ◐.

Долги (отложены, пока нет основного функционала): маркер сессии (#23), чистка протухших
`RefreshToken`/`Session` (#25), мемоизация контекста (#16) — мерить, когда появятся экраны со
списками. Rate limiting логина (#9) — обязательно до первого публичного деплоя.

**Следующий этап — сквозной срез записи** (выбран вместо полировки авторизации): самый короткий
путь клиента от публичной страницы до записи, кабинета мастера пока нет, данные из seed. Issues
по порядку, каждый — отдельная ветка и PR:

1. ~~#26 — публичный API бизнеса (`GET /businesses/:slug`) и seed демо-данных~~ ✅;
2. ~~#27 — страница `/b/[slug]` с `'use cache'` + `cacheTag`~~ ✅;
3. ~~#28 — расчёт свободных слотов в таймзоне бизнеса (чистая функция + маршрут)~~ ✅;
4. #29 — создание записи с защитой от двойной записи (гонка, `409`) ← **сейчас**, ветка `feat/bookings`;
5. #30 — форма записи на публичной странице.

Потом кабинет мастера (бизнес, услуги, часы работы, сброс `cacheTag`), потом #9 и деплой.
Кто пишет код — спросить в начале каждой задачи (по умолчанию пользователь).
