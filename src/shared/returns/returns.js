import { request } from '@/api/http'

export const returnLabels = {
  requested: '待审核', approved: '待交回', sent: '待验收',
  received: '已验收', rejected: '未通过', withdrawn: '已撤回'
}
export const filters = { all: '全部', mine: '待我处理', other: '等待对方', closed: '已结束' }

export function returnQuery(query, staff) {
  return {
    filter: typeof query.filter === 'string' && Object.hasOwn(filters, query.filter) ? query.filter : staff ? 'mine' : 'all',
    q: typeof query.q === 'string' ? query.q.trim().slice(0, 80) : '',
    page: typeof query.page === 'string' && /^[1-9]\d{0,7}$/.test(query.page) ? query.page : '1'
  }
}

export function returnRequest(staff, path, body) {
  const base = staff ? '/api/admin/returns' : '/api/user/returns'
  return request(base + path, body ? { method: 'POST', body } : {})
}
