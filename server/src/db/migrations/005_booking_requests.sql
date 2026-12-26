-- An interrupted confirmation can be retried without consuming another place.
CREATE TABLE IF NOT EXISTS booking_requests (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, request_id)
);
CREATE INDEX IF NOT EXISTS idx_booking_availability
  ON bookings(store_id, booking_date, time_slot_id) WHERE status != 'cancelled';
