CREATE TABLE IF NOT EXISTS pet_weights (
  pet_id TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  measured_on TEXT NOT NULL,
  weight REAL NOT NULL CHECK (weight > 0),
  PRIMARY KEY (pet_id, measured_on)
);
CREATE INDEX IF NOT EXISTS idx_bookings_pet_history ON bookings(user_id, pet_id, status, booking_date DESC);
