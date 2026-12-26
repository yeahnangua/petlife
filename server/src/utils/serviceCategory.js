export const serviceCategories = ['bath', 'beauty', 'health', 'boarding']

// Preserve the storefront's former classification when migrating uncategorized records.
export function legacyCategory({ title, subtitle, highlights }) {
  const text = [title, subtitle, ...highlights].join(' ')
  if (/洗护|洗浴/.test(title)) return 'bath'
  if (/寄养|日托/.test(text)) return 'boarding'
  if (/美容|造型/.test(text)) return 'beauty'
  if (/护理|驱虫|体检|健康/.test(text)) return 'health'
  return 'bath'
}
