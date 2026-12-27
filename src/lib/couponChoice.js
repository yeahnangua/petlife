export function couponValue(coupon, subtotal) {
  return Math.min(subtotal, coupon?.amount ?? 0)
}

// Face value can exceed the basket. For equal effective savings use a ticket
// expiring sooner, then the smaller face value, leaving the larger one for later.
export function bestSaving(rows, subtotal) {
  return rows.reduce((best, row) => {
    if (row.minOrderAmount > subtotal || !row.amount || !subtotal) return best
    const difference = couponValue(row, subtotal) - couponValue(best, subtotal)
    if (difference) return difference > 0 ? row : best
    const expiry = row.validTo || '9999'
    const otherExpiry = best?.validTo || '9999'
    return expiry < otherExpiry || (expiry === otherExpiry && row.amount < best.amount) ? row : best
  }, null)
}

export function betterOffer(offers, target, subtotal, owned) {
  const offer = bestSaving(offers.filter(row => [target, 'universal'].includes(row.targetType)), subtotal)
  return couponValue(offer, subtotal) > couponValue(owned, subtotal) ? offer : null
}

export function nextThreshold(rows, subtotal, best) {
  return rows.filter(row => row.minOrderAmount > subtotal && couponValue(row, row.minOrderAmount) > couponValue(best, subtotal))
    .sort((a, b) => a.minOrderAmount - b.minOrderAmount || b.amount - a.amount)[0]
}
