// Old rows received zero defaults during migration. The historic amount is
// authoritative when there was no stored breakdown. Never invent shipping fees.
export function pricingSnapshot(row) {
  const original = row.total_amount ?? row.service_price_snapshot ?? 0
  const subtotal = row.subtotal_amount ?? 0
  const payable = row.payable_amount ?? 0
  const discount = row.discount_amount ?? 0
  if (!subtotal && !payable && !discount && original > 0) {
    return { subtotal_amount: original, discount_amount: 0, payable_amount: original }
  }
  return { subtotal_amount: subtotal, discount_amount: discount, payable_amount: payable }
}
