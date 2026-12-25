// Preserve uploaded catalog photography. Only the original demo assets have local replacements.
const products = new Set([
  'cat-food', 'cat-snack', 'cat-litter', 'cat-wand', 'dog-food', 'dog-chew',
  'shampoo', 'carrier', 'cat-fish-toy', 'supplement', 'dog-treat', 'fountain', 'harness', 'deodorizer'
])
const services = new Map([
  ['1516734212186-a967f81ad0d7', 'bath'],
  ['1541364983171-a8ba01e95cfc', 'beauty'],
  ['1548199973-03cce0bbc87b', 'health'],
  ['1601758228041-f3b2795255f1', 'boarding']
])

export function catalogImage(url) {
  if (typeof url !== 'string') return url
  const name = url.match(/^\/images\/products\/([a-z-]+)\.svg$/)?.[1]
  if (products.has(name)) return `/images/products/${name}.webp`
  const photo = url.match(/^https:\/\/images\.unsplash\.com\/photo-([a-z0-9-]+)\?auto=format&fit=crop&w=800&q=70$/)?.[1]
  if (services.has(photo)) return `/images/services/${services.get(photo)}.webp`
  return url
}
