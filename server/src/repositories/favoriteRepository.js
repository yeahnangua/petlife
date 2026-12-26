export function favoriteIds(db, userId) {
  return db.prepare(`SELECT f.product_id FROM favorites f JOIN products p ON p.id = f.product_id
    WHERE f.user_id = ? AND p.status = 'active' ORDER BY f.rowid DESC`).pluck().all(userId)
}

export function addFavorites(db, userId, ids) {
  const add = db.prepare(`INSERT OR IGNORE INTO favorites(user_id, product_id)
    SELECT ?, id FROM products WHERE id = ? AND status = 'active'`)
  for (const id of ids) add.run(userId, id)
}

export function removeFavorite(db, userId, id) {
  db.prepare('DELETE FROM favorites WHERE user_id = ? AND product_id = ?').run(userId, id)
}
