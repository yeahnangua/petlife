import { ratingColumns } from './reviewStats.js'

function buildServiceFilters(filters = {}) {
  const clauses = [`status = 'active'`]
  const params = {}

  if (filters.petType) {
    clauses.push("(pet_type = @petType OR pet_type = 'all')")
    params.petType = filters.petType
  }

  if (filters.category) {
    clauses.push('category = @category')
    params.category = filters.category
  }
  if (filters.maxMinutes) {
    clauses.push('duration_minutes <= @maxMinutes')
    params.maxMinutes = filters.maxMinutes
  }
  if (filters.keyword) {
    clauses.push("instr(lower(title || ' ' || COALESCE(subtitle, '')), lower(@keyword)) > 0")
    params.keyword = filters.keyword
  }
  return { clauses, params }
}

function buildAdminServiceFilters(filters = {}) {
  const clauses = ['1 = 1']
  const params = {}

  if (filters.status) {
    clauses.push('status = @status')
    params.status = filters.status
  }

  if (filters.category) {
    clauses.push('category=@category')
    params.category = filters.category
  }
  if (filters.id) {
    clauses.push('id=@id')
    params.id = filters.id
  }
  if (filters.keyword) {
    clauses.push("instr(lower(title || ' ' || id || ' ' || COALESCE(subtitle,'')), lower(@term)) > 0")
    params.term = filters.keyword
  }

  return { clauses, params }
}

export function listServices(db, filters = {}, pagination = {}) {
  const { clauses, params } = buildServiceFilters(filters)
  const order = filters.sort === 'priceAsc' ? 'member_price ASC, id ASC'
    : filters.sort === 'duration' ? 'duration_minutes ASC, id ASC' : 'id ASC'

  return db
    .prepare(
      `
        SELECT *, ${ratingColumns('service', 'services')}
        FROM services
        WHERE ${clauses.join(' AND ')}
        ORDER BY ${order}
        LIMIT @limit OFFSET @offset
      `
    )
    .all({
      ...params,
      limit: pagination.limit,
      offset: pagination.offset
    })
}

export function countAdminServices(db, filters) {
  const { clauses, params } = buildAdminServiceFilters(filters)
  return db.prepare(`SELECT count(*) AS n FROM services
    WHERE ${clauses.join(' AND ')}`).get(params).n
}

export function listAllServices(db, filters, pagination) {
  const { clauses, params } = buildAdminServiceFilters(filters)

  return db
    .prepare(
      `
        SELECT *,
          (SELECT json_group_array(image_url ORDER BY sort_order, id)
           FROM service_images WHERE service_id = services.id) AS image_urls_json
        FROM services
        WHERE ${clauses.join(' AND ')}
        ORDER BY created_at DESC, id DESC
        LIMIT @limit OFFSET @offset
      `
    )
    .all({ ...params, limit: pagination?.limit ?? -1, offset: pagination?.offset ?? 0 })
}

export function countServices(db, filters = {}) {
  const { clauses, params } = buildServiceFilters(filters)

  return db
    .prepare(
      `
        SELECT COUNT(*) AS count
        FROM services
        WHERE ${clauses.join(' AND ')}
      `
    )
    .get(params).count
}

export function findActiveServiceById(db, serviceId) {
  return db
    .prepare(
      `
        SELECT *, ${ratingColumns('service', 'services')}
        FROM services
        WHERE id = ? AND status = 'active'
        LIMIT 1
      `
    )
    .get(serviceId)
}

export function findServiceById(db, serviceId) {
  return db
    .prepare(
      `
        SELECT *
        FROM services
        WHERE id = ?
        LIMIT 1
      `
    )
    .get(serviceId)
}

export function createService(db, service) {
  db.prepare(
    `
      INSERT INTO services (
        id,
        title,
        subtitle,
        category,
        pet_type,
        price,
        member_price,
        original_price,
        duration_minutes,
        badge,
        highlights_json,
        summary_json,
        notice_json,
        cover_url,
        status,
        rating,
        review_count,
        created_at,
        updated_at
      ) VALUES (
        @id,
        @title,
        @subtitle,
        @category,
        @pet_type,
        @price,
        @member_price,
        @original_price,
        @duration_minutes,
        @badge,
        @highlights_json,
        @summary_json,
        @notice_json,
        @cover_url,
        @status,
        @rating,
        @review_count,
        @created_at,
        @updated_at
      )
    `
  ).run(service)
}

export function updateService(db, service) {
  db.prepare(
    `
      UPDATE services
      SET
        title = @title,
        subtitle = @subtitle,
        category = @category,
        pet_type = @pet_type,
        price = @price,
        member_price = @member_price,
        original_price = @original_price,
        duration_minutes = @duration_minutes,
        badge = @badge,
        highlights_json = @highlights_json,
        summary_json = @summary_json,
        notice_json = @notice_json,
        cover_url = @cover_url,
        revision = revision + 1,
        status = @status,
        updated_at = @updated_at
      WHERE id = @id
    `
  ).run(service)
}

export function updateServiceStatus(db, service) {
  db.prepare(
    `
      UPDATE services
      SET
        revision = revision + 1,
        status = @status,
        updated_at = @updated_at
      WHERE id = @id
    `
  ).run(service)
}

export function listServiceImages(db, serviceId) {
  return db
    .prepare(
      `
        SELECT id, image_url, sort_order
        FROM service_images
        WHERE service_id = ?
        ORDER BY sort_order ASC, id ASC
      `
    )
    .all(serviceId)
}

export function replaceServiceImages(db, serviceId, imageUrls) {
  db.prepare('DELETE FROM service_images WHERE service_id = ?').run(serviceId)

  const statement = db.prepare(
    `
      INSERT INTO service_images (id, service_id, image_url, sort_order)
      VALUES (@id, @service_id, @image_url, @sort_order)
    `
  )

  imageUrls.forEach((imageUrl, index) => {
    statement.run({
      id: `si_${serviceId}_${String(index + 1).padStart(2, '0')}`,
      service_id: serviceId,
      image_url: imageUrl,
      sort_order: index + 1
    })
  })
}

export function deleteService(db, serviceId) {
  db.prepare('DELETE FROM service_images WHERE service_id = ?').run(serviceId)
  db.prepare('DELETE FROM services WHERE id = ?').run(serviceId)
}
