-- Only record prices published in the storefront. The baseline is the first
-- observation, never a backdated "original price" or a private draft.
CREATE TABLE IF NOT EXISTS member_prices (
  id INTEGER PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  observed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS recent_prices ON member_prices(product_id, id DESC);

CREATE TABLE IF NOT EXISTS price_watches (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target INTEGER NOT NULL CHECK(target >= 1),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(product_id, user_id)
);
CREATE INDEX IF NOT EXISTS price_subscribers ON price_watches(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS price_targets ON price_watches(product_id, target);

CREATE VIEW IF NOT EXISTS published_prices AS
  SELECT p.id, p.member_price AS amount, p.title, p.category_id,
    (p.stock > 0 AND p.stock_status <> 'soldOut') AS available
  FROM products p JOIN categories c ON c.id=p.category_id
  WHERE p.status='active' AND c.is_enabled=1;

INSERT INTO member_prices(product_id, amount)
  SELECT id, amount FROM published_prices p
  WHERE NOT EXISTS (SELECT 1 FROM member_prices WHERE product_id=p.id);

CREATE TRIGGER IF NOT EXISTS initial_member_price AFTER INSERT ON products
BEGIN
  INSERT INTO member_prices(product_id, amount)
    SELECT id, amount FROM published_prices WHERE id=NEW.id;
END;

-- Also handle stock returning after an earlier discount. The price observation,
-- inbox insert and one-shot removal all share the original writer's transaction.
CREATE TRIGGER IF NOT EXISTS publish_member_price
AFTER UPDATE OF member_price, status, category_id, stock, stock_status ON products
WHEN NEW.member_price <> OLD.member_price OR NEW.status <> OLD.status OR NEW.category_id <> OLD.category_id
  OR ((OLD.stock <= 0 OR OLD.stock_status='soldOut') AND NEW.stock>0 AND NEW.stock_status<>'soldOut')
BEGIN
  INSERT INTO member_prices(product_id, amount)
    SELECT id, amount FROM published_prices WHERE id=NEW.id
    AND amount IS NOT (SELECT amount FROM member_prices WHERE product_id=NEW.id ORDER BY id DESC LIMIT 1);

  INSERT INTO inbox(user_id, event, source, summary)
    SELECT w.user_id, 'product.price', p.id, p.title || ' · 会员价 ¥' || p.amount
    FROM published_prices p JOIN price_watches w ON w.product_id=p.id
    WHERE p.id=NEW.id AND p.available AND w.target>=p.amount;
  DELETE FROM price_watches WHERE product_id=NEW.id AND target>=NEW.member_price
    AND EXISTS (SELECT 1 FROM published_prices WHERE id=NEW.id AND available);
END;

CREATE TRIGGER IF NOT EXISTS republish_category_prices AFTER UPDATE OF is_enabled ON categories
WHEN OLD.is_enabled=0 AND NEW.is_enabled=1
BEGIN
  INSERT INTO member_prices(product_id, amount)
    SELECT id, amount FROM published_prices p WHERE category_id=NEW.id
    AND amount IS NOT (SELECT amount FROM member_prices WHERE product_id=p.id ORDER BY id DESC LIMIT 1);
  INSERT INTO inbox(user_id, event, source, summary)
    SELECT w.user_id, 'product.price', p.id, p.title || ' · 会员价 ¥' || p.amount
    FROM published_prices p JOIN price_watches w ON w.product_id=p.id
    WHERE p.category_id=NEW.id AND p.available AND w.target>=p.amount;
  DELETE FROM price_watches WHERE EXISTS (
    SELECT 1 FROM published_prices p WHERE p.id=price_watches.product_id
    AND p.category_id=NEW.id AND p.available AND p.amount<=price_watches.target);
END;
