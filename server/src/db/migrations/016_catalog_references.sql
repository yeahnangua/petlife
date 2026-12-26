CREATE INDEX IF NOT EXISTS cart_by_product ON cart_items(product_id);
CREATE INDEX IF NOT EXISTS orders_by_product ON order_items(product_id);
CREATE INDEX IF NOT EXISTS bookings_by_service ON bookings(service_id);
