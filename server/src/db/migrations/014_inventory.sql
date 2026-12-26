-- No guessed history for existing products. The first change captures the
-- actual balance observed inside the same write transaction.
CREATE TABLE IF NOT EXISTS stock_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('initial','edit','receive','loss','count','sale','cancel')),
  previous INTEGER NOT NULL CHECK(previous >= 0),
  balance INTEGER NOT NULL CHECK(balance >= 0),
  note TEXT NOT NULL DEFAULT '',
  order_id TEXT REFERENCES orders(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS stock_history ON stock_movements(product_id, id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS stock_per_order ON stock_movements(order_id, product_id, kind)
  WHERE order_id IS NOT NULL;
