import { request } from './http'

const path = '/api/user/replenishment'
export const getReplenishment = () => request(path)
export const refillCart = items => request(path, { method: 'POST', body: { items } })
