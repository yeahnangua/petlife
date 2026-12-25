-- The same browser checkout may be retried after a dropped response.
CREATE TABLE IF NOT EXISTS order_requests (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, request_id)
);
