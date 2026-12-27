const columns = [
  ['day', '日期（北京时间）'], ['orders', '新增订单'], ['bookings', '新增预约'],
  ['cancelledOrders', '已取消订单'], ['cancelledBookings', '已取消预约'],
  ['orderAmount', '订单应付（元，含运费）'], ['bookingAmount', '预约应付（元）'],
  ['orderDiscount', '订单折扣（元）'], ['bookingDiscount', '预约折扣（元）'],
  ['shipping', '配送费（元）'], ['pickups', '有效自提订单']
]

export function activityCsv(rows) {
  // Only calendar dates and numeric aggregates belong in the spreadsheet.
  const lines = [columns.map(([, title]) => title).join(',')]
  for (const row of rows) {
    lines.push(columns.map(([key]) => {
      const value = row[key]
      if (key === 'day') return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ''
      return Number.isFinite(value) ? value : 0
    }).join(','))
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}

export function downloadActivity(rows) {
  downloadCsv(activityCsv(rows), 'PetLife-' + rows[0].day + '-' + rows.at(-1).day + '.csv')
}

export function downloadCsv(content, name) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function sumPeriod(rows = []) {
  const result = Object.fromEntries(columns.slice(1).map(([key]) => [key, 0]))
  for (const row of rows) {
    for (const [key] of columns.slice(1)) if (Number.isFinite(row[key])) result[key] += row[key]
  }
  result.count = result.orders + result.bookings
  result.cancelled = result.cancelledOrders + result.cancelledBookings
  result.active = result.count - result.cancelled
  result.amount = result.orderAmount + result.bookingAmount
  result.discount = result.orderDiscount + result.bookingDiscount
  return result
}

export function difference(value, previous) {
  if (!previous) return value ? '上期为 0' : '持平'
  const delta = (value - previous) * 100 / previous
  return delta === 0 ? '持平' : (delta > 0 ? '+' : '−') + Math.abs(delta).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + '%'
}

export const money = value => '¥' + (value || 0).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
