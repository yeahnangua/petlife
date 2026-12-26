const columns = [
  ['day', '日期（北京时间）'], ['orders', '新增订单'], ['bookings', '新增预约'],
  ['cancelledOrders', '已取消订单'], ['cancelledBookings', '已取消预约'],
  ['orderAmount', '订单应付（元，含运费）'], ['bookingAmount', '预约应付（元）']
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
  const url = URL.createObjectURL(new Blob([activityCsv(rows)], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'PetLife-' + rows[0].day + '-' + rows.at(-1).day + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
