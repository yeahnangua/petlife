import { request, withQuery } from './http'

const base = '/api/user/inbox'
const watchPath = id => base + '/watches/' + encodeURIComponent(id)
export const getInbox = params => request(withQuery(base, params))
export const inboxSummary = () => request(base + '/summary')
export const readMessages = body => request(base + '/read', { method: 'POST', body })
export const getWatches = () => request(base + '/watches')
export const getWatch = id => request(watchPath(id))
export const setWatch = (id, enabled) => request(watchPath(id), { method: enabled ? 'PUT' : 'DELETE' })

const prices = base + '/prices'
const pricePath = id => prices + '/' + encodeURIComponent(id)
export const getPriceTargets = () => request(prices)
export const getPriceTarget = id => request(pricePath(id))
export const setPriceTarget = (id, target) => request(pricePath(id),
  target === null ? { method: 'DELETE' } : { method: 'PUT', body: { target } })
