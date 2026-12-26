CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  order_item_id TEXT UNIQUE REFERENCES order_items(id) ON DELETE CASCADE,
  booking_id TEXT UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id) ON DELETE CASCADE,
  service_id TEXT REFERENCES services(id) ON DELETE CASCADE,
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','published','hidden')),
  response TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (
    (order_item_id IS NOT NULL AND product_id IS NOT NULL AND booking_id IS NULL AND service_id IS NULL)
    OR (order_item_id IS NULL AND product_id IS NULL AND booking_id IS NOT NULL AND service_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_reviews_queue ON reviews(status, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id, updated_at DESC, id DESC, stars)
  WHERE status = 'published';
CREATE INDEX IF NOT EXISTS idx_reviews_service ON reviews(service_id, updated_at DESC, id DESC, stars)
  WHERE status = 'published';
