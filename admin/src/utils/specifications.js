// Raw editing and the visual fields share a single draft, including incomplete input.
export function readSpecifications(text) {
  let groups
  try {
    groups = JSON.parse(text)
  } catch {
    return { error: '规格 JSON 格式不正确，请检查引号和括号。' }
  }
  if (!Array.isArray(groups) || groups.some(item => typeof item?.group !== 'string' ||
      !Array.isArray(item.options) || item.options.some(value => typeof value !== 'string'))) {
    return { error: '每组规格都要包含名称 group 和字符串数组 options。无规格时请填 []。' }
  }
  const seen = new Set()
  const normalized = []
  for (const [index, item] of groups.entries()) {
    const group = item.group.trim()
    const options = item.options.map(value => value.trim())
    if (!group) return { groups, error: `请填写第 ${index + 1} 组的规格名称。` }
    if (seen.has(group)) return { groups, error: `规格名称「${group}」重复了。` }
    if (!options.length || options.includes('')) return { groups, error: `请补全「${group}」的选项，至少保留一项。` }
    if (new Set(options).size !== options.length) return { groups, error: `「${group}」里有重复的选项。` }
    if (options.some(option => option.includes('|') || option.includes(' · '))) {
      return { groups, error: `「${group}」的选项不能包含 | 或「 · 」。` }
    }
    seen.add(group)
    normalized.push({ group, options })
  }
  return { groups, normalized }
}
