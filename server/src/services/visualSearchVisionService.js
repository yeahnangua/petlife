import { AppError } from '../utils/appError.js'

const MAX_IMAGE_DATA_URL_LENGTH = 4 * 1024 * 1024
const MAX_TEXT_LENGTH = 80
const categories = ['food', 'snack', 'litter', 'toy', 'clean', 'travel', 'care', 'home']

const SYSTEM_PROMPT = [
  '你是 PetLife 宠物商城的以图搜商品识别器。',
  '只识别图片里的商品主体，优先读包装文字和品类。',
  '输出要短，不要解释。',
  '你必须输出 JSON 对象，不要输出 Markdown 或额外文字。'
].join('\n')

const OUTPUT_PROMPT = [
  '输出 JSON：',
  '{"labels":["商品名或物品名"],"keywords":["关键词"],"petType":"cat|dog|all|","categoryHints":["food"],"displayLabels":["中文标签"]}',
  '字段规则：labels、keywords、categoryHints、displayLabels 都最多 3 个。',
  'petType 只能是 cat、dog、all 或空字符串。',
  `categoryHints 只能从 ${categories.join('、')} 里选。`
].join('\n')

function trimText(value, maxLength = MAX_TEXT_LENGTH) {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, maxLength)
}

function unique(values) {
  return [...new Set(values.filter(Boolean))]
}

function normalizeStringArray(value, { maxItems = 3, maxLength = MAX_TEXT_LENGTH } = {}) {
  if (!Array.isArray(value)) return []

  return unique(value.map((item) => trimText(item, maxLength))).slice(0, maxItems)
}

function normalizeImageDataUrl(value) {
  const imageDataUrl = typeof value === 'string' ? value.trim() : ''

  if (!/^data:image\/(?:png|jpe?g|webp);base64,/i.test(imageDataUrl)) {
    throw new AppError(400, 40000, 'imageDataUrl is required')
  }

  if (imageDataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) {
    throw new AppError(400, 40001, 'imageDataUrl is too large')
  }

  return imageDataUrl
}

function normalizePetType(value, fallbackText = '') {
  const petType = trimText(value, 20).toLowerCase()
  if (['cat', 'dog', 'all'].includes(petType)) return petType

  const text = `${value || ''} ${fallbackText}`
  const hasCat = /猫|cat|kitten|feline/i.test(text)
  const hasDog = /狗|犬|dog|puppy|canine/i.test(text)

  if (hasCat && hasDog) return 'all'
  if (hasDog) return 'dog'
  if (hasCat) return 'cat'
  return ''
}

function normalizeCategory(value) {
  const text = trimText(value, 40).toLowerCase()
  if (categories.includes(text)) return text
  if (/主粮|猫粮|狗粮|犬粮|粮|饲料|food|kibble/.test(text)) return 'food'
  if (/零食|冻干|肉干|snack|treat/.test(text)) return 'snack'
  if (/猫砂|砂|litter/.test(text)) return 'litter'
  if (/玩具|球|toy/.test(text)) return 'toy'
  if (/洗护|沐浴|香波|shampoo|clean/.test(text)) return 'clean'
  if (/出行|背包|牵引|travel|carrier/.test(text)) return 'travel'
  if (/保健|营养|health|care|supplement/.test(text)) return 'care'
  if (/居家|窝|饮水|home|bed|fountain/.test(text)) return 'home'
  return ''
}

function inferDisplayLabels({ petType, categoryHints }) {
  if (!categoryHints.includes('food')) return []
  if (petType === 'dog') return ['狗粮', '犬粮包装']
  if (petType === 'cat') return ['猫粮', '主粮包装']
  return ['宠物主粮', '主粮包装']
}

function stripJsonFence(content) {
  const text = trimText(content, 4000)
  const match = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  return match ? match[1].trim() : text
}

function parseStructuredContent(content) {
  try {
    return JSON.parse(stripJsonFence(content))
  } catch {
    return {}
  }
}

function normalizeVisionResult(parsed = {}) {
  const labels = normalizeStringArray(parsed.labels)
  const keywords = normalizeStringArray(parsed.keywords)
  const displayLabels = normalizeStringArray(parsed.displayLabels)
  const allText = [...labels, ...keywords, ...displayLabels, trimText(parsed.name)].join(' ')
  const petType = normalizePetType(parsed.petType, allText)
  const categoryHints = unique([
    ...normalizeStringArray(parsed.categoryHints).map(normalizeCategory),
    normalizeCategory(allText)
  ]).slice(0, 3)
  const inferredDisplayLabels = inferDisplayLabels({ petType, categoryHints })

  return {
    source: 'vision',
    labels,
    keywords,
    petType,
    categoryHints,
    displayLabels: unique([...inferredDisplayLabels, ...displayLabels]).slice(0, 3)
  }
}

function buildMessages(imageDataUrl) {
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: [
        { type: 'text', text: OUTPUT_PROMPT },
        { type: 'image_url', image_url: { url: imageDataUrl } }
      ]
    }
  ]
}

export async function recognizeVisualSearchImage({ config, chatClient, body = {} }) {
  const imageDataUrl = normalizeImageDataUrl(body.imageDataUrl)
  const result = await chatClient({
    model: config.visionModel,
    messages: buildMessages(imageDataUrl),
    responseFormat: { type: 'json_object' },
    thinking: { type: 'disabled' },
    temperature: 0,
    maxTokens: 180
  })
  const structured = normalizeVisionResult(parseStructuredContent(result.content))

  return {
    ...structured,
    model: result.model ?? config.visionModel,
    usage: result.usage ?? null
  }
}
