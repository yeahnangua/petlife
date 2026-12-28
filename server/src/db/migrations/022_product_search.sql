-- Flatten searchable values when an item changes. Category names stay in the
-- live JOIN so a rename never requires rewriting that category's products.
CREATE TABLE IF NOT EXISTS product_search (
  product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  body TEXT NOT NULL
) WITHOUT ROWID;

CREATE VIEW IF NOT EXISTS product_search_source AS
SELECT p.id, lower(
  p.title || ' ' || p.subtitle || ' ' || p.suitable_text || ' ' ||
  COALESCE((SELECT group_concat(atom, ' ') FROM json_tree(CASE WHEN json_valid(p.tags_json) THEN p.tags_json ELSE '[]' END) WHERE type='text'), '') || ' ' ||
  COALESCE((SELECT group_concat(atom, ' ') FROM json_tree(CASE WHEN json_valid(p.specs_json) THEN p.specs_json ELSE '[]' END) WHERE type='text'), '')
) AS body FROM products p;

INSERT INTO product_search(product_id,body)
SELECT id,body FROM product_search_source s
WHERE NOT EXISTS (SELECT 1 FROM product_search WHERE product_id=s.id);

CREATE TRIGGER IF NOT EXISTS product_search_insert AFTER INSERT ON products
BEGIN
  INSERT INTO product_search(product_id,body) SELECT id,body FROM product_search_source WHERE id=NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS product_search_edit
AFTER UPDATE OF title,subtitle,suitable_text,tags_json,specs_json ON products
BEGIN
  UPDATE product_search SET body=(SELECT body FROM product_search_source WHERE id=NEW.id)
    WHERE product_id=NEW.id;
END;
