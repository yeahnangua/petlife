let mobileNetModelPromise = null
const productEmbeddingCache = new Map()
const mobileNetModelUrl = '/assets/mobilenet-v2/model.json.bin'

const petKeywordMap = {
  cat: ['cat', 'kitten', 'feline', 'tabby', 'persian', 'siamese', 'egyptian'],
  dog: ['dog', 'puppy', 'canine', 'retriever', 'labrador', 'terrier', 'poodle', 'husky', 'beagle']
}

const categoryKeywordMap = {
  food: ['food', 'kibble', 'package', 'packet', 'pouch', 'carton', 'bag', 'sack', 'box', 'can', 'tin', 'bowl'],
  snack: ['snack', 'treat', 'meat', 'jerky'],
  litter: ['litter', 'sand', 'tray'],
  toy: ['toy', 'ball', 'rubber', 'stick', 'teddy', 'frisbee'],
  clean: ['shampoo', 'soap', 'lotion', 'spray', 'bottle'],
  travel: ['backpack', 'carrier', 'crate', 'bag', 'harness'],
  care: ['supplement', 'medicine', 'tube', 'health'],
  home: ['fountain', 'water', 'bowl', 'dispenser']
}

const categoryDisplayLabelMap = {
  snack: '宠物零食',
  litter: '猫砂',
  toy: '宠物玩具',
  clean: '洗护用品',
  travel: '出行用品',
  care: '营养保健',
  home: '居家用品'
}

const foodPackageKeywords = ['package', 'packet', 'pouch', 'carton', 'bag', 'sack', 'box', 'can', 'tin']

function unique(values) {
  return [...new Set(values.filter(Boolean))]
}

function normalizeLabel(className = '') {
  const words = String(className)
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

  return unique(words).join(' ')
}

function tokenize(labels = []) {
  return unique(
    labels.flatMap((label) =>
      String(label)
        .toLowerCase()
        .match(/[a-z0-9\u4e00-\u9fa5]+/g) || []
    )
  )
}

function inferPetType(keywords = []) {
  if (keywords.some((keyword) => petKeywordMap.dog.includes(keyword))) return 'dog'
  if (keywords.some((keyword) => petKeywordMap.cat.includes(keyword))) return 'cat'
  return ''
}

function inferCategoryHints(keywords = []) {
  return Object.entries(categoryKeywordMap)
    .filter(([, categoryKeywords]) => keywords.some((keyword) => categoryKeywords.includes(keyword)))
    .map(([category]) => category)
}

function inferDisplayLabels({ keywords = [], petType = '', categoryHints = [] } = {}) {
  const petFoodLabel = categoryHints.includes('food')
    ? petType === 'dog' ? '狗粮' : petType === 'cat' ? '猫粮' : '宠物主粮'
    : ''
  const packageLabel = categoryHints.includes('food') && keywords.some((keyword) => foodPackageKeywords.includes(keyword))
    ? '主粮包装'
    : ''
  const categoryLabels = categoryHints.map((category) => categoryDisplayLabelMap[category])

  return unique([petFoodLabel, packageLabel, ...categoryLabels])
}

export function normalizeRecognitionPredictions(predictions = []) {
  const normalizedPredictions = predictions.map((prediction) => ({
    label: normalizeLabel(prediction.className || prediction.label),
    score: Number(prediction.probability ?? prediction.score ?? 0)
  }))

  const labels = unique(normalizedPredictions.map((prediction) => prediction.label))
  const keywords = tokenize(labels)
  const petType = inferPetType(keywords)
  const categoryHints = inferCategoryHints(keywords)

  return {
    source: 'mobilenet',
    predictions: normalizedPredictions,
    labels,
    keywords,
    petType,
    categoryHints,
    displayLabels: inferDisplayLabels({ keywords, petType, categoryHints })
  }
}

export async function loadMobileNetModel() {
  if (!mobileNetModelPromise) {
    mobileNetModelPromise = Promise.all([
      import('@tensorflow/tfjs'),
      import('@tensorflow-models/mobilenet')
    ]).then(([, mobilenet]) => mobilenet.load({
      version: 2,
      alpha: 1,
      modelUrl: mobileNetModelUrl,
      inputRange: [0, 1]
    })).catch((error) => {
      mobileNetModelPromise = null
      throw error
    })
  }

  return mobileNetModelPromise
}

export async function extractImageEmbedding(imageElement, { model, modelLoader = loadMobileNetModel } = {}) {
  const resolvedModel = model || (await modelLoader())
  const embeddingTensor = resolvedModel.infer(imageElement, true)

  try {
    return Array.from(await embeddingTensor.data())
  } finally {
    embeddingTensor.dispose?.()
  }
}

export function cosineSimilarity(left = [], right = []) {
  const length = Math.min(left.length, right.length)
  if (!length) return 0

  let dot = 0
  let leftNorm = 0
  let rightNorm = 0

  for (let index = 0; index < length; index += 1) {
    dot += left[index] * right[index]
    leftNorm += left[index] * left[index]
    rightNorm += right[index] * right[index]
  }

  if (!leftNorm || !rightNorm) return 0

  const similarity = dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm))
  return Math.min(1, Math.max(-1, similarity))
}

export function loadImageElement(src, { signal } = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    const image = new Image()
    image.crossOrigin = 'anonymous'
    const abort = () => finish(signal.reason)
    const timer = setTimeout(() => finish(new Error('商品图片加载超时')), 10000)
    function finish(error) {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      image.onload = image.onerror = null
      if (error) {
        image.removeAttribute('src')
        reject(error)
      } else resolve(image)
    }
    signal?.addEventListener('abort', abort, { once: true })
    image.onload = () => finish()
    image.onerror = () => finish(new Error('商品图片加载失败'))
    image.src = src
  })
}

async function getProductImageEmbedding(imageUrl, { model, imageLoader, signal, pending }) {
  const cached = productEmbeddingCache.get(imageUrl)
  if (cached) return cached
  // Only share in-flight work inside this search. Cancelling a previous search
  // must never reject the same image in a new one.
  if (!pending.has(imageUrl)) {
    pending.set(imageUrl, imageLoader(imageUrl, { signal })
      .then(image => {
        signal?.throwIfAborted()
        return extractImageEmbedding(image, { model })
      })
      .then(vector => {
        signal?.throwIfAborted()
        if (productEmbeddingCache.size >= 180) {
          productEmbeddingCache.delete(productEmbeddingCache.keys().next().value)
        }
        productEmbeddingCache.set(imageUrl, vector)
        return vector
      }).finally(() => pending.delete(imageUrl)))
  }
  return pending.get(imageUrl)
}

export async function buildProductImageSimilarities(
  products = [],
  queryEmbedding = [],
  { modelLoader = loadMobileNetModel, imageLoader = loadImageElement, cancelled = () => false, signal, onProgress } = {}
) {
  if (!queryEmbedding.length || signal?.aborted || cancelled()) return {}

  const model = await modelLoader()
  const entries = []
  // A full page of simultaneous tensor allocations can exhaust mobile GPU memory.
  let cursor = 0
  let completed = 0
  const pending = new Map()
  async function compareNext() {
    while (cursor < products.length && !signal?.aborted && !cancelled()) {
      const product = products[cursor++]
      const imageUrl = product.cover || product.image || product.imageUrl
      try {
        if (!product.id || !imageUrl || product.stockStatus === 'soldOut' || product.stock === 0) continue
        const vector = await getProductImageEmbedding(imageUrl, { model, imageLoader, signal, pending })
        const similarity = Math.max(0, cosineSimilarity(queryEmbedding, vector))
        entries.push([product.id, Math.round(similarity * 100)])
      } catch { /* Keep other catalog photos searchable. */ }
      finally {
        if (!signal?.aborted && !cancelled()) onProgress?.(++completed)
      }
    }
  }
  await Promise.all([compareNext(), compareNext()])
  return Object.fromEntries(entries)
}

export async function recognizeImageElement(imageElement, { modelLoader = loadMobileNetModel, topK = 10 } = {}) {
  if (!imageElement) {
    throw new Error('请先选择一张图片')
  }

  const model = await modelLoader()
  const [predictions, embedding] = await Promise.all([
    model.classify(imageElement, topK),
    extractImageEmbedding(imageElement, { model })
  ])

  return {
    ...normalizeRecognitionPredictions(predictions),
    embedding
  }
}
