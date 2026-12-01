-- Написано руками: schema.prisma не умеет описывать EXCLUDE и CHECK.

-- GiST-индекс сам умеет диапазоны, но не умеет «=» для текста. Расширение добавляет.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Конец строго позже начала. Пустой диапазон [10:00, 10:00) ни с чем не пересекается
-- и прошёл бы мимо ограничения ниже.
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_time_order"
  CHECK ("startsAt" < "endsAt");

-- Две неотменённые записи одного бизнеса не пересекаются по времени.
-- tsrange, а не tstzrange: колонки — timestamp без таймзоны, в них всегда UTC.
-- '[)' — начало входит, конец нет: записи встык разрешены.
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_no_overlap"
  EXCLUDE USING gist (
    "businessId" WITH =,
    tsrange("startsAt", "endsAt", '[)') WITH &&
  )
  WHERE ("status" <> 'CANCELLED');
