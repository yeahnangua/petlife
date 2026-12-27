// Export only catalogue data from the list the operator reviewed. Quoting
// alone does not stop spreadsheet programs from interpreting a cell as a formula.
function textCell(value) {
  const text = String(value).replace(/[\u0000-\u001f]/g, ' ').trim()
  return '"' + (/^[=+@\-＝＋＠－]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"'
}

export function stockCsv(rows) {
  const header = '商品编号,商品名称,分类,现存件数,近30日有效订单件数,到货订阅人数,目标天数,建议补货件数,计划件数'
  const data = rows.map(row => [textCell(row.id), textCell(row.title), textCell(row.category),
    row.stock, row.units, row.waiting, row.days, row.suggested, row.quantity].join(','))
  return '\uFEFF' + [header, ...data].join('\r\n') + '\r\n'
}

export function validReceipt(row) {
  return Number.isSafeInteger(row.quantity) && row.quantity > 0 && Number.isSafeInteger(row.stock + row.quantity)
}
