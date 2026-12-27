import { expect, it } from 'vitest'
import { stockCsv, validReceipt } from '@/utils/stockPlan'

it('keeps edited counts, quotes punctuation and exports no private metadata or spreadsheet commands', () => {
  const row = { id: 'p-9', title: ' \t=SUM(1,2) "猫"\n主粮', category: '@food',
    stock: 2, units: 18, waiting: 8, days: 14, suggested: 9, quantity: 12, note: 'private' }
  const csv = stockCsv([row])
  expect(csv.startsWith('\uFEFF')).toBe(true)
  expect(csv.split('\r\n')).toHaveLength(3)
  expect(csv).toContain(`"p-9","'=SUM(1,2) ""猫"" 主粮","'@food",2,18,8,14,9,12`)
  expect(csv).not.toContain('private')
  expect(validReceipt(row)).toBe(true)
  for (const quantity of [-1, '5', 0, 1.5, Number.MAX_SAFE_INTEGER]) {
    expect(validReceipt({ ...row, quantity })).toBe(false)
  }
})
