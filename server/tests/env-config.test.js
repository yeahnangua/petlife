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
  IMAGESEARCH_API_KEY: process.env.IMAGESEARCH_API_KEY,
  IMAGESEARCH_KEY: process.env.IMAGESEARCH_KEY,
  IMAGE_SEARCH_API_KEY: process.env.IMAGE_SEARCH_API_KEY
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

  it('uses the dedicated photo search credential or the DeepSeek credential', () => {
    delete process.env.IMAGESEARCH_API_KEY
    delete process.env.IMAGESEARCH_KEY
    delete process.env.IMAGE_SEARCH_API_KEY
    process.env.imagesearch_key = 'test-image-search-key'
    process.env.DEEPSEEK_API_KEY = 'fixture'
    expect(loadEnv().imageSearchApiKey).toBe('test-image-search-key')
    delete process.env.imagesearch_key
    expect(loadEnv().imageSearchApiKey).toBe('fixture')
    delete process.env.DEEPSEEK_API_KEY
    process.env.SILICONFLOW_API_KEY = 'unrelated-key'
    expect(loadEnv().imageSearchApiKey).toBe('')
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
