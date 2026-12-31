import { getVisualCatalog } from '../services/catalogService.js'
import { searchByPhoto } from '../services/visualSearchAiService.js'
import { success } from '../utils/apiResponse.js'

export async function recognizeVisualSearch(req, res, next) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  res.once('close', cancel)
  try {
    const { config, db, visualSearchAiChatClient } = req.app.locals
    const data = await searchByPhoto({
      db, config, chatClient: visualSearchAiChatClient, body: req.body, signal: controller.signal
    })
    if (!res.destroyed) res.json(success(data))
  } catch (error) {
    if (!res.destroyed) next(error)
  } finally {
    res.off('close', cancel)
  }
}

export function visualCatalog(req, res) {
  res.set('Cache-Control', 'public, no-cache')
  res.json(success(getVisualCatalog(req.app.locals.db, req.query)))
}
