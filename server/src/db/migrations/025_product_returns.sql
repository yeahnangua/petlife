CREATE TABLE IF NOT EXISTS product_returns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id TEXT NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK(quantity > 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('requested','approved','sent','received','rejected','withdrawn')),
  restocked INTEGER NOT NULL DEFAULT 0 CHECK(restocked BETWEEN 0 AND quantity),
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_return ON product_returns(item_id)
  WHERE status IN ('requested','approved','sent');
CREATE INDEX IF NOT EXISTS returns_queue ON product_returns(status, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS returns_item ON product_returns(item_id, id DESC);

CREATE TABLE IF NOT EXISTS return_events (
  return_id INTEGER NOT NULL REFERENCES product_returns(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  status TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(return_id, revision)
);
