CREATE INDEX IF NOT EXISTS products_recent ON products(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS services_recent ON services(created_at DESC, id DESC);
