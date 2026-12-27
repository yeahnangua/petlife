export function listPetsByUserId(db, userId, archived = false) {
  return db
    .prepare(
      `
        SELECT *
        FROM pets
        WHERE user_id = ? AND archived = ?
        ORDER BY created_at DESC, id DESC
      `
    )
    .all(userId, Number(archived))
}

export function findPetById(db, userId, petId, archived = false) {
  return db
    .prepare(
      `
        SELECT *
        FROM pets
        WHERE user_id = ? AND id = ? AND archived = ?
        LIMIT 1
      `
    )
    .get(userId, petId, Number(archived))
}

export function createPet(db, pet) {
  db.prepare(
    `
      INSERT INTO pets (
        id,
        user_id,
        name,
        type,
        breed,
        gender,
        birthday,
        weight,
        neutered,
        allergies_json,
        preferences_json,
        avatar_url,
        color,
        created_at,
        updated_at
      ) VALUES (
        @id,
        @user_id,
        @name,
        @type,
        @breed,
        @gender,
        @birthday,
        @weight,
        @neutered,
        @allergies_json,
        @preferences_json,
        @avatar_url,
        @color,
        @created_at,
        @updated_at
      )
    `
  ).run(pet)
}

export function updatePet(db, pet) {
  db.prepare(
    `
      UPDATE pets
      SET
        revision = revision + 1,
        name = @name,
        type = @type,
        breed = @breed,
        gender = @gender,
        birthday = @birthday,
        weight = @weight,
        neutered = @neutered,
        allergies_json = @allergies_json,
        preferences_json = @preferences_json,
        avatar_url = @avatar_url,
        color = @color,
        updated_at = @updated_at
      WHERE id = @id AND user_id = @user_id
    `
  ).run(pet)
}

export function deletePet(db, userId, petId) {
  db.prepare('DELETE FROM pets WHERE user_id = ? AND id = ?').run(userId, petId)
}

export function saveWeight(db, petId, date, weight, setCurrent = false) {
  db.prepare(`
    INSERT INTO pet_weights(pet_id, measured_on, weight) VALUES (?, ?, ?)
    ON CONFLICT(pet_id, measured_on) DO UPDATE SET weight=excluded.weight
  `).run(petId, date, weight)
  if (setCurrent) db.prepare('UPDATE pets SET weight_date=? WHERE id=?').run(date, petId)
}

export function petActivity(db, userId, petId, before = '9999-12-31') {
  const weights = db.prepare(`
    SELECT measured_on, weight FROM pet_weights WHERE pet_id=? AND measured_on < ? ORDER BY measured_on DESC LIMIT 13
  `).all(petId, before)
  const counts = db.prepare(`
    SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE status='pendingService') AS pending
    FROM bookings WHERE user_id=? AND pet_id=?
  `).get(userId, petId)
  counts.care = db.prepare('SELECT COUNT(*) FROM care_plans WHERE pet_id=?').pluck().get(petId)
  const visits = db.prepare(`
    SELECT id, booking_date, service_title_snapshot, status_label, time_slot_label_snapshot
    FROM bookings WHERE user_id=? AND pet_id=? AND status IN ('pendingService','completed')
    ORDER BY status='pendingService' DESC,
      CASE WHEN status='pendingService' THEN booking_date || start_snapshot END ASC,
      booking_date DESC, start_snapshot DESC, id
    LIMIT 3
  `).all(userId, petId)
  return { weights: weights.slice(0, 12), hasMore: weights.length > 12, counts, visits }
}

export function preferredPet(db, userId) {
  return db.prepare(`SELECT p.id, p.type FROM pet_preferences f
    JOIN pets p ON p.id=f.pet_id AND p.user_id=f.user_id
    WHERE f.user_id=? AND p.archived=0`).get(userId) ?? null
}
