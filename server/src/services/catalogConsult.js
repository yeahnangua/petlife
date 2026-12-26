// A deterministic fallback. Only match fields the shop actually supplies.
const categories = [
  ['food', /猫粮|狗粮|犬粮|主食|主粮/], ['litter', /猫砂/], ['snack', /零食|小食|冻干|奖励/],
  ['toy', /玩具|逗猫棒|毛绒|洁齿棒/], ['travel', /牵引|胸背|外出|出行|背包/],
  ['clean', /沐浴|清洁|除味|洗护/], ['home', /饮水|饮水机|喝水/], ['care', /营养膏|益生菌/]
]

function criteria(text) {
  const cat = /猫|喵/.test(text)
  const dog = /狗|犬|汪/.test(text)
  const amount = text.match(/(?:预算|最多|不超(?:过)?|[¥￥])\s*(\d+(?:\.\d+)?)/)
    || text.match(/(\d+(?:\.\d+)?)\s*(?:元|块|以内|以下)/)
  return {
    pet: cat !== dog ? (cat ? 'cat' : 'dog') : '',
    category: categories.find(([, pattern]) => pattern.test(text))?.[0],
    budget: amount ? Number(amount[1]) : null
  }
}

export function matchCatalog(productRows, product, history) {
  const text = history.at(-1).content
  const result = (reply, rows = []) => ({ reply, rows })
  if (/症状|发烧|呕吐|腹泻|处方|用药|剂量|治疗|过敏|生病|不舒服|拉肚子|诊断/.test(text)) {
    return result('商品目录无法判断健康状况或过敏风险。请先咨询兽医，确认需求后再核对包装上的成分。')
  }

  if (product && /成分|特点|适合|规格|价格|多少钱|库存/.test(text)) {
    const available = product.stock > 0 && product.stock_status === 'inStock'
    const details = [product.suitable_text, ...product.summary].filter(Boolean).join('。')
    const specs = product.specs.map(group => group.options.join('、')).join(' / ')
    return result([
      product.title + '，会员价 ¥' + product.member_price + (available ? '，目前有货。' : '，目前缺货。'),
      specs && '可选规格为 ' + specs + '。',
      details,
      /成分/.test(text) && '完整成分请以商品包装标注为准。'
    ].filter(Boolean).join('\n'))
  }

  const query = criteria(text)
  // Follow-ups like “100 元以内呢” should keep the last requested category.
  const previous = history.slice(0, -1).reverse().find(message => message.role === 'user')
  if (previous && (query.budget !== null || /换成|那.*呢|再便宜|还有吗/.test(text))) {
    const last = criteria(previous.content)
    query.pet ||= last.pet
    query.category ||= last.category
  }
  query.pet ||= product?.pet_type === 'all' ? '' : product?.pet_type
  const bundle = /搭配|入门|新手/.test(text)
  if (bundle && !query.pet) return result('想给猫咪还是狗狗搭配？请告诉我宠物类型和整套预算，例如“猫咪新手礼包，预算 150 元”。')
  const exact = productRows.find(row => text.includes(row.title))
  if (!bundle && !exact && !query.category && query.budget === null) {
    return result('想找什么用品？可以试试“猫咪玩具，预算 50 元”或“狗狗零食”，我会按在售库存和会员价筛选。')
  }
  const eligible = productRows.filter(row =>
    row.stock_status === 'inStock' && row.stock > 0 &&
    (!query.pet || row.pet_type === 'all' || row.pet_type === query.pet) &&
    (query.budget === null || row.member_price <= query.budget) &&
    (!exact || row.id === exact.id) &&
    (!query.category || row.category_slug === query.category) &&
    (!bundle || row.id !== product?.id))
  const specific = ['除味', '沐浴', '鸡肉', '牵引', '毛绒', '逗猫棒', '益生菌', '外出包'].filter(key => text.includes(key))
  const matches = eligible.filter(row => specific.every(word => [row.title, row.subtitle, row.tags_json].join(' ').includes(word)))
    .sort((a, b) => a.member_price - b.member_price || b.sold_count - a.sold_count)
  if (!matches.length) return result('暂时没有符合条件的现货。可以换个品类或调整预算再试。')
  const first = matches[0]
  const second = bundle
    ? matches.find(row => row.category_slug !== first.category_slug &&
      (query.budget === null || row.member_price + first.member_price <= query.budget))
    : matches[1]
  const rows = [first, second].filter(Boolean)
  const scope = query.budget == null ? '' : (bundle ? '合计预算' : '单件预算') + ' ¥' + query.budget + ' 以内，'
  const names = rows.map(row => row.title + '（¥' + row.member_price + '）').join(bundle ? ' + ' : '、')
  return result(scope + '按会员价筛选到以下现货。\n' + names +
    (bundle ? '\n合计 ¥' + rows.reduce((sum, row) => sum + row.member_price, 0) + '，未计运费和优惠。' : ''), rows)
}
