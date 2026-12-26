import { afterEach, describe, expect, it } from 'vitest'
import { loadEnv, mergeEnvSources } from '../src/config/env.js'

const originalEnv = {
  DEMO_LOGIN_ENABLED: process.env.DEMO_LOGIN_ENABLED,
  key: process.env.key,
  model: process.env.model,
  DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
  DEEPSEEK_MODEL: process.env.DEEPSEEK_MODEL,
  SILICONFLOW_API_KEY: process.env.SILICONFLOW_API_KEY,
  SILICONFLOW_MODEL: process.env.SILICONFLOW_MODEL,
  AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS,
  imagesearch_key: process.env.imagesearch_key,
  imagesearch_model: process.env.imagesearch_model,
  imagesearch_baseurl: process.env.imagesearch_baseurl,
  VISION_KEY: process.env.VISION_KEY,
  VISION_MODEL: process.env.VISION_MODEL,
  VISION_BASEURL: process.env.VISION_BASEURL,
  VISION_TIMEOUT_MS: process.env.VISION_TIMEOUT_MS
}

function restoreEnvValue(name, value) {
  if (value === undefined) {
    delete process.env[name]
    return
  }

  process.env[name] = value
}

describe('environment config', () => {
  afterEach(() => {
    Object.entries(originalEnv).forEach(([name, value]) => {
      restoreEnvValue(name, value)
    })
  })

  it('loads AI config from the current lowercase .env names', () => {
    delete process.env.DEEPSEEK_API_KEY
    delete process.env.DEEPSEEK_MODEL
    delete process.env.SILICONFLOW_API_KEY
    delete process.env.SILICONFLOW_MODEL
    process.env.key = 'test-lowercase-key'
    process.env.model = 'deepseek-lowercase-model'

    const config = loadEnv()

    expect(config.aiApiKey).toBe('test-lowercase-key')
    expect(config.aiModel).toBe('deepseek-lowercase-model')
    expect(config.aiBaseUrl).toBe('https://api.deepseek.com')
  })

  it('uses a 60 second AI timeout by default', () => {
    delete process.env.AI_TIMEOUT_MS

    const config = loadEnv()

    expect(config.aiTimeoutMs).toBe(60000)
  })

  it('loads dedicated image search AI config from lowercase .env names', () => {
    process.env.imagesearch_key = 'test-image-search-key'
    process.env.imagesearch_model = 'test-image-search-model'
    process.env.imagesearch_baseurl = 'https://image-search.example.test/v1'

    const config = loadEnv()

    expect(config.imageSearchApiKey).toBe('test-image-search-key')
    expect(config.imageSearchModel).toBe('test-image-search-model')
    expect(config.imageSearchBaseUrl).toBe('https://image-search.example.test/v1')
    expect(config.imageSearchTimeoutMs).toBe(config.aiTimeoutMs)
  })

  it('loads compact vision model config from VISION env names', () => {
    process.env.VISION_KEY = 'test-vision-key'
    process.env.VISION_MODEL = 'test-vision-model'
    process.env.VISION_BASEURL = 'https://vision.example.test/v1'
    process.env.VISION_TIMEOUT_MS = '5000'

    const config = loadEnv()

    expect(config.visionApiKey).toBe('test-vision-key')
    expect(config.visionModel).toBe('test-vision-model')
    expect(config.visionBaseUrl).toBe('https://vision.example.test/v1')
    expect(config.visionTimeoutMs).toBe(5000)
  })

  it('lets the project .env override stale startup environment values', () => {
    const env = mergeEnvSources(
      {
        BASE_URL: 'http://127.0.0.1:8787',
        WECHAT_OFFICIAL_ACCOUNT_APP_ID: 'old-app-id'
      },
      {
        BASE_URL: 'https://api.petlife.example.test',
        WECHAT_OFFICIAL_ACCOUNT_APP_ID: 'wx-from-dotenv'
      }
    )

    expect(env.BASE_URL).toBe('https://api.petlife.example.test')
    expect(env.WECHAT_OFFICIAL_ACCOUNT_APP_ID).toBe('wx-from-dotenv')
  })
  it('requires a non-default admin key in production and keeps demo access opt-in', () => {
    delete process.env.DEMO_LOGIN_ENABLED
    const production = { nodeEnv: 'production', adminKey: 'private-test-secret' }
    expect(loadEnv(production).demoLoginEnabled).toBe(false)
    expect(loadEnv({ ...production, nodeEnv: 'development' }).demoLoginEnabled).toBe(true)
    for (const adminKey of [' ', 'petlife-admin-demo']) {
      expect(() => loadEnv({ ...production, adminKey })).toThrow('ADMIN_KEY')
    }
    process.env.DEMO_LOGIN_ENABLED = '1'
    expect(loadEnv(production).demoLoginEnabled).toBe(true)
  })

})
