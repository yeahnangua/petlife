-- Each purchase or appointment has one private conversation. Its state is
-- independent of fulfilment, stock and coupon redemption.
CREATE TABLE IF NOT EXISTS support_threads (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id TEXT UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  booking_id TEXT UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('waiting', 'answered', 'closed')),
  revision INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK((order_id IS NULL) <> (booking_id IS NULL))
);

CREATE INDEX IF NOT EXISTS support_owner ON support_threads(user_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS support_queue ON support_threads(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS support_messages (
  thread_id INTEGER NOT NULL REFERENCES support_threads(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  author TEXT NOT NULL CHECK(author IN ('customer', 'staff')),
  action TEXT NOT NULL CHECK(action IN ('message', 'close', 'reopen')),
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(thread_id, seq)
);
