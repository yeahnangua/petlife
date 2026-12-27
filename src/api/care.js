import { request, withQuery } from './http'

const endpoint = '/api/user/care'
export function getCareCalendar(month, line) {
  return request(withQuery(endpoint, { month, line }))
}

export function getCareHistory(pet, before) {
  return request(withQuery(endpoint + '/history', { pet, before }))
}

export function saveCarePlan({ id, ...body }) {
  return request(id ? endpoint + '/' + encodeURIComponent(id) : endpoint,
    { method: id ? 'PUT' : 'POST', body })
}

export function updateCarePlan(action, item, month) {
  const path = endpoint + '/' + encodeURIComponent(item.plan_id || item.id)
  const remove = action === 'delete'
  return request(remove ? path : path + '/' + action, {
    method: remove ? 'DELETE' : 'POST', body: { revision: item.revision, month }
  })
}
