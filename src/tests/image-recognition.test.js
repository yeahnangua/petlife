import { describe, expect, it, vi } from 'vitest'
import { load as loadMobilenet } from '@tensorflow-models/mobilenet'
import {
  buildProductImageSimilarities,
  cosineSimilarity,
  extractImageEmbedding,
  loadMobileNetModel,
  normalizeRecognitionPredictions,
  recognizeImageElement
} from '@/lib/imageRecognition'

vi.mock('@tensorflow/tfjs', () => ({}))

vi.mock('@tensorflow-models/mobilenet', () => ({
  load: vi.fn().mockResolvedValue({})
}))

describe('image recognition helpers', () => {
  it('normalizes MobileNet predictions into search labels and hints', () => {
    const result = normalizeRecognitionPredictions([
      { className: 'tabby, tabby cat', probability: 0.87 },
      { className: 'packet, package', probability: 0.62 },
      { className: 'tennis ball', probability: 0.21 }
    ])

    expect(result).toMatchObject({
      source: 'mobilenet',
      petType: 'cat'
    })
    expect(result.labels).toEqual(['tabby cat', 'packet package', 'tennis ball'])
    expect(result.keywords).toEqual(expect.arrayContaining(['tabby', 'cat', 'packet', 'package', 'tennis', 'ball']))
    expect(result.categoryHints).toEqual(expect.arrayContaining(['food', 'toy']))
  })

  it('adds pet food display labels for package photos with a pet on the bag', () => {
    const result = normalizeRecognitionPredictions([
      { className: 'Egyptian cat', probability: 0.87 },
      { className: 'carton, package', probability: 0.62 }
    ])

    expect(result.petType).toBe('cat')
    expect(result.categoryHints).toContain('food')
    expect(result.displayLabels).toEqual(['猫粮', '主粮包装'])
  })

  it('adds display labels for non-food category hints', () => {
    const result = normalizeRecognitionPredictions([
      { className: 'Labrador retriever', probability: 0.87 },
      { className: 'rubber ball', probability: 0.62 }
    ])

    expect(result.petType).toBe('dog')
    expect(result.categoryHints).toContain('toy')
    expect(result.displayLabels).toEqual(['宠物玩具'])
  })

  it('loads a model and classifies the provided image element', async () => {
    const imageElement = document.createElement('img')
    const classify = vi.fn().mockResolvedValue([
      { className: 'Labrador retriever', probability: 0.9 }
    ])
    const infer = vi.fn().mockReturnValue({
      data: vi.fn().mockResolvedValue(new Float32Array([0.25, 0.5, 0.75])),
      dispose: vi.fn()
    })
    const modelLoader = vi.fn().mockResolvedValue({ classify, infer })

    const result = await recognizeImageElement(imageElement, { modelLoader, topK: 1 })

    expect(modelLoader).toHaveBeenCalledTimes(1)
    expect(classify).toHaveBeenCalledWith(imageElement, 1)
    expect(infer).toHaveBeenCalledWith(imageElement, true)
    expect(result.petType).toBe('dog')
    expect(result.labels).toEqual(['labrador retriever'])
    expect(result.embedding).toEqual([0.25, 0.5, 0.75])
  })

  it('uses ten predictions by default for visual search recognition', async () => {
    const imageElement = document.createElement('img')
    const classify = vi.fn().mockResolvedValue([
      { className: 'Labrador retriever', probability: 0.9 }
    ])
    const infer = vi.fn().mockReturnValue({
      data: vi.fn().mockResolvedValue(new Float32Array([0.25, 0.5, 0.75])),
      dispose: vi.fn()
    })
    const modelLoader = vi.fn().mockResolvedValue({ classify, infer })

    await recognizeImageElement(imageElement, { modelLoader })

    expect(classify).toHaveBeenCalledWith(imageElement, 10)
  })

  it('loads MobileNet from the public backend model proxy', async () => {
    await loadMobileNetModel()

    expect(loadMobilenet).toHaveBeenCalledWith({
      version: 2,
      alpha: 1,
      modelUrl: '/assets/mobilenet-v2/model.json.bin',
      inputRange: [0, 1]
    })
  })

  it('retries MobileNet loading after a failed preload', async () => {
    vi.resetModules()
    const mobilenet = await import('@tensorflow-models/mobilenet')
    const callCount = vi.mocked(mobilenet.load).mock.calls.length
    vi.mocked(mobilenet.load)
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ ready: true })
    const { loadMobileNetModel: loadFreshMobileNetModel } = await import('@/lib/imageRecognition')

    await expect(loadFreshMobileNetModel()).rejects.toThrow('network')
    await expect(loadFreshMobileNetModel()).resolves.toEqual({ ready: true })
    expect(mobilenet.load.mock.calls).toHaveLength(callCount + 2)
  })

  it('extracts an embedding tensor and disposes it after reading data', async () => {
    const imageElement = document.createElement('img')
    const tensor = {
      data: vi.fn().mockResolvedValue(new Float32Array([1, 0, 0])),
      dispose: vi.fn()
    }
    const model = {
      infer: vi.fn().mockReturnValue(tensor)
    }

    const embedding = await extractImageEmbedding(imageElement, { model })

    expect(model.infer).toHaveBeenCalledWith(imageElement, true)
    expect(embedding).toEqual([1, 0, 0])
    expect(tensor.dispose).toHaveBeenCalledTimes(1)
  })

  it('calculates cosine similarity for two embeddings', () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBe(1)
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBe(0)
    expect(cosineSimilarity([1, 1, 0], [1, 0, 0])).toBeCloseTo(0.707, 3)
  })

  it('builds product image similarity scores from product cover embeddings', async () => {
    const queryEmbedding = [1, 0, 0]
    const productImages = {
      'p-a': document.createElement('img'),
      'p-b': document.createElement('img')
    }
    const model = {
      infer: vi
        .fn()
        .mockReturnValueOnce({
          data: vi.fn().mockResolvedValue(new Float32Array([1, 0, 0])),
          dispose: vi.fn()
        })
        .mockReturnValueOnce({
          data: vi.fn().mockResolvedValue(new Float32Array([0, 1, 0])),
          dispose: vi.fn()
        })
    }

    const similarities = await buildProductImageSimilarities(
      [
        { id: 'p-a', cover: '/a.jpg' },
        { id: 'p-b', cover: '/b.jpg' }
      ],
      queryEmbedding,
      {
        modelLoader: vi.fn().mockResolvedValue(model),
        imageLoader: vi.fn((src) => Promise.resolve(productImages[src === '/a.jpg' ? 'p-a' : 'p-b']))
      }
    )

    expect(similarities).toEqual({
      'p-a': 100,
      'p-b': 0
    })
  })

  it('reuses product image embeddings by image url', async () => {
    const imageElement = document.createElement('img')
    const model = {
      infer: vi.fn().mockReturnValue({
        data: vi.fn().mockResolvedValue(new Float32Array([1, 0, 0])),
        dispose: vi.fn()
      })
    }
    const modelLoader = vi.fn().mockResolvedValue(model)
    const imageLoader = vi.fn().mockResolvedValue(imageElement)
    const products = [{ id: 'p-cache', cover: '/cache-cover.jpg' }]

    await buildProductImageSimilarities(products, [1, 0, 0], { modelLoader, imageLoader })
    await buildProductImageSimilarities(products, [0, 1, 0], { modelLoader, imageLoader })

    expect(imageLoader).toHaveBeenCalledTimes(1)
    expect(model.infer).toHaveBeenCalledTimes(1)
  })

  it('does not cache failed product image embedding loads', async () => {
    const imageElement = document.createElement('img')
    const model = {
      infer: vi.fn().mockReturnValue({
        data: vi.fn().mockResolvedValue(new Float32Array([1, 0, 0])),
        dispose: vi.fn()
      })
    }
    const imageLoader = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(imageElement)
    const products = [{ id: 'p-retry', cover: '/retry-cover.jpg' }]

    const first = await buildProductImageSimilarities(products, [1, 0, 0], {
      modelLoader: vi.fn().mockResolvedValue(model),
      imageLoader
    })
    const second = await buildProductImageSimilarities(products, [1, 0, 0], {
      modelLoader: vi.fn().mockResolvedValue(model),
      imageLoader
    })

    expect(first).toEqual({})
    expect(second).toEqual({ 'p-retry': 100 })
    expect(imageLoader).toHaveBeenCalledTimes(2)
  })
})
