// Public catalog only. Keep imported historic totals intact, and switch
// to verified scores as soon as a listing has published reviews.
export function ratingColumns(kind, alias) {
  const scope = `FROM reviews WHERE ${kind}_id = ${alias}.id AND status = 'published'`
  return `COALESCE((SELECT ROUND(AVG(stars),1) ${scope}), ${alias}.rating) AS display_rating,
          (SELECT COUNT(*) ${scope}) AS verified_count`
}
