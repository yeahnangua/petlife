import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { createDatabase } from '../src/db/index.js'
import { migrate } from '../src/db/migrate.js'
import { seed } from '../src/db/seed.js'
import { createTestContext } from './helpers/createTestContext.js'

function createSeededApp(cleanups, overrides = {}) {
  const ctx = createTestContext()
  cleanups.push(() => ctx.cleanup())

  const db = createDatabase(ctx.dbPath)
  cleanups.push(() => db.close())

  migrate(db)
  seed(db)

  const app = createApp({
    adminKey: ctx.adminKey,
    dbPath: ctx.dbPath,
    uploadDir: ctx.uploadDir,
    database: db,
    aiApiKey: 'test-api-key',
    aiModel: 'deepseek-test-model',
    imageSearchApiKey: 'test-image-search-key',
    imageSearchModel: 'image-search-test-model',
    imageSearchBaseUrl: 'https://image-search.example.test/v1',
    visionApiKey: 'test-vision-key',
    visionModel: 'vision-test-model',
    visionBaseUrl: 'https://vision.example.test/v1',
    ...overrides
  })

  return { app, ctx, db }
}

describe('public visual search AI similarity api', () => {
  const cleanups = []

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()()
    }
  })

  it('asks the configured chat model to score product similarity from recognition labels and product text', async () => {
    const aiChatClient = vi.fn()
    const visualSearchAiChatClient = vi.fn(async () => ({
      content: JSON.stringify({
        labels: ['主粮包装'],
        items: [
          { id: 'p-001', aiSimilarity: 92 },
          { id: 'p-004', aiSimilarity: 24 }
        ]
      }),
      model: 'deepseek-test-model',
      usage: { prompt_tokens: 120, completion_tokens: 32, total_tokens: 152 }
    }))
    const { app } = createSeededApp(cleanups, { aiChatClient, visualSearchAiChatClient })

    const response = await request(app)
      .post('/api/public/visual-search/similarity')
      .send({
        recognition: {
          labels: ['tabby cat', 'packet package'],
          keywords: ['tabby', 'cat', 'packet', 'package'],
          petType: 'cat',
          categoryHints: ['food', 'clean'],
          displayLabels: ['猫粮', '主粮包装']
        },
        products: [
          {
            id: 'p-001',
            title: '鲜肉全价猫粮',
            subtitle: '低敏冷鲜配方',
            tags: ['猫粮', '主粮'],
            petType: 'cat',
            category: 'food'
          },
          {
            id: 'p-004',
            title: '羽毛逗猫棒套装',
            subtitle: '互动消耗',
            tags: ['玩具', '逗猫']
          }
        ]
      })

    expect(response.status).toBe(200)
    expect(response.body.data).toEqual({
      aiSimilarities: {
        'p-001': 92,
        'p-004': 24
      },
      labels: ['主粮包装'],
      model: 'deepseek-test-model',
      usage: { prompt_tokens: 120, completion_tokens: 32, total_tokens: 152 }
    })

    expect(aiChatClient).not.toHaveBeenCalled()
    expect(visualSearchAiChatClient).toHaveBeenCalledOnce()
    const payload = visualSearchAiChatClient.mock.calls[0][0]
    const promptText = payload.messages.map((item) => item.content).join('\n')

    expect(payload.model).toBe('image-search-test-model')
    expect(payload.responseFormat).toEqual({ type: 'json_object' })
    expect(payload.thinking).toEqual({ type: 'disabled' })
    expect(promptText).toContain('tabby cat')
    expect(promptText).toContain('packet package')
    expect(promptText).toContain('"petType":"猫咪"')
    expect(promptText).toContain('"displayLabels":["猫粮","主粮包装"]')
    expect(promptText).toContain('识别结果的展示标签、分类提示或适用宠物与商品明显一致')
    expect(promptText).toContain('鲜肉全价猫粮')
    expect(promptText).toContain('低敏冷鲜配方')
    expect(promptText).toContain('猫粮')
    expect(promptText).toContain('主粮')
    expect(promptText).toContain('"categoryHints":["主粮","洗护"]')
    expect(promptText).toContain('"category":"主粮"')
    expect(promptText).not.toContain('"categoryHints":["food","clean"]')
    expect(promptText).not.toContain('"category":"food"')
    expect(promptText).not.toContain('reason')
    expect(promptText).not.toContain('原因')
  })

  it('keeps obvious category and pet matches out of extremely low AI scores', async () => {
    const visualSearchAiChatClient = vi.fn(async () => ({
      content: JSON.stringify({
        labels: ['宠物玩具'],
        items: [
          { id: 'toy-dog', aiSimilarity: 5 },
          { id: 'food-dog', aiSimilarity: 5 }
        ]
      }),
      model: 'deepseek-test-model',
      usage: null
    }))
    const { app } = createSeededApp(cleanups, { visualSearchAiChatClient })

    const response = await request(app)
      .post('/api/public/visual-search/similarity')
      .send({
        recognition: {
          petType: 'dog',
          categoryHints: ['toy'],
          displayLabels: ['宠物玩具']
        },
        products: [
          {
            id: 'toy-dog',
            title: '耐咬洁齿棒',
            tags: ['狗玩具'],
            petType: 'dog',
            category: 'toy'
          },
          {
            id: 'food-dog',
            title: '低敏全犬种狗粮',
            tags: ['狗粮'],
            petType: 'dog',
            category: 'food'
          }
        ]
      })

    expect(response.status).toBe(200)
    expect(response.body.data.aiSimilarities).toMatchObject({
      'toy-dog': 60,
      'food-dog': 5
    })
  })

  it('recognizes an uploaded product image with the compact vision model prompt', async () => {
    const visionChatClient = vi.fn(async () => ({
      content: [
        '```json',
        JSON.stringify({
          labels: ['疯狂的小狗全价犬粮'],
          keywords: ['狗粮', '小型犬'],
          petType: 'dog',
          categoryHints: ['food'],
          displayLabels: ['鸡肉&鱼油']
        }),
        '```'
      ].join('\n'),
      model: 'vision-test-model',
      usage: { prompt_tokens: 80, completion_tokens: 28, total_tokens: 108 }
    }))
    const { app } = createSeededApp(cleanups, { visionChatClient })

    const response = await request(app)
      .post('/api/public/visual-search/recognize')
      .send({
        imageDataUrl: 'data:image/png;base64,aGVsbG8='
      })

    expect(response.status).toBe(200)
    expect(response.body.data).toEqual({
      source: 'vision',
      labels: ['疯狂的小狗全价犬粮'],
      keywords: ['狗粮', '小型犬'],
      petType: 'dog',
      categoryHints: ['food'],
      displayLabels: ['狗粮', '犬粮包装', '鸡肉&鱼油'],
      model: 'vision-test-model',
      usage: { prompt_tokens: 80, completion_tokens: 28, total_tokens: 108 }
    })

    expect(visionChatClient).toHaveBeenCalledOnce()
    const payload = visionChatClient.mock.calls[0][0]
    const promptText = payload.messages.map((message) => (
      Array.isArray(message.content)
        ? message.content.map((part) => part.text || '').join('\n')
        : message.content
    )).join('\n')

    expect(payload.model).toBe('vision-test-model')
    expect(payload.maxTokens).toBeLessThanOrEqual(220)
    expect(payload.temperature).toBe(0)
    expect(payload.responseFormat).toEqual({ type: 'json_object' })
    expect(payload.thinking).toEqual({ type: 'disabled' })
    expect(payload.messages[1].content[1]).toEqual({
      type: 'image_url',
      image_url: { url: 'data:image/png;base64,aGVsbG8=' }
    })
    expect(promptText).toContain('最多 3 个')
    expect(promptText).not.toContain('三个可能的物品')
    expect(promptText).not.toContain('分析过程')
  })
})
