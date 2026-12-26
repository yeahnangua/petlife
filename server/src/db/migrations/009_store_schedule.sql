CREATE TABLE IF NOT EXISTS store_slot_limits (
  store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  booking_date TEXT NOT NULL,
  time_slot_id TEXT NOT NULL REFERENCES time_slots(id) ON DELETE CASCADE,
  capacity INTEGER NOT NULL CHECK(capacity >= 0),
  PRIMARY KEY(store_id, booking_date, time_slot_id)
);
CREATE INDEX IF NOT EXISTS idx_bookings_store_day ON bookings(store_id, booking_date, time_slot_id, status);
