<script setup>
import { ref, watch } from 'vue'
import EmptyState from '@/components/EmptyState.vue'
import CompareTray from '@/components/CompareTray.vue'
import ProductCard from '@/components/ProductCard.vue'
import ChipSwitch from '@/components/ChipSwitch.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import CatalogSearch from '@/components/CatalogSearch.vue'
import ProductTools from '@/components/ProductTools.vue'
import ProductPager from '@/components/ProductPager.vue'
import { productPets } from '@/content/catalog'
import { useProductBrowser } from '@/composables/useProductBrowser'

const { store, filters, activePet, activeId, load, update, clear, followCategory } = useProductBrowser()
const input = ref('')
const chips = ref(null)
watch(() => filters.value.keyword, value => { input.value = value }, { immediate: true })
followCategory(chips)

function reset() {
  input.value = ''
  clear()
}
</script>

<template>
  <div class="plist page-pad" data-restore-list="product-list" :aria-busy="store.loading.products">
    <header class="plist__head">
      <h2 class="font-display">挑点好物</h2>
      <ChipSwitch v-model="activePet" :options="productPets" />
    </header>

    <CatalogSearch v-model="input" expanded :filters="filters" @search="update({ q: $event })" />
    <div ref="chips" class="plist__filters hide-scroll" role="group" aria-label="商品分类">
      <button type="button" :aria-pressed="!activeId" @click="update({ category: '' })">
        全部分类 <small>{{ store.categoryTotal }}</small>
      </button>
      <button v-for="chip in store.categories" :key="chip.id" type="button"
        :aria-pressed="activeId === chip.id" @click="update({ category: chip.id })">
        {{ chip.label }} <small>{{ chip.count }}</small>
      </button>
    </div>

    <ProductTools :filters="filters" @update="update" @reset="reset" />
    <div v-if="store.loading.products" class="plist__grid">
      <SkeletonBlock v-for="n in 4" :key="n" variant="card" />
    </div>
    <EmptyState v-else-if="store.error.products" title="商品列表加载失败" :description="store.error.products"
      action-label="重试" @action="load" />
    <EmptyState v-else-if="!store.productList.length" icon="box"
      :title="activeId && !store.categoryName ? '这个分类已失效' : '暂时没有符合筛选的商品'"
      description="换个分类或者宠物类型试试看。" :action-label="activeId ? '清除分类' : '清空筛选'"
      @action="activeId ? update({ category: '' }) : reset()" />
    <div v-else class="plist__grid">
      <ProductCard v-for="product in store.productList" :key="product.id" :product="product" comparable />
    </div>
    <ProductPager v-if="!store.loading.products" :pagination="store.productPagination" @change="update({ page: $event })" />
    <CompareTray />
  </div>
</template>

<style scoped>
.plist { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; padding-block: 8px 24px; }
.plist__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.plist__head h2 { font-size: 24px; }
.plist__filters { position: relative; display: flex; gap: 8px; overflow-x: auto; padding: 3px; margin: -3px; }
.plist__filters button {
  flex-shrink: 0; min-height: 36px; padding: 0 14px; border: 1px solid var(--color-border-soft);
  border-radius: 22px; background: white; color: var(--color-text-soft); font-size: 13px;
}
.plist__filters small { font-size: 12px; margin-left: 3px; font-variant-numeric: tabular-nums; }
.plist__filters [aria-pressed=true] {
  border-color: var(--color-primary-deep); background: var(--color-primary-deep); color: white; font-weight: 650;
}
.plist__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
@media (prefers-reduced-motion: no-preference) {
  .plist__grid > .product-card { animation: show-product .22s ease-out; }
  @keyframes show-product { from { opacity: .7; transform: translateY(5px); } }
}
@media (max-width: 460px) {
  .plist__head :deep(.chip-switch) { flex: 1; }
  .plist__head :deep(.chip-switch__chip) { flex: 1; min-width: 46px; justify-content: center; padding-inline: 5px; }
}
@media (min-width: 660px) {
  .plist__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }
  .plist__filters { flex-wrap: wrap; }
}
@media (min-width: 980px) {
  .plist__grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
</style>
