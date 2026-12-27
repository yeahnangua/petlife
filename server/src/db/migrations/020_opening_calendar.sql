-- The existing store-first index serves one branch. The public calendar
-- requests seven days across branches and can skip cancelled reservations.
CREATE INDEX IF NOT EXISTS openings_by_day
  ON bookings(booking_date, store_id, time_slot_id) WHERE status != 'cancelled';
CREATE INDEX IF NOT EXISTS opening_limits_by_day
  ON store_slot_limits(booking_date, store_id, time_slot_id, capacity);
