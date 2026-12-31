CREATE TABLE IF NOT EXISTS booking_waitlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  store_id TEXT NOT NULL,
  store_name_snapshot TEXT NOT NULL,
  booking_date TEXT NOT NULL,
  time_slot_id TEXT NOT NULL,
  slot_label_snapshot TEXT NOT NULL,
  start_snapshot TEXT NOT NULL DEFAULT '',
  service_id TEXT NOT NULL DEFAULT '',
  service_title_snapshot TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'offered', 'booked', 'cancelled', 'expired')),
  booking_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  offered_at TEXT,
  expires_at TEXT,
  closed_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS waitlist_active_owner
  ON booking_waitlist(user_id, store_id, booking_date, time_slot_id)
  WHERE status IN ('waiting', 'offered');
CREATE INDEX IF NOT EXISTS waitlist_queue
  ON booking_waitlist(store_id, booking_date, time_slot_id, status, created_at, id);
CREATE INDEX IF NOT EXISTS waitlist_owner
  ON booking_waitlist(user_id, status, id DESC);
