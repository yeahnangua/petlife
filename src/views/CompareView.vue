<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useComparison, maxProducts } from '@/stores/comparison'
import { lookupProducts } from '@/api/collection'
import { adaptProduct } from '@/adapters/catalog'
import EmptyState from '@/components/EmptyState.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import IconSvg from '@/components/IconSvg.vue'

const comparison = useComparison()
const router = useRouter()
const products = ref([])
const loading = ref(false)
const failed = ref(false)
const confirm = ref(false)
const differences = ref(false)
const refresh = ref(0)
watch([() => comparison.ids, refresh], async ([ids], _, invalidate) => {
  let current = true
  invalidate(() => { current = false })
  products.value = []
  confirm.value = false
  failed.value = false
  loading.value = ids.length > 0
  if (!loading.value) return
  try {
    const data = await lookupProducts(ids)
    if (!current) return
    const found = new Map(data.list.map(item => [item.id, adaptProduct(item)]))
    products.value = ids.map(id => found.get(id) || { id, missing: true, title: '商品已下架' })
    if (found.size < 2) differences.value = false
  } catch {
    if (current) failed.value = true
  } finally {
    if (current) loading.value = false
  }
}, { immediate: true })

const available = computed(() => products.value.filter(p => !p.missing))
const rows = computed(() => {
  const groups = new Set(available.value.flatMap(p => p.specs.map(spec => spec.group)))
  const fields = [
    ['会员价', p => '¥' + p.memberPrice],
    ['库存', p => p.stockStatus === 'soldOut' || p.stock === 0 ? '已售罄' : '有货'],
    ['适用宠物', p => ({ cat: '猫咪', dog: '狗狗', all: '猫狗通用' })[p.petType]],
    ['适用说明', p => p.suitable],
    ...[...groups].map(name => [name, p => p.specs.find(spec => spec.group === name)?.options?.join('、')]),
    ['特点', p => p.tags.join(' · ')],
    ['评分', p => p.rating ? p.rating + ' 分' : '暂无评分'],
    ['评价', p => p.reviewCount ? p.reviewCount + (p.verifiedCount ? ' 条已核实评价' : ' 条历史评价') : '暂无评价'],
    ['商品介绍', p => p.summary.join(' · ') || p.subtitle]
  ]
  return fields.flatMap(([label, read]) => {
    const values = products.value.map(p => p.missing ? null : read(p) || '—')
    const unique = new Set(values.filter(value => value !== null))
    if (!unique.size || (unique.size === 1 && (unique.has('—') || differences.value))) return []
    return [{ label, values }]
  })
})
</script>

<template>
  <section class="comparison page-pad" data-restore-list="compare" :aria-busy="loading">
    <EmptyState v-if="!comparison.ids.length" icon="compare" title="还没挑选商品"
      description="在商品上点「对比」，可并排查看最多 3 件商品。" action-label="去选商品" @action="router.push('/products')" />
    <template v-else>
      <header>
        <h2>已选 {{ comparison.ids.length }} 件</h2>
        <button class="refresh" :disabled="loading" @click="refresh++">刷新</button>
        <button @click="confirm = true">清空</button>
      </header>
      <div class="filters">
        <button v-if="available.length >= 2" class="diff" :aria-pressed="differences" @click="differences = !differences">
          <IconSvg v-if="differences" name="check" :size="16" />只看不同
        </button>
        <router-link v-if="comparison.ids.length < maxProducts" to="/products"><IconSvg name="plus" :size="16" />继续选购</router-link>
      </div>
      <p v-if="loading" role="status">正在核对价格和库存…</p>
      <EmptyState v-else-if="failed" title="暂时无法加载对比" description="清单已保留，请稍后重试。"
        action-label="重新加载" @action="refresh++" />
      <template v-else>
        <table aria-label="商品信息对比">
          <thead>
            <tr>
              <th v-for="p in products" :key="p.id" scope="col">
                <button class="remove" :aria-label="'移除' + p.title" @click="comparison.toggle(p.id)"><IconSvg name="close" :size="16" /></button>
                <span v-if="p.missing">{{ p.title }}</span>
                <router-link v-else :to="'/product/' + encodeURIComponent(p.id)">
                  <img :src="p.cover" alt="" width="128" height="108" />{{ p.title }}
                </router-link>
              </th>
            </tr>
          </thead>
          <tbody v-for="(row, index) in rows" :key="index">
            <tr><th :id="'feature-' + index" scope="rowgroup" :colspan="products.length">{{ row.label }}</th></tr>
            <tr>
              <td v-for="(value, i) in row.values" :key="i" :aria-describedby="'feature-' + index"
                :class="{ price: row.label === '会员价', sold: value === '已售罄' }">{{ value || '—' }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="!rows.length" role="status">{{ available.length ? '当前商品的对比项都相同' : '选中的商品均已下架，请重新挑选' }}</p>
        <p v-else>点击商品图片或名称查看详情。价格未扣除优惠券，库存以提交订单时为准。</p>
      </template>
    </template>
    <ConfirmDialog :open="confirm" title="清空对比清单？" desc="收藏和浏览记录会保留。" confirm-label="清空" danger
      @cancel="confirm = false" @confirm="comparison.clear()" />
  </section>
</template>

<style scoped>
.comparison { max-width: 960px; margin: 12px auto 0; font-size: 14px; }
header, .filters, .filters > * { display: flex; align-items: center; gap: 14px; }
h2 { margin-right: auto; font-size: clamp(20px, 3vw, 30px); }
header button { color: var(--color-text-soft); min-height: 40px; }
.filters { justify-content: space-between; margin-bottom: 14px; }
.filters:empty { display: none; }
.filters > * { min-height: 38px; gap: 5px; border-radius: 20px; font-weight: 650; }
.filters a { color: var(--color-primary); }
.diff { background: var(--color-surface); border: 1px solid var(--color-border); padding-inline: 14px; }
.diff[aria-pressed=true] { background: var(--color-primary-deep); color: white; border-color: transparent; }
table { table-layout: fixed; width: 100%; border-spacing: 0; text-align: center; overflow-wrap: anywhere; }
thead { position: sticky; top: calc(56px + var(--safe-top)); z-index: 1; }
thead th { position: relative; background: var(--color-surface); padding: 12px 6px 14px; vertical-align: bottom; }
thead th:first-child { border-top-left-radius: 18px; }
thead th:last-child { border-top-right-radius: 18px; }
thead a { display: block; }
thead a:hover { color: var(--color-primary); }
img { width: min(100%, 158px); height: auto; aspect-ratio: 1.2; object-fit: cover; border-radius: 14px; margin: 0 auto 10px; }
.remove { position: absolute; right: 6px; top: 6px; width: 32px; height: 32px; display: grid; place-items: center; background: #fff; border-radius: 50%; box-shadow: 0 2px 7px #38241920; }
.remove:hover { background: var(--color-primary-soft); }
tbody th { padding: 5px; font-size: 13px; background: var(--color-bg-deep); color: var(--color-text-soft); }
td { padding: 15px; background: var(--color-surface); vertical-align: top; }
td + td, th + th { border-left: 1px solid var(--color-divider); }
.price { color: var(--color-coral); font-size: clamp(17px, 3vw, 24px); font-weight: 800; }
.sold { color: var(--color-text-mute); }
p { margin-top: 16px; font-size: 13px; color: var(--color-text-soft); }
@media (max-width: 540px) {
  .comparison { padding-inline: 12px; font-size: 13px; }
  td { padding: 10px 6px; }
  img { max-width: 110px; }
  thead th { padding-top: 20px; }
}
@media (max-height: 580px) { thead { position: static; } }
</style>
