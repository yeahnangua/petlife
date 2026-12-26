import { getStoreDateTime } from '../../src/utils/storeTime.js'

export function storeDay(offset = 1) {
  return getStoreDateTime(new Date(Date.now() + offset * 86400000)).date
}
