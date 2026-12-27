<script setup>
import { computed, ref, watch } from 'vue'
import EmptyState from '@/components/EmptyState.vue'
import ProductCard from '@/components/ProductCard.vue'
import CompareTray from '@/components/CompareTray.vue'
import ProductPager from '@/components/ProductPager.vue'
import ProductTools from '@/components/ProductTools.vue'
import IconSvg from '@/components/IconSvg.vue'
import ChipSwitch from '@/components/ChipSwitch.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { gsap, useGsapMotion, shouldSkipMotion } from '@/composables/useGsapMotion'
import { useDragScroll } from '@/composables/useDragScroll'
import { useProductBrowser } from '@/composables/useProductBrowser'
import { productPets } from '@/content/catalog'

const { store, filters, activePet, activeId, load, update, clear, followCategory } = useProductBrowser()
const { scroller, isDragging, startDrag, drag, endDrag, blockClickAfterDrag } = useDragScroll()
const motionRoot = ref(null)
const categories = computed(() => [
  { id: '', label: '全部分类', count: store.categoryTotal },
  ...store.categories
])

followCategory(scroller)

useGsapMotion(motionRoot, ({ gsap }) => {
  gsap.from('.category__head, .category__chips', {
    y: 8, autoAlpha: 0.65, duration: 0.24, stagger: 0.04, ease: 'power2.out',
    clearProps: 'transform,opacity,visibility'
  })
})

// Keep real results visible and interactive even if delivery overlaps the intro.
const categoryResultKey = computed(() => store.productList)
watch(categoryResultKey, animateCategoryResults, { flush: 'post' })
function animateCategoryResults(items, _, cleanup) {
  if (!items.length || shouldSkipMotion(motionRoot.value)) return
  const cards = motionRoot.value.querySelectorAll('.category__grid > *')
  if (!cards.length) return
  const tween = gsap.fromTo(cards, { autoAlpha: 0.72, y: 8 }, {
    autoAlpha: 1, y: 0, duration: 0.22, stagger: { amount: 0.12 },
    overwrite: 'auto', ease: 'power2.out', clearProps: 'transform,opacity,visibility'
  })
  cleanup(() => tween.revert())
}
</script>

<template>
  <div ref="motionRoot" class="category page-pad" data-restore-list="category" :aria-busy="store.loading.products">
    <header class="category__head">
      <h1 class="font-display">分类选购</h1>
      <ChipSwitch v-model="activePet" :options="productPets" />
      <nav aria-label="选购快捷入口">
        <router-link class="search" :to="{ path: '/products', query: { ...$route.query, page: undefined } }">
          <IconSvg name="search" :size="18" />搜索商品
        </router-link>
        <router-link class="cart" to="/cart" aria-label="购物车"><IconSvg name="cart" :size="21" /></router-link>
      </nav>
    </header>

    <div ref="scroller" class="category__chips hide-scroll" :class="{ 'category__chips--dragging': isDragging }"
      role="group" aria-label="商品二级分类" data-draggable-scroll="true"
      @pointerdown="$event.pointerType !== 'touch' && startDrag($event)"
      @pointermove="drag" @pointerup="endDrag" @pointercancel="endDrag" @pointerleave="endDrag"
      @click.capture="blockClickAfterDrag">
      <button v-for="item in categories" :key="item.id" type="button" class="category__chip"
        :aria-pressed="activeId === item.id" :aria-label="item.label + '，' + item.count + ' 件'"
        @click="update({ category: item.id })">
        <span class="category__art">
          <img v-if="item.cover" :src="item.cover" width="72" height="72" alt="" draggable="false" />
          <IconSvg v-else name="category" :size="26" />
        </span>
        <span class="category__name">{{ item.label }}</span>
        <small>{{ item.count }} 件</small>
      </button>
    </div>

    <ProductTools :filters="filters" @update="update" @reset="clear" />
    <div v-if="store.loading.products && !store.productList.length" class="category__grid">
      <SkeletonBlock v-for="n in 4" :key="n" variant="card" />
    </div>
    <EmptyState v-else-if="store.error.products" title="分类加载失败" :description="store.error.products"
      action-label="重试" @action="load" />
    <EmptyState v-else-if="!store.productList.length" icon="box"
      :title="activeId && !store.categoryName ? '这个分类已失效' : '暂时没有符合筛选的商品'"
      description="换个分类看看，或者尝试放宽筛选条件。" :action-label="activeId ? '清除分类' : '清空筛选'"
      @action="activeId ? update({ category: '' }) : clear()" />
    <div v-else class="category__grid" :inert="store.loading.products">
      <ProductCard v-for="product in store.productList" :key="product.id" :product="product" comparable />
    </div>
    <ProductPager v-if="!store.loading.products" :pagination="store.productPagination" @change="update({ page: $event })" />
    <CompareTray />
  </div>
</template>

<style scoped>
.category { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; padding-block: calc(var(--safe-top) + 16px) 24px; }
.category__head { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 28px; }
.category__head h1 { font-size: clamp(24px, 3vw, 32px); }
.category__head nav, .category__head a { display: flex; align-items: center; gap: 8px; }
.category__head nav { margin-left: auto; }
.category__head a { min-height: 40px; border-radius: 24px; background: white; border: 1px solid var(--color-border); padding: 0 15px; font-size: 14px; }
.category__head .cart { padding: 0 9px; }
.category__chips {
  display: flex; position: relative; gap: 8px; overflow-x: auto; padding: 4px; margin: -4px;
  overscroll-behavior-x: contain; user-select: none; cursor: grab; scroll-padding-inline: 6px;
}
.category__chips--dragging, .category__chips--dragging .category__chip { cursor: grabbing; }
.category__chip {
  flex: 1 0 68px; display: flex; flex-direction: column; align-items: center; gap: 4px;
  border-radius: 16px; padding-block: 4px; font-size: 13px; font-weight: 650;
}
.category__art {
  display: grid; place-items: center; width: 52px; height: 52px; border-radius: 50%;
  background: var(--color-primary-soft); transition: box-shadow var(--dur-base);
}
.category__art img { width: 100%; height: 100%; border-radius: inherit; object-fit: cover; }
.category__name { max-width: 68px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; margin-top: 5px; }
.category__chip small { color: var(--color-text-soft); font-size: 12px; line-height: 1.2; font-weight: 500; }
.category__chip[aria-pressed=true] { color: var(--color-primary); }
.category__chip[aria-pressed=true] .category__art { box-shadow: 0 0 0 3px var(--color-bg), 0 0 0 5px var(--brand-orange); }
.category__chip[aria-pressed=true]:first-child .category__art { background: var(--color-primary-deep); color: white; }
.category__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
@media (max-width: 740px) {
  .category { gap: 14px; }
  .category__head :deep(.chip-switch) { width: 100%; order: 1; }
  .category__head :deep(.chip-switch__chip) { flex: 1; justify-content: center; min-height: 36px; padding: 0 5px; font-size: 14px; }
}
@media (min-width: 660px) {
  .category__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }
  .category__chips { display: grid; grid-template-columns: repeat(auto-fit, minmax(88px, 1fr)); gap: 12px; }
  .category__art { width: 68px; height: 68px; }
  .category__name { max-width: 88px; font-size: 15px; }
}
@media (min-width: 960px) {
  .category__head .cart { display: none; }
  .category__grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@media (hover: hover) {
  .category__chip:hover, .category__head a:hover { color: var(--color-primary); }
  .category__chip:hover .category__art { outline: 2px solid var(--color-primary-soft); outline-offset: 3px; }
}
</style>
