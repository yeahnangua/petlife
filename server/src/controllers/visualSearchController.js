import { getVisualCatalog } from '../services/catalogService.js'
import { scoreVisualSearchSimilarity } from '../services/visualSearchAiService.js'
import { recognizeVisualSearchImage } from '../services/visualSearchVisionService.js'
import { success } from '../utils/apiResponse.js'

export async function scoreVisualSearch(req, res, next) {
  try {
    const data = await scoreVisualSearchSimilarity({
      config: req.app.locals.config,
      chatClient: req.app.locals.visualSearchAiChatClient ?? req.app.locals.aiChatClient,
      body: req.body
    })

    res.json(success(data))
  } catch (error) {
    next(error)
  }
}

export async function recognizeVisualSearch(req, res, next) {
  try {
    const data = await recognizeVisualSearchImage({
      config: req.app.locals.config,
      chatClient: req.app.locals.visionChatClient,
      body: req.body
    })

    res.json(success(data))
  } catch (error) {
    next(error)
  }
}

export function getVisualSearchOptions(req, res) {
  const config = req.app.locals.config
  res.set('Cache-Control', 'no-store')
  res.json(success({ vision: Boolean(config.visionApiKey), scoring: Boolean(config.imageSearchApiKey) }))
}

export function visualCatalog(req, res) {
  res.set('Cache-Control', 'public, no-cache')
  res.json(success(getVisualCatalog(req.app.locals.db, req.query)))
}
