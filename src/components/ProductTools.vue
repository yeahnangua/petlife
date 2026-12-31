<script setup>
import { computed } from 'vue'
import { useCatalogStore } from '@/stores/catalog'
import IconSvg from './IconSvg.vue'
import PriceFilter from './PriceFilter.vue'

const props = defineProps({ filters: { type: Object, required: true } })
const emit = defineEmits(['update', 'reset'])
const store = useCatalogStore()
const priceLabel = computed(() => {
  const { minPrice: min, maxPrice: max } = props.filters
  if (min && max) return min === max ? '¥' + min : '¥' + min + ' – ¥' + max
  if (min) return '¥' + min + ' 起'
  return max ? '¥' + max + ' 以内' : ''
})
const selected = computed(() => {
  const { petType, categoryId, sort, available, keyword } = props.filters
  return props.filters.drops || categoryId || priceLabel.value || keyword || petType || sort || available
})
</script>

<template>
  <div class="tools">
    <div class="summary">
      <span role="status">{{ store.loading.products ? '搜索中…' : store.error.products ? '' : '共 ' + store.productPagination.total + ' 件' }}</span>
      <button v-if="selected" type="button" class="reset" @click="emit('reset')">全部重置</button>
    </div>
    <PriceFilter :min-price="filters.minPrice" :max-price="filters.maxPrice" @apply="emit('update', $event)" />
    <button type="button" class="stock" :aria-pressed="!!filters.available" @click="emit('update', { available: filters.available ? '' : '1' })">
      <IconSvg v-if="filters.available" name="check" :size="14" />仅看有货
    </button>
    <button type="button" class="stock" :aria-pressed="!!filters.drops" @click="emit('update', { drops: filters.drops ? '' : '1' })">
      <IconSvg v-if="filters.drops" name="check" :size="14" />近 7 天降价
    </button>
    <label>
      <select :value="filters.sort" aria-label="商品排序" @change="emit('update', { sort: $event.target.value })">
        <option value="">综合排序</option>
        <option value="popular">销量优先</option>
        <option value="rating">评分优先</option>
        <option value="priceAsc">价格从低到高</option>
        <option value="priceDesc">价格从高到低</option>
      </select>
      <IconSvg name="arrow-down" :size="15" />
    </label>
  </div>
  <div v-if="filters.categoryId || priceLabel || filters.keyword" class="applied">
    <button v-if="filters.categoryId" type="button" aria-label="移除分类" @click="emit('update', { category: '' })">
      <span>{{ store.loading.products || store.error.products ? '当前分类' : store.categoryName || '分类已失效' }}</span>
      <IconSvg name="close" :size="14" />
    </button>
    <button v-if="priceLabel" type="button" :aria-label="'移除价格筛选 ' + priceLabel" @click="emit('update', { minPrice: '', maxPrice: '' })">
      {{ priceLabel }} <IconSvg name="close" :size="14" />
    </button>
    <button v-if="filters.keyword" type="button" :aria-label="'移除关键词 ' + filters.keyword" @click="emit('update', { q: '' })">
      <span>{{ filters.keyword }}</span> <IconSvg name="close" :size="14" />
    </button>
  </div>
</template>

<style scoped>
.applied, .applied button, .tools, .tools label, .stock { display: flex; align-items: center; gap: 8px; }
.applied, .tools { font-size: 13px; flex-wrap: wrap; }
.applied { margin-top: -6px; }
.applied button {
  min-height: 34px; max-width: 100%; background: var(--color-primary-soft); padding: 0 12px; border-radius: 18px;
}
.applied span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.reset { min-height: 36px; font-weight: 650; color: var(--color-primary); }
.tools { color: var(--color-text-soft); }
.summary { display: flex; align-items: center; gap: 12px; margin-right: auto; font-variant-numeric: tabular-nums; }
.tools label { position: relative; }
.tools label svg { position: absolute; right: 8px; pointer-events: none; }
.tools select, .stock {
  cursor: pointer;
  background: white;
  border-radius: 20px;
  border: 1px solid var(--color-border);
  min-height: 36px;
  padding: 0 12px;
}
.tools select { padding-right: 28px; }
.stock { padding-inline: 16px; }
/* Keep the pill width stable when its checkmark and 4px gap appear. */
.stock[aria-pressed=true] { background: var(--color-primary-soft); color: var(--color-primary-deep); padding-inline: 7px; gap: 4px; }
@media (max-width: 700px) {
  .tools {
    display: grid;
    grid-template-columns: minmax(0, .78fr) minmax(0, 1fr) minmax(0, 1.18fr);
    gap: 8px;
  }
  .summary { grid-area: 1 / 1 / auto / 3; }
  .tools label { grid-area: 1 / 3; justify-self: end; }
  .tools select { padding: 0 26px 0 8px; border: 0; background: transparent; font-weight: 600; }
  .tools .stock, .tools :deep(.filter) { padding-inline: 4px; justify-content: center; min-height: 38px; }
}
@media (max-width: 370px) {
  .tools { gap: 6px; font-size: 12px; }
  .stock[aria-pressed=true] { gap: 2px; }
}
</style>
