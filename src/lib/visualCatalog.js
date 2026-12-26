import { buildProductImageSimilarities } from './imageRecognition'
import { rankVisualSearchMatches } from './visualSearch'

export const SHORTLIST_SIZE = 24

// Retain a bounded shortlist for local matching. When the shopper requests
// vision assistance the second opinion may change the species or category,
// so keep the compact candidates until the optional response arrives.
export async function scanVisualCatalog({ getPage, signal, recognition, petType, vision, progress }) {
  let products = []
  let imageSimilarities = Object.create(null)
  let after
  let total = 0
  let done = 0
  const cancelled = () => signal.aborted
  do {
    signal.throwIfAborted()
    const page = await getPage({ after, signal })
    signal.throwIfAborted()
    if (!after) total = page.total
    if (page.next && (!page.list.length || page.next === after || page.next !== page.list.at(-1).id)) {
      throw new Error('商品目录发生变化，请重新搜索')
    }
    const report = count => {
      if (!cancelled()) progress({ done: done + count, total: Math.max(total, done + page.list.length) })
    }
    report(0)
    const scores = await buildProductImageSimilarities(page.list, recognition.embedding || [], {
      signal, cancelled, onProgress: report
    })
    signal.throwIfAborted()
    report(page.list.length)
    done += page.list.length
    products.push(...page.list)
    Object.assign(imageSimilarities, scores)
    if (!vision && products.length > SHORTLIST_SIZE) {
      const top = rankVisualSearchMatches({ products, recognition, petType, imageSimilarities, limit: SHORTLIST_SIZE })
      products = top.map(match => match.product)
      imageSimilarities = Object.create(null)
      for (const match of top) {
        if (match.imageSimilarity !== null) imageSimilarities[match.product.id] = match.imageSimilarity
      }
    }
    after = page.next
  } while (after)
  return { products, imageSimilarities }
}
