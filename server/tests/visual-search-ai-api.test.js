import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { createTestContext } from './helpers/createTestContext.js'

const route = '/api/public/visual-search/recognize'
const fixture = new URL('../../public/images/products/cat-food.webp', import.meta.url)
const imageDataUrl = 'data:image/webp;base64,' + readFileSync(fixture).toString('base64')
const empty = { content: '{"labels":[],"matches":[]}' }

describe('DeepSeek catalog image search', () => {
  let ctx, app, db, chat
  beforeEach(() => {
    ctx = createTestContext()
    chat = vi.fn().mockResolvedValue(empty)
    app = createApp({ ...ctx, demoLoginEnabled: true, imageSearchApiKey: 'fixture', visualSearchAiChatClient: chat })
    db = app.locals.db
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    db.close()
    ctx.cleanup()
  })

  it('attaches the query, every published product, its variants, cover and gallery in one request', async () => {
    copyFileSync(fixture, join(ctx.uploadDir, 'detail.webp'))
    db.prepare('INSERT INTO product_images (id,product_id,image_url,sort_order) VALUES (?,?,?,1)')
      .run('detail', 'p-001', '/uploads/detail.webp')
    await request(app).post(route).send({ imageDataUrl, products: [{ id: 'forged' }] }).expect(200)
    expect(chat).toHaveBeenCalledTimes(1)
    const [payload] = chat.mock.calls[0]
    expect(payload).toMatchObject({ model: 'deepseek-flash', responseFormat: { type: 'json_object' } })
    const blocks = payload.messages[1].content
    const photos = blocks.filter(b => b.type === 'image_url')
    expect(photos).toHaveLength(16)
    for (const photo of photos) expect(photo.image_url.url.startsWith('data:image/jpeg;base64,')).toBe(true)
    const descriptions = blocks.slice(2).filter(b => b.type === 'text').map(b => JSON.parse(b.text))
    expect(descriptions).toHaveLength(14)
    expect(descriptions[0]).toMatchObject({ id: 'p-001', title: '鲜肉全价猫粮', available: true, imageCount: 2 })
    expect(descriptions[0].specs.length).toBeGreaterThan(0)
    expect(descriptions[0].summary.length).toBeGreaterThan(0)
    expect(blocks.slice(3, 5).map(b => b.type)).toEqual(['image_url', 'image_url'])
    expect(descriptions.find(p => p.id === 'p-008').available).toBe(false)
    expect(descriptions.at(-1).id).toBe('p-014')
  })

  it('excludes hidden listings and disabled categories from the images and text', async () => {
    db.exec("UPDATE categories SET is_enabled=0 WHERE id='cat-litter'")
    db.exec("UPDATE products SET status='inactive' WHERE id='p-001'")
    await request(app).post(route).send({ imageDataUrl }).expect(200)
    const blocks = chat.mock.calls[0][0].messages[1].content.slice(2)
    const products = blocks.filter(block => block.type === 'text').map(block => JSON.parse(block.text))
    expect(products.map(item => item.id)).not.toContain('p-001')
    expect(products.map(item => item.id)).not.toContain('p-003')
    expect(blocks.filter(block => block.type === 'image_url')).toHaveLength(products.length)
  })

  it('uses the latest inventory and prices, ignores unknown IDs and never boosts low scores', async () => {
    chat.mockImplementationOnce(() => {
      db.exec("UPDATE products SET stock=0 WHERE id='p-001'")
      db.exec("UPDATE products SET member_price=32 WHERE id='p-002'")
      db.exec("UPDATE categories SET is_enabled=0 WHERE id='cat-litter'")
      db.exec("UPDATE products SET stock=2,stock_status='inStock' WHERE id='p-008'")
      return { content: JSON.stringify({
        labels: ['小食', '小食', '冻干'],
        matches: [
          { id: 'p-001', score: 99 }, { id: 'p-003', score: 98 }, { id: 'p-008', score: 100 },
          { id: 'p-002', score: 12 }, { id: 'unknown', score: 88 }, { id: 'p-004', score: 120 },
          { id: 'p-002', score: 42, reason: '鸡肉小食', price: 1 }
        ]
      }) }
    })
    const { body } = await request(app).post(route).send({ sampleCover: '/images/products/cat-food.webp' }).expect(200)
    expect(body.data.labels).toEqual(['小食', '冻干'])
    expect(body.data.matches).toHaveLength(1)
    expect(body.data.matches[0]).toMatchObject({ score: 42, reason: '鸡肉小食', product: { id: 'p-002', member_price: 32 } })
  })

  it('sends remaining images and the complete descriptions when a file is broken', async () => {
    db.exec("UPDATE products SET cover_url='/uploads/missing.png' WHERE id='p-001'")
    const { body } = await request(app).post(route).send({ imageDataUrl }).expect(200)
    expect(body.data).toMatchObject({ matches: [], missingImages: 1 })
    expect(JSON.parse(chat.mock.calls[0][0].messages[1].content[2].text)).toMatchObject({ id: 'p-001', imageCount: 1 })
  })

  it('rejects invalid photos and arbitrary sample URLs before sending anything', async () => {
    await request(app).post(route).send({ imageDataUrl: 'data:image/jpeg;base64,ZmFrZQ==' }).expect(400)
    await request(app).post(route).send({ sampleCover: 'https://example.com/invalid.jpg' }).expect(400)
    expect(chat).not.toHaveBeenCalled()
  })

  it('handles an empty catalog and rejects too many photos without partial matching', async () => {
    db.exec('UPDATE products SET stock=0')
    const { body } = await request(app).post(route).send({ imageDataUrl }).expect(200)
    expect(body.data.matches).toEqual([])
    db.exec("UPDATE products SET stock=1 WHERE id='p-001'")
    const add = db.prepare("INSERT INTO product_images (id,product_id,image_url,sort_order) VALUES (?,'p-001',?,?)")
    db.transaction(() => {
      for (let i = 0; i < 599; i++) add.run('extra-' + i, '/uploads/' + i + '.png', i)
    })()
    await request(app).post(route).send({ imageDataUrl }).expect(413)
    expect(chat).not.toHaveBeenCalled()
  })

  it('reports invalid JSON and missing configuration separately from no matches', async () => {
    chat.mockResolvedValueOnce({ content: 'not JSON' })
    await request(app).post(route).send({ imageDataUrl }).expect(502)
    app.locals.config.imageSearchApiKey = ''
    await request(app).post(route).send({ imageDataUrl }).expect(503)
    expect(chat).toHaveBeenCalledTimes(1)
  })

  it('makes only one official API call even on upstream errors', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{"error":{"message":"private content"}}', { status: 500 }))
    vi.stubGlobal('fetch', fetch)
    const api = createApp({ ...ctx, database: db, imageSearchApiKey: 'fixture' })
    const response = await request(api).post(route).send({ imageDataUrl }).expect(502)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0][0]).toBe('https://api.deepseek.com/chat/completions')
    expect(response.text).not.toContain('private content')
  })
})
