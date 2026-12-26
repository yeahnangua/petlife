import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

const serverRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const projectRoot = resolve(serverRoot, '..')
const projectEnvPath = resolve(projectRoot, '.env')

// A local checkout may supply development defaults, but must not silently
// override security settings injected into a production process.
const injected = Object.fromEntries(['NODE_ENV', 'DEMO_LOGIN_ENABLED', 'ADMIN_KEY', 'ALLOW_PRIVATE_IMAGE_URLS', 'DB_PATH', 'UPLOAD_DIR']
  .filter(key => process.env[key] !== undefined).map(key => [key, process.env[key]]))
dotenv.config({ quiet: true })
dotenv.config({ path: projectEnvPath, override: true, quiet: true })
Object.assign(process.env, injected)

export function mergeEnvSources(startupEnv = {}, projectEnv = {}) {
  return {
    ...startupEnv,
    ...projectEnv
  }
}

function decodeEscapedNewlines(value) {
  return String(value ?? '').replaceAll('\\n', '\n')
}

export function loadEnv(overrides = {}) {
  const env = mergeEnvSources(process.env)
  const production = (overrides.nodeEnv ?? env.NODE_ENV) === 'production'
  const demoLoginEnabled = overrides.demoLoginEnabled ??
    (env.DEMO_LOGIN_ENABLED === undefined ? !production : env.DEMO_LOGIN_ENABLED === '1')
  const adminKey = (overrides.adminKey ?? env.ADMIN_KEY ?? (production ? '' : 'petlife-admin-demo')).trim()
  if (production && (!adminKey || adminKey === 'petlife-admin-demo')) {
    throw new Error('Set a private ADMIN_KEY before starting PetLife in production')
  }
  const aiApiKey =
    overrides.aiApiKey ??
    env.DEEPSEEK_API_KEY ??
    env.SILICONFLOW_API_KEY ??
    env.OPENAI_API_KEY ??
    env.key ??
    ''
  const aiModel =
    overrides.aiModel ??
    env.DEEPSEEK_MODEL ??
    env.SILICONFLOW_MODEL ??
    env.OPENAI_MODEL ??
    env.model ??
    'deepseek-ai/DeepSeek-V4-Flash'
  const aiBaseUrl =
    overrides.aiBaseUrl ??
    env.SILICONFLOW_BASE_URL ??
    env.DEEPSEEK_BASE_URL ??
    env.OPENAI_BASE_URL ??
    'https://api.deepseek.com'
  const aiTimeoutMs = Number(overrides.aiTimeoutMs ?? env.AI_TIMEOUT_MS ?? 60000)
  const imageSearchApiKey =
    overrides.imageSearchApiKey ??
    env.IMAGESEARCH_API_KEY ??
    env.IMAGESEARCH_KEY ??
    env.IMAGE_SEARCH_API_KEY ??
    env.imagesearch_key ??
    aiApiKey
  const imageSearchModel =
    overrides.imageSearchModel ??
    env.IMAGESEARCH_MODEL ??
    env.IMAGE_SEARCH_MODEL ??
    env.imagesearch_model ??
    aiModel
  const imageSearchBaseUrl =
    overrides.imageSearchBaseUrl ??
    env.IMAGESEARCH_BASE_URL ??
    env.IMAGESEARCH_BASEURL ??
    env.IMAGE_SEARCH_BASE_URL ??
    env.imagesearch_baseurl ??
    aiBaseUrl
  const imageSearchTimeoutMs = Number(
    overrides.imageSearchTimeoutMs ??
    env.IMAGESEARCH_TIMEOUT_MS ??
    env.IMAGE_SEARCH_TIMEOUT_MS ??
    env.imagesearch_timeout_ms ??
    aiTimeoutMs
  )

  return {
    port: Number(overrides.port ?? env.PORT ?? 8787),
    dbPath: resolve(serverRoot, overrides.dbPath ?? env.DB_PATH ?? './data/petlife.sqlite'),
    adminKey,
    production,
    demoLoginEnabled,
    uploadDir: resolve(serverRoot, overrides.uploadDir ?? env.UPLOAD_DIR ?? './uploads'),
    // Keep server-side image imports off private networks by default. Local
    // integration tests may opt in with the explicit override.
    allowPrivateImageUrls: overrides.allowPrivateImageUrls ?? env.ALLOW_PRIVATE_IMAGE_URLS === '1',
    baseUrl: overrides.baseUrl ?? env.BASE_URL ?? `http://127.0.0.1:${Number(env.PORT ?? 8787)}`,
    mobileAppUrl: overrides.mobileAppUrl ?? env.MOBILE_APP_URL ?? 'http://127.0.0.1:5173/',
    wechatOfficialAccountAppId:
      overrides.wechatOfficialAccountAppId ??
      env.WECHAT_OFFICIAL_ACCOUNT_APP_ID ??
      env.WECHAT_OA_APP_ID ??
      '',
    wechatOfficialAccountAppSecret:
      overrides.wechatOfficialAccountAppSecret ??
      env.WECHAT_OFFICIAL_ACCOUNT_APP_SECRET ??
      env.WECHAT_OA_APP_SECRET ??
      '',
    wechatOfficialAccountScope:
      overrides.wechatOfficialAccountScope ??
      env.WECHAT_OFFICIAL_ACCOUNT_SCOPE ??
      env.WECHAT_OA_SCOPE ??
      'snsapi_userinfo',
    wechatOfficialAccountToken:
      overrides.wechatOfficialAccountToken ??
      env.WECHAT_OFFICIAL_ACCOUNT_TOKEN ??
      env.WECHAT_OA_TOKEN ??
      '',
    wechatOfficialAccountWelcomeMessage:
      decodeEscapedNewlines(
        overrides.wechatOfficialAccountWelcomeMessage ??
        env.WECHAT_OFFICIAL_ACCOUNT_WELCOME_MESSAGE ??
        env.WECHAT_OA_WELCOME_MESSAGE ??
        '欢迎关注 PetLife，点击菜单可进入商城。'
      ),
    aiApiKey,
    aiModel,
    aiBaseUrl,
    aiTimeoutMs,
    imageSearchApiKey,
    imageSearchModel,
    imageSearchBaseUrl,
    imageSearchTimeoutMs,
    visionApiKey:
      overrides.visionApiKey ??
      env.VISION_KEY ??
      env.VISION_API_KEY ??
      '',
    visionModel:
      overrides.visionModel ??
      env.VISION_MODEL ??
      imageSearchModel,
    visionBaseUrl:
      overrides.visionBaseUrl ??
      env.VISION_BASEURL ??
      env.VISION_BASE_URL ??
      imageSearchBaseUrl,
    visionTimeoutMs: Number(
      overrides.visionTimeoutMs ??
      env.VISION_TIMEOUT_MS ??
      Math.min(imageSearchTimeoutMs, 8000)
    )
  }
}
