/**
 * 视觉搜索工具函数
 * 提供商品相似度排序和图搜历史管理。
 */

const HISTORY_LIMIT = 20
const DEFAULT_SIMILARITY_WEIGHTS = {
  image: 0.4,
  ai: 0.6
}

const categoryLabelMap = {
  food: '主粮',
  snack: '零食',
  litter: '猫砂',
  toy: '玩具',
  clean: '洗护',
  travel: '出行',
  care: '保健',
  home: '居家'
}

const importantRecognitionTerms = [
  '猫粮',
  '狗粮',
  '犬粮',
  '毛绒',
  '鱼',
  '乌龟',
  '除味',
  '除臭',
  '喷雾',
  '沐浴露',
  '鸡肉',
  '鱼油',
  '冻干',
  '零食',
  '猫砂',
  '饮水机',
  '胸背带',
  '牵引'
]

const genericRecognitionTerms = new Set(['宠物', '商品', '用品', '包装', '主粮', '干粮', '颗粒', '食品', '玩具'])

function productPetLabel(product) {
  if (product?.petType === 'dog') return '狗狗'
  if (product?.petType === 'all') return '猫犬通用'
  return '猫咪'
}

function unique(values) {
  return [...new Set(values.filter(Boolean))]
}

function resolveWeights(weights = {}) {
  const image = Number.isFinite(Number(weights.image)) ? Number(weights.image) : DEFAULT_SIMILARITY_WEIGHTS.image
  const ai = Number.isFinite(Number(weights.ai)) ? Number(weights.ai) : DEFAULT_SIMILARITY_WEIGHTS.ai
  const total = image + ai

  if (total <= 0) return DEFAULT_SIMILARITY_WEIGHTS

  return {
    image: image / total,
    ai: ai / total
  }
}

function resolveSimilarity(values = {}, productId) {
  const value = values[productId]
  if (!Number.isFinite(Number(value))) return null
  return Math.max(0, Math.min(100, Number(value)))
}

function combineSimilarity({ imageSimilarity, aiSimilarity, recognitionSimilarity, weights }) {
  const visualSimilarity = recognitionSimilarity === null
    ? imageSimilarity
    : Math.max(imageSimilarity ?? 0, recognitionSimilarity)

  if (aiSimilarity !== null && visualSimilarity !== null) {
    return Math.round((aiSimilarity * weights.ai) + (visualSimilarity * weights.image))
  }

  if (aiSimilarity !== null) return aiSimilarity
  if (visualSimilarity !== null) return visualSimilarity
  return 0
}

function buildScoreReason({ aiSimilarity, imageSimilarity, recognitionSimilarity }) {
  const parts = []

  if (aiSimilarity !== null) {
    parts.push(`AI ${aiSimilarity}%`)
  }

  if (recognitionSimilarity !== null) {
    parts.push(`识别 ${recognitionSimilarity}%`)
  }

  if (imageSimilarity !== null) {
    parts.push(`图片 ${imageSimilarity}%`)
  }

  return parts.length ? parts.join(' · ') : '相似度待评估'
}

function normalizeSearchText(value) {
  return String(value || '')
    .toLowerCase()
    .replaceAll('除臭', '除味')
    .replaceAll('犬', '狗')
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '')
}

function getRecognitionTerms(recognition = {}) {
  const values = [
    ...(recognition.displayLabels || []),
    ...(recognition.labels || []),
    ...(recognition.keywords || [])
  ]
  const normalizedValues = values.map(normalizeSearchText)
  const importantTerms = importantRecognitionTerms
    .map(normalizeSearchText)
    .filter((term) => normalizedValues.some((value) => value.includes(term)))

  return unique([...normalizedValues, ...importantTerms])
    .filter((term) => term.length >= 2)
}

function isPetTypeCompatible(productPetType, activePetType) {
  return !activePetType || activePetType === 'all' || productPetType === 'all' || productPetType === activePetType
}

function getProductSearchText(product) {
  return normalizeSearchText([
    product.title,
    product.subtitle,
    ...(product.tags || []),
    ...(product.summary || []),
    product.suitable,
    categoryLabelMap[product.category],
    productPetLabel(product)
  ].filter(Boolean).join(' '))
}

function buildRecognitionSimilarity({ product, recognition, activePetType, categoryHints }) {
  const categoryMatch = categoryHints.includes(product.category)
  const text = getProductSearchText(product)
  const textMatchCount = getRecognitionTerms(recognition)
    .filter((term) => !genericRecognitionTerms.has(term))
    .filter((term) => text.includes(term)).length

  if (!categoryMatch && !textMatchCount) return null

  const score = (
    (isPetTypeCompatible(product.petType, activePetType) ? 25 : 0) +
    (categoryMatch ? 55 : 0) +
    (!categoryMatch && textMatchCount ? 50 : 0) +
    Math.min(15, textMatchCount * 15)
  )

  return Math.min(95, Math.max(0, score))
}

export function rankVisualSearchMatches({
  products = [],
  petType = 'cat',
  recognition = {},
  imageSimilarities = {},
  aiSimilarities = {},
  weights = DEFAULT_SIMILARITY_WEIGHTS,
  limit = 6
} = {}) {
  const activePetType = recognition.petType || petType
  const recognitionLabels = recognition.displayLabels?.length ? recognition.displayLabels : []
  const resolvedWeights = resolveWeights(weights)
  const categoryHints = Array.isArray(recognition.categoryHints) ? recognition.categoryHints : []
  const petMatches = products
    .filter((product) => product.stockStatus !== 'soldOut' && product.stock !== 0)
    .filter((product) => isPetTypeCompatible(product.petType, activePetType))
  const hasAiSimilarities = Object.keys(aiSimilarities).length > 0
  const categoryMatches = categoryHints.length && !hasAiSimilarities
    ? petMatches.filter((product) => categoryHints.includes(product.category))
    : []
  const categoryMatchIds = new Set(categoryMatches.map((product) => product.id))
  const candidateProducts = categoryMatches.length
    ? [...categoryMatches, ...petMatches.filter((product) => !categoryMatchIds.has(product.id))]
    : petMatches

  return candidateProducts
    .map((product) => {
      const imageSimilarity = resolveSimilarity(imageSimilarities, product.id)
      const aiSimilarity = resolveSimilarity(aiSimilarities, product.id)
      const recognitionSimilarity = buildRecognitionSimilarity({ product, recognition, activePetType, categoryHints })
      const similarity = combineSimilarity({ imageSimilarity, aiSimilarity, recognitionSimilarity, weights: resolvedWeights })
      const label = categoryLabelMap[product.category] || '商品'
      const labels = unique([...recognitionLabels, productPetLabel(product), label]).slice(0, 5)
      const reasonPrefix = recognitionLabels.length || aiSimilarity !== null ? 'AI识别' : productPetLabel(product)
      const scoreReason = buildScoreReason({ aiSimilarity, imageSimilarity, recognitionSimilarity })

      return {
        product,
        similarity,
        imageSimilarity,
        aiSimilarity,
        recognitionSimilarity,
        isCategoryMatch: categoryMatchIds.has(product.id),
        labels,
        reason: `${reasonPrefix} · ${scoreReason} · 相似度 ${similarity}%`
      }
    })
    .sort((left, right) => {
      // An identical cover is stronger evidence than a broad packaging hint.
      const exact = Number(right.imageSimilarity === 100) - Number(left.imageSimilarity === 100)
      if (exact) return exact
      if (!hasAiSimilarities && left.isCategoryMatch !== right.isCategoryMatch) {
        return left.isCategoryMatch ? -1 : 1
      }

      return right.similarity - left.similarity
    })
    .slice(0, limit)
}

function resolveHistoryProduct(match) {
  return match?.product || match
}

export function createVisualSearchRecord({
  id = `vs-${Date.now()}`,
  imageUrl = '',
  labels = [],
  matches = [],
  searchedAt = new Date().toISOString(),
  favorite = false
} = {}) {
  const firstProduct = resolveHistoryProduct(matches[0])

  return {
    id,
    thumbUrl: imageUrl,
    labels,
    searchedAt,
    resultCount: matches.length,
    topProductId: firstProduct?.id || '',
    topProductTitle: firstProduct?.title || firstProduct?.name || '',
    favorite
  }
}

export function upsertVisualSearchHistory(history = [], payload = {}, limit = HISTORY_LIMIT) {
  const record = createVisualSearchRecord(payload)
  const existing = history.find(item => item.id === record.id)
  if (existing && payload.favorite == null) record.favorite = existing.favorite
  const withoutDuplicate = history.filter((item) => item.id !== record.id)

  return [record, ...withoutDuplicate].slice(0, limit)
}

export function toggleVisualSearchFavorite(history = [], id) {
  return history.map((item) => (
    item.id === id
      ? { ...item, favorite: !item.favorite }
      : item
  ))
}

export function removeVisualSearchRecord(history = [], id) {
  return history.filter((item) => item.id !== id)
}

export function loadVisualSearchHistory(storage, key = 'petlifeVisualSearchHistory') {
  try {
    const parsed = JSON.parse((storage ?? localStorage).getItem(key) || '[]')
    return Array.isArray(parsed) ? parsed.filter(item =>
      typeof item?.id === 'string' && Array.isArray(item.labels) &&
      item.labels.every(label => typeof label === 'string') && typeof item.thumbUrl === 'string' &&
      /^(?:data:image\/(?:png|jpe?g|webp);base64,|\/(?:images|uploads)\/)/i.test(item.thumbUrl)
    ).slice(0, HISTORY_LIMIT) : []
  } catch {
    return []
  }
}

export function saveVisualSearchHistory(history = [], storage, key = 'petlifeVisualSearchHistory') {
  try {
    const store = storage ?? localStorage
    if (history.length) store.setItem(key, JSON.stringify(history.slice(0, HISTORY_LIMIT)))
    else store.removeItem(key)
    return true
  } catch {
    return false
  }
}

/**
 * 压缩图片
 * @param {File} file - 原始图片文件
 * @param {number} maxSize - 最大文件大小（字节）
 * @param {number} quality - 压缩质量 0-1
 * @returns {Promise<Blob>} 压缩后的图片
 */
export async function compressImage(file, maxSize = 2 * 1024 * 1024, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = (e) => {
      const img = new Image()
      img.src = e.target.result
      img.onload = () => {
        const canvas = document.createElement('canvas')
        let width = img.width
        let height = img.height

        // 如果图片尺寸过大，等比例缩小
        const maxDimension = 1920
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = (height / width) * maxDimension
            width = maxDimension
          } else {
            width = (width / height) * maxDimension
            height = maxDimension
          }
        }

        canvas.width = width
        canvas.height = height

        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)

        canvas.toBlob(
          (blob) => {
            if (blob.size <= maxSize) {
              resolve(blob)
            } else {
              // 如果还是太大，降低质量
              const newQuality = Math.max(0.1, quality - 0.1)
              compressImage(file, maxSize, newQuality).then(resolve).catch(reject)
            }
          },
          'image/jpeg',
          quality
        )
      }
      img.onerror = reject
    }
    reader.onerror = reject
  })
}

/**
 * 获取图片主色调
 * @param {string} imageUrl - 图片 URL
 * @returns {Promise<string>} RGB 颜色值
 */
export async function getImageDominantColor(imageUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'Anonymous'
    img.src = imageUrl

    img.onload = () => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')

      // 缩小图片尺寸以提高性能
      const size = 50
      canvas.width = size
      canvas.height = size

      ctx.drawImage(img, 0, 0, size, size)
      const imageData = ctx.getImageData(0, 0, size, size).data

      let r = 0,
        g = 0,
        b = 0
      const pixelCount = imageData.length / 4

      for (let i = 0; i < imageData.length; i += 4) {
        r += imageData[i]
        g += imageData[i + 1]
        b += imageData[i + 2]
      }

      r = Math.round(r / pixelCount)
      g = Math.round(g / pixelCount)
      b = Math.round(b / pixelCount)

      resolve(`rgb(${r}, ${g}, ${b})`)
    }

    img.onerror = reject
  })
}

/**
 * 检测图片是否模糊
 * @param {string} imageUrl - 图片 URL
 * @returns {Promise<boolean>} 是否模糊
 */
export async function detectImageBlur(imageUrl) {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'Anonymous'
    img.src = imageUrl

    img.onload = () => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')

      const size = 100
      canvas.width = size
      canvas.height = size

      ctx.drawImage(img, 0, 0, size, size)
      const imageData = ctx.getImageData(0, 0, size, size).data

      // 简单的模糊检测：计算相邻像素的差异
      let edgeCount = 0
      const threshold = 30

      for (let i = 0; i < imageData.length - 4; i += 4) {
        const diff = Math.abs(imageData[i] - imageData[i + 4])
        if (diff > threshold) {
          edgeCount++
        }
      }

      // 边缘数量少说明图片可能模糊
      const isBlur = edgeCount < size * size * 0.1
      resolve(isBlur)
    }

    img.onerror = () => resolve(false)
  })
}

/**
 * 格式化文件大小
 * @param {number} bytes - 字节数
 * @returns {string} 格式化后的大小
 */
export function formatFileSize(bytes) {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`
}

/**
 * 验证图片文件
 * @param {File} file - 图片文件
 * @param {Object} options - 验证选项
 * @returns {Object} 验证结果
 */
export function validateImageFile(file, options = {}) {
  const {
    maxSize = 5 * 1024 * 1024, // 默认 5MB
    allowedTypes = ['image/jpeg', 'image/png', 'image/jpg', 'image/webp'],
    minWidth = 100,
    minHeight = 100
  } = options

  // 检查文件类型
  if (!allowedTypes.includes(file.type)) {
    return {
      valid: false,
      error: '不支持的图片格式，请选择 JPG、PNG 或 WebP 格式'
    }
  }

  // 检查文件大小
  if (file.size > maxSize) {
    return {
      valid: false,
      error: `图片大小不能超过 ${formatFileSize(maxSize)}`
    }
  }

  // 检查图片尺寸（需要异步）
  return new Promise((resolve) => {
    const img = new Image()
    img.src = URL.createObjectURL(file)

    img.onload = () => {
      URL.revokeObjectURL(img.src)

      if (img.width < minWidth || img.height < minHeight) {
        resolve({
          valid: false,
          error: `图片尺寸至少为 ${minWidth}x${minHeight}px`
        })
      } else {
        resolve({
          valid: true,
          width: img.width,
          height: img.height
        })
      }
    }

    img.onerror = () => {
      URL.revokeObjectURL(img.src)
      resolve({
        valid: false,
        error: '图片加载失败，请重新选择'
      })
    }
  })
}

/**
 * Base64 转 Blob
 * @param {string} base64 - Base64 字符串
 * @returns {Blob} Blob 对象
 */
export function base64ToBlob(base64) {
  const parts = base64.split(';base64,')
  const contentType = parts[0].split(':')[1]
  const raw = window.atob(parts[1])
  const rawLength = raw.length
  const uInt8Array = new Uint8Array(rawLength)

  for (let i = 0; i < rawLength; ++i) {
    uInt8Array[i] = raw.charCodeAt(i)
  }

  return new Blob([uInt8Array], { type: contentType })
}

/**
 * 图片 URL 转 File
 * @param {string} url - 图片 URL
 * @param {string} filename - 文件名
 * @returns {Promise<File>} File 对象
 */
export async function urlToFile(url, filename = 'image.jpg') {
  const response = await fetch(url)
  const blob = await response.blob()
  return new File([blob], filename, { type: blob.type })
}
