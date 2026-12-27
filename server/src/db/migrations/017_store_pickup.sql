-- Only pickup orders have a row. Historical delivery snapshots remain intact.
CREATE TABLE IF NOT EXISTS order_pickups (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE RESTRICT,
  store_name TEXT NOT NULL,
  address TEXT NOT NULL,
  phone TEXT NOT NULL,
  business_hours TEXT NOT NULL,
  ready_at TEXT,
  code TEXT CHECK (code IS NULL OR (length(code) = 6 AND code NOT GLOB '*[^0-9]*')),
  failed_checks INTEGER NOT NULL DEFAULT 0,
  retry_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS pickups_by_store ON order_pickups(store_id, order_id);

CREATE TRIGGER IF NOT EXISTS inbox_pickup AFTER UPDATE OF status ON orders
WHEN OLD.status='pendingPreparation' AND NEW.status='readyForPickup'
BEGIN
  INSERT INTO inbox(user_id,event,source,summary)
  SELECT NEW.user_id,'order.readyForPickup',NEW.id,store_name || ' · ' || NEW.order_no
    FROM order_pickups WHERE order_id=NEW.id;
END;

-- Discard the pickup credential in the same commit as collection or cancellation.
CREATE TRIGGER IF NOT EXISTS close_pickup AFTER UPDATE OF status ON orders
WHEN OLD.status='readyForPickup' AND NEW.status IN ('completed','cancelled')
BEGIN
  UPDATE order_pickups SET code=NULL, failed_checks=0, retry_at=0 WHERE order_id=NEW.id;
END;
