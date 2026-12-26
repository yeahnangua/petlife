export const LOW_STOCK = 10

export function isLowStock(product) {
  return product.status === 'active' && product.stock_status === 'inStock'
    && product.stock > 0 && product.stock <= LOW_STOCK
}
