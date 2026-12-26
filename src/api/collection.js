import { request } from './http'

export const getFavorites = () => request('/api/user/favorites')
export const saveFavorites = ids => request('/api/user/favorites', { method: 'POST', body: { ids } })
export const deleteFavorite = id => request('/api/user/favorites/' + encodeURIComponent(id), { method: 'DELETE' })
export const lookupProducts = ids => request('/api/public/products/lookup', { method: 'POST', body: { ids } })
