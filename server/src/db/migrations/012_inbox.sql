-- The source write and its notification commit or roll back together. Keep
-- delivery/contact details and private conversations out of the previews.
CREATE TABLE IF NOT EXISTS inbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  source TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS inbox_recent ON inbox(user_id, id DESC);
CREATE INDEX IF NOT EXISTS inbox_new ON inbox(user_id, id DESC) WHERE read_at IS NULL;

CREATE TABLE IF NOT EXISTS restock_watches (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(product_id, user_id)
);
CREATE INDEX IF NOT EXISTS watches_owner ON restock_watches(user_id, created_at DESC);

CREATE TRIGGER IF NOT EXISTS inbox_order AFTER UPDATE OF status ON orders
WHEN NEW.status <> OLD.status AND NEW.status IN ('pendingReceipt','completed','cancelled')
BEGIN
  INSERT INTO inbox(user_id,event,source,summary)
  VALUES(NEW.user_id,'order.' || NEW.status,NEW.id,NEW.order_no);
END;

CREATE TRIGGER IF NOT EXISTS inbox_visit AFTER UPDATE OF status,booking_date,time_slot_id ON bookings
WHEN (NEW.status <> OLD.status AND NEW.status IN ('completed','cancelled'))
  OR (NEW.status='pendingService' AND (NEW.booking_date<>OLD.booking_date OR NEW.time_slot_id<>OLD.time_slot_id))
BEGIN
  INSERT INTO inbox(user_id,event,source,summary)
  VALUES(NEW.user_id,'booking.' || NEW.status,NEW.id,
    NEW.service_title_snapshot || ' · ' || NEW.booking_date || ' ' || NEW.time_slot_label_snapshot);
END;

CREATE TRIGGER IF NOT EXISTS inbox_support AFTER INSERT ON support_messages
WHEN NEW.author='staff'
BEGIN
  INSERT INTO inbox(user_id,event,source,summary)
    SELECT user_id,'support.' || IIF(order_id IS NOT NULL,'order','booking') || '.' || NEW.action,
      COALESCE(order_id,booking_id),topic FROM support_threads WHERE id=NEW.thread_id;
END;

-- Also covers returns to stock on a cancelled order. A later sale and
-- replenishment must not generate more mail for this one-shot subscription.
CREATE TRIGGER IF NOT EXISTS inbox_restock AFTER UPDATE OF stock,stock_status,status ON products
WHEN NEW.status='active' AND NEW.stock>0 AND NEW.stock_status<>'soldOut'
  AND (OLD.stock<=0 OR OLD.stock_status='soldOut' OR OLD.status<>'active')
BEGIN
  INSERT INTO inbox(user_id,event,source,summary)
    SELECT user_id,'product.restock',NEW.id,NEW.title FROM restock_watches WHERE product_id=NEW.id;
  DELETE FROM restock_watches WHERE product_id=NEW.id;
END;
