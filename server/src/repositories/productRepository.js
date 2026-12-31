import { LOW_STOCK } from '../utils/inventory.js'
import { ratingColumns } from './reviewStats.js'

// A real change in the last seven days, measured from the preceding
// published price. A crossed-out retail price alone never qualifies.
const previousPrice = `(SELECT amount FROM member_prices WHERE product_id=p.id ORDER BY id DESC LIMIT 1 OFFSET 1)`

function buildProductFilters(filters = {}) {
  const clauses = [`p.status = 'active'`, 'c.is_enabled = 1']
  const params = {}

  if (filters.categoryId) {
    clauses.push('p.category_id = @categoryId')
    params.categoryId = filters.categoryId
  }

  if (filters.keyword) {
    const terms = [...new Set(filters.keyword.split(/\s+/).filter(Boolean))]
    // Search only human-readable text. No wildcard or query-language expansion.
    terms.forEach((term, index) => {
      clauses.push(`(instr(search.body, lower(@term${index})) > 0 OR instr(lower(c.name), lower(@term${index})) > 0)`)
      params['term' + index] = term
    })
  }

  if (filters.minPrice != null) {
    clauses.push('COALESCE(p.member_price, p.price) >= @minPrice')
    params.minPrice = filters.minPrice
  }
  if (filters.maxPrice != null) {
    clauses.push('COALESCE(p.member_price, p.price) <= @maxPrice')
    params.maxPrice = filters.maxPrice
  }

  if (filters.drops) {
    clauses.push(`p.member_price < ${previousPrice} AND
      (SELECT observed_at FROM member_prices WHERE product_id=p.id ORDER BY id DESC LIMIT 1) >= datetime('now','-7 days')`)
  }
  if (filters.available) {
    clauses.push("p.stock > 0 AND p.stock_status <> 'soldOut'")
  }

  if (filters.petType) {
    clauses.push("(p.pet_type = @petType OR p.pet_type = 'all')")
    params.petType = filters.petType
  }

  const join = filters.keyword ? 'JOIN product_search search ON search.product_id=p.id' : ''
  return { clauses, params, join }
}

function buildAdminProductFilters(filters = {}) {
  const clauses = ['1 = 1']
  const params = {}

  if (filters.categoryId) {
    clauses.push('p.category_id = @categoryId')
    params.categoryId = filters.categoryId
  }

  if (filters.status) {
    clauses.push('p.status = @status')
    params.status = filters.status
  }

  if (filters.stock === 'waiting') {
    clauses.push('EXISTS (SELECT 1 FROM restock_watches w WHERE w.product_id=p.id)')
  } else if (filters.stock === 'low') {
    clauses.push("p.status='active' AND p.stock_status='inStock' AND p.stock BETWEEN 1 AND @low")
    params.low = LOW_STOCK
  } else if (filters.stock === 'soldOut') {
    clauses.push("p.status='active' AND (p.stock=0 OR p.stock_status='soldOut')")
  }
  if (filters.id) {
    clauses.push('p.id=@id')
    params.id = filters.id
  }
  if (filters.keyword) {
    clauses.push(`instr(lower(p.title || ' ' || p.id || ' ' || c.name || ' ' || COALESCE(p.subtitle,'')), lower(@term)) > 0`)
    params.term = filters.keyword
  }

  return { clauses, params }
}

// Only these fixed expressions are used for ordering. The id makes ties stable across pages.
const productSorts = new Map([
  ['popular', 'p.sold_count DESC, '],
  ['priceAsc', 'COALESCE(p.member_price, p.price) ASC, '],
  ['priceDesc', 'COALESCE(p.member_price, p.price) DESC, '],
  ['rating', 'display_rating DESC, verified_count DESC, p.review_count DESC, ']
])

// Typeahead needs neither totals nor product detail fields. Respect explicit
// ordering, and evaluate review aggregates only for the rating sort.
export function suggestProducts(db, filters) {
  const { clauses, params, join } = buildProductFilters(filters)
  const stats = filters.sort === 'rating' ? ', ' + ratingColumns('product', 'p') : ''
  const order = productSorts.get(filters.sort) || ''
  return db.prepare(`
    SELECT p.id, p.title, p.cover_url, p.member_price,
      CASE WHEN p.stock <= 0 THEN 'soldOut' ELSE p.stock_status END AS stock_status ${stats}
    FROM products p JOIN categories c ON c.id=p.category_id ${join}
    WHERE ${clauses.join(' AND ')}
    ORDER BY ${order}p.id ASC LIMIT 5
  `).all(params).map(({ id, title, cover_url, member_price, stock_status }) =>
    ({ id, title, cover_url, member_price, stock_status }))
}

export function listProducts(db, filters = {}, pagination = {}) {
  const { clauses, params, join } = buildProductFilters(filters)

  return db
    .prepare(
      `
        SELECT
          p.*, ${ratingColumns('product', 'p')},
          ${filters.drops ? previousPrice + ' - p.member_price AS price_drop,' : ''}
          c.slug AS category_slug
        FROM products p
        JOIN categories c ON c.id = p.category_id ${join}
        WHERE ${clauses.join(' AND ')}
        ORDER BY ${productSorts.get(filters.sort) || ''}p.id ASC
        LIMIT @limit OFFSET @offset
      `
    )
    .all({
      ...params,
      limit: pagination.limit,
      offset: pagination.offset
    })
}

// Scan in key order so sales or removals on earlier pages cannot shift the next page.
// The public preview only needs compact product records.
export function listVisualProducts(db, after, limit) {
  const { clauses } = buildProductFilters({ available: true })
  clauses.push("p.cover_url <> ''")
  const from = `FROM products p JOIN categories c ON c.id = p.category_id
    WHERE ${clauses.join(' AND ')}`
  const rows = db.prepare(`
    SELECT p.id, p.title, p.subtitle, p.pet_type, c.slug AS category_slug, p.cover_url,
      p.member_price, p.price, p.original_price, p.summary_json, p.tags_json, p.suitable_text
    ${from} AND p.id > ?
    ORDER BY p.id LIMIT ?
  `).all(after, limit + 1)
  return {
    rows: rows.slice(0, limit),
    total: after ? undefined : db.prepare('SELECT COUNT(*) ' + from).pluck().get(),
    next: rows.length > limit ? rows[limit - 1].id : null
  }
}

// One snapshot for the entire multimodal request, including variants and gallery photos.
export function listPhotoSearchProducts(db, limit) {
  const { clauses } = buildProductFilters()
  return db.prepare(`
    SELECT p.id, p.title, p.subtitle, p.pet_type, c.name AS category, p.cover_url,
      p.summary_json, p.tags_json, p.suitable_text, p.specs_json,
      (p.stock > 0 AND p.stock_status <> 'soldOut') AS available,
      (SELECT json_group_array(image_url ORDER BY sort_order, id)
       FROM product_images WHERE product_id = p.id) AS image_urls_json
    FROM products p JOIN categories c ON c.id = p.category_id
    WHERE ${clauses.join(' AND ')} ORDER BY p.id LIMIT ?
  `).all(limit)
}

export function countAdminProducts(db, filters) {
  const { clauses, params } = buildAdminProductFilters(filters)
  return db.prepare(`SELECT count(*) AS n FROM products p JOIN categories c ON c.id = p.category_id
    WHERE ${clauses.join(' AND ')}`).get(params).n
}

export function listAllProducts(db, filters, pagination) {
  const { clauses, params } = buildAdminProductFilters(filters)

  return db
    .prepare(
      `
        SELECT
          p.*,
          (SELECT COUNT(*) FROM restock_watches w WHERE w.product_id=p.id) AS waiting_count,
          c.slug AS category_slug,
          (SELECT json_group_array(image_url ORDER BY sort_order, id)
           FROM product_images WHERE product_id = p.id) AS image_urls_json
        FROM products p
        JOIN categories c ON c.id = p.category_id
        WHERE ${clauses.join(' AND ')}
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT @limit OFFSET @offset
      `
    )
    .all({ ...params, limit: pagination?.limit ?? -1, offset: pagination?.offset ?? 0 })
}

export function listActiveProductsForAi(db) {
  return db
    .prepare(
      `
        SELECT
          p.*,
          c.slug AS category_slug
        FROM products p
        JOIN categories c ON c.id = p.category_id
        WHERE p.status = 'active' AND c.is_enabled = 1
        ORDER BY p.id ASC
      `
    )
    .all()
}

export function listActiveProductsByIds(db, productIds = [], { discoverable = false } = {}) {
  const uniqueIds = [...new Set(productIds.filter(Boolean))]
  if (uniqueIds.length === 0) {
    return []
  }

  const placeholders = uniqueIds.map(() => '?').join(', ')
  return db
    .prepare(
      `
        SELECT
          p.*, ${ratingColumns('product', 'p')},
          c.slug AS category_slug
        FROM products p
        JOIN categories c ON c.id = p.category_id
        WHERE p.status = 'active' ${discoverable ? 'AND c.is_enabled = 1' : ''} AND p.id IN (${placeholders})
      `
    )
    .all(...uniqueIds)
}

// Count the entire matching set once, retaining sibling categories while
// narrowing the grid to one category. Pet compatibility comes from the item.
export function productFacets(db, filters) {
  const { clauses, params, join } = buildProductFilters({ ...filters, categoryId: '' })
  return db.prepare(`
    WITH matches AS (
      SELECT p.category_id, p.cover_url,
        COUNT(*) OVER (PARTITION BY p.category_id) AS count,
        ROW_NUMBER() OVER (
          PARTITION BY p.category_id
          ORDER BY (p.stock > 0 AND p.stock_status <> 'soldOut') DESC, p.sold_count DESC, p.id
        ) AS position
      FROM products p JOIN categories c ON c.id = p.category_id ${join}
      WHERE ${clauses.join(' AND ')}
    )
    SELECT c.id, c.slug, c.name, c.pet_type, COALESCE(NULLIF(m.cover_url,''), c.cover_url) AS cover_url, m.count
    FROM matches m JOIN categories c ON c.id = m.category_id
    WHERE m.position = 1
    ORDER BY c.sort_order, c.id
  `).all(params)
}

export function countProducts(db, filters = {}) {
  const { clauses, params, join } = buildProductFilters(filters)

  return db
    .prepare(
      `
        SELECT COUNT(*) AS count
        FROM products p
        JOIN categories c ON c.id = p.category_id ${join}
        WHERE ${clauses.join(' AND ')}
      `
    )
    .get(params).count
}

export function countActiveProductsByCategoryId(db, categoryId) {
  return db
    .prepare(
      `
        SELECT COUNT(*) AS count
        FROM products
        WHERE category_id = ? AND status = 'active'
      `
    )
    .get(categoryId).count
}

export function countProductsByCategoryId(db, categoryId) {
  return db.prepare('SELECT COUNT(*) AS count FROM products WHERE category_id = ?').get(categoryId).count
}

export function findProductById(db, productId) {
  return db
    .prepare(
      `
        SELECT
          p.*, ${ratingColumns('product', 'p')},
          c.slug AS category_slug
        FROM products p
        JOIN categories c ON c.id = p.category_id
        WHERE p.id = ? AND p.status = 'active'
        LIMIT 1
      `
    )
    .get(productId)
}

export function findAnyProductById(db, productId) {
  return db
    .prepare(
      `
        SELECT
          p.*,
          c.slug AS category_slug
        FROM products p
        JOIN categories c ON c.id = p.category_id
        WHERE p.id = ?
        LIMIT 1
      `
    )
    .get(productId)
}

export function createProduct(db, product) {
  db.prepare(
    `
      INSERT INTO products (
        id,
        category_id,
        title,
        subtitle,
        pet_type,
        price,
        member_price,
        original_price,
        stock,
        stock_status,
        badge,
        tags_json,
        specs_json,
        summary_json,
        suitable_text,
        cover_url,
        status,
        rating,
        review_count,
        sold_count,
        created_at,
        updated_at
      ) VALUES (
        @id,
        @category_id,
        @title,
        @subtitle,
        @pet_type,
        @price,
        @member_price,
        @original_price,
        @stock,
        @stock_status,
        @badge,
        @tags_json,
        @specs_json,
        @summary_json,
        @suitable_text,
        @cover_url,
        @status,
        @rating,
        @review_count,
        @sold_count,
        @created_at,
        @updated_at
      )
    `
  ).run(product)
}

export function updateProduct(db, product) {
  db.prepare(
    `
      UPDATE products
      SET
        revision = revision + 1,
        category_id = @category_id,
        title = @title,
        subtitle = @subtitle,
        pet_type = @pet_type,
        price = @price,
        member_price = @member_price,
        original_price = @original_price,
        stock = @stock,
        stock_status = @stock_status,
        badge = @badge,
        tags_json = @tags_json,
        specs_json = @specs_json,
        summary_json = @summary_json,
        suitable_text = @suitable_text,
        cover_url = @cover_url,
        status = @status,
        updated_at = @updated_at
      WHERE id = @id
    `
  ).run(product)
}

export function updateProductStatus(db, product) {
  db.prepare(
    `
      UPDATE products
      SET
        revision = revision + 1,
        status = @status,
        updated_at = @updated_at
      WHERE id = @id
    `
  ).run(product)
}

export function listProductImages(db, productId) {
  return db
    .prepare(
      `
        SELECT id, image_url, sort_order
        FROM product_images
        WHERE product_id = ?
        ORDER BY sort_order ASC, id ASC
      `
    )
    .all(productId)
}

export function replaceProductImages(db, productId, imageUrls) {
  db.prepare('DELETE FROM product_images WHERE product_id = ?').run(productId)

  const statement = db.prepare(
    `
      INSERT INTO product_images (id, product_id, image_url, sort_order)
      VALUES (@id, @product_id, @image_url, @sort_order)
    `
  )

  imageUrls.forEach((imageUrl, index) => {
    statement.run({
      id: `pi_${productId}_${String(index + 1).padStart(2, '0')}`,
      product_id: productId,
      image_url: imageUrl,
      sort_order: index + 1
    })
  })
}

// Retain customer selections and operational history. An initial stock entry
// by itself should not prevent staff from deleting an unused catalog entry.
export function hasProductHistory(db, productId) {
  return Boolean(db.prepare(`
    SELECT EXISTS(SELECT 1 FROM order_items WHERE product_id=@productId)
        OR EXISTS(SELECT 1 FROM cart_items WHERE product_id=@productId)
        OR EXISTS(SELECT 1 FROM favorites WHERE product_id=@productId)
        OR EXISTS(SELECT 1 FROM restock_watches WHERE product_id=@productId)
        OR EXISTS(SELECT 1 FROM price_watches WHERE product_id=@productId)
        OR EXISTS(SELECT 1 FROM stock_movements WHERE product_id=@productId AND kind <> 'initial')
        AS referenced
  `).get({ productId }).referenced)
}

export function deleteProduct(db, productId) {
  db.prepare('DELETE FROM products WHERE id = ?').run(productId)
}

export function updateProductInventory(db, product) {
  db.prepare(
    `
      UPDATE products
      SET
        revision = revision + 1,
        stock = @stock,
        stock_status = @stock_status,
        updated_at = @updated_at
      WHERE id = @id
    `
  ).run(product)
}
