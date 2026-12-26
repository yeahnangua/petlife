export function listCartItemsByUserId(db, userId) {
  return db
    .prepare(
      `
        SELECT p.id, p.title, p.subtitle, p.category_id, c.slug AS category_slug, p.pet_type,
               p.price, p.member_price, p.original_price, p.stock, p.stock_status, p.badge,
               p.cover_url, p.status, p.specs_json, cart.id AS cart_id, cart.product_id, cart.spec_key,
               cart.spec_label, cart.quantity, cart.selected
        FROM cart_items cart
        JOIN products p ON cart.product_id = p.id
        JOIN categories c ON c.id = p.category_id
        WHERE cart.user_id = ?
        ORDER BY cart.created_at DESC, cart.id DESC
      `
    )
    .all(userId)
}

export function findCartItemById(db, userId, itemId) {
  return db
    .prepare(
      `
        SELECT *
        FROM cart_items
        WHERE user_id = ? AND id = ?
        LIMIT 1
      `
    )
    .get(userId, itemId)
}

export function findCartItemByProductAndSpec(db, userId, productId, specKey) {
  return db
    .prepare(
      `
        SELECT *
        FROM cart_items
        WHERE user_id = ? AND product_id = ? AND spec_key = ?
        LIMIT 1
      `
    )
    .get(userId, productId, specKey)
}

export function createCartItem(db, item) {
  db.prepare(
    `
      INSERT INTO cart_items (
        id,
        user_id,
        product_id,
        spec_key,
        spec_label,
        quantity,
        selected,
        created_at,
        updated_at
      ) VALUES (
        @id,
        @user_id,
        @product_id,
        @spec_key,
        @spec_label,
        @quantity,
        @selected,
        @created_at,
        @updated_at
      )
    `
  ).run(item)
}

export function updateCartItem(db, item) {
  db.prepare(
    `
      UPDATE cart_items
      SET
        quantity = @quantity,
        selected = @selected,
        updated_at = @updated_at
      WHERE id = @id AND user_id = @user_id
    `
  ).run(item)
}

export function deleteCartItem(db, userId, itemId) {
  db.prepare('DELETE FROM cart_items WHERE user_id = ? AND id = ?').run(userId, itemId)
}

export function deleteCartItemsByIds(db, userId, itemIds) {
  const statement = db.prepare('DELETE FROM cart_items WHERE user_id = ? AND id = ?')

  for (const itemId of itemIds) {
    statement.run(userId, itemId)
  }
}
