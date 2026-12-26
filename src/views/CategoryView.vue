<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/EmptyState.vue'
import ProductCard from '@/components/ProductCard.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { gsap, useGsapMotion } from '@/composables/useGsapMotion'
import { useDragScroll } from '@/composables/useDragScroll'
import { primaryCategories } from '@/content/catalog'
import { useCatalogStore } from '@/stores/catalog'

const route = useRoute()
const router = useRouter()
const catalogStore = useCatalogStore()
const motionRoot = ref(null)
const categoryIntroComplete = ref(false)
const categoryIntroPending = ref(false)
let pendingCategoryResults = false

const activePrimary = ref(route.query.pet || 'cat')
const activeSecondary = ref('')
const {
  scroller: chipScroller,
  isDragging: isDraggingChips,
  startDrag: startChipDrag,
  drag: dragChips,
  endDrag: endChipDrag,
  blockClickAfterDrag
} = useDragScroll()

watch(
  () => route.query.pet,
  (value) => {
    activePrimary.value = value || 'cat'
  }
)

const secondaryOptions = computed(() => catalogStore.categoriesByPetType(activePrimary.value))
const isInitialProductLoad = computed(() => catalogStore.loading.products && catalogStore.productList.length === 0)
const categoryResultKey = computed(() => [
  activePrimary.value,
  activeSecondary.value,
  catalogStore.productList.map((product) => product.id).join(',')
].join(':'))

useGsapMotion(
  motionRoot,
  ({ gsap }) => {
    categoryIntroComplete.value = false
    categoryIntroPending.value = true

    const gridItems = gsap.utils.toArray('.category__grid > *')
    if (gridItems.length) {
      gsap.set(gridItems, { autoAlpha: 0, y: 24, scale: 0.95 })
    }

    function releaseCategoryCards() {
      const currentGridItems = gsap.utils.toArray('.category__grid > *')
      const shouldAnimatePendingResults = pendingCategoryResults
        && currentGridItems.some((item) => !gridItems.includes(item))

      categoryIntroComplete.value = true
      categoryIntroPending.value = false
      pendingCategoryResults = false

      if (shouldAnimatePendingResults) {
        animateCategoryResults()
      }
    }

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })

    tl
      .from('.category__head', { autoAlpha: 0, y: 16, duration: 0.42 })
      .from('.category__rail', { autoAlpha: 0, x: -16, scale: 0.96, duration: 0.45 }, '-=0.18')
      .from('.category__chips', { autoAlpha: 0, y: 12, duration: 0.32 }, '-=0.24')
      .call(releaseCategoryCards, null, '<0.14')

    if (gridItems.length) {
      tl.to(gridItems, {
        autoAlpha: 1,
        y: 0,
        scale: 1,
        duration: 0.46,
        stagger: 0.05,
        ease: 'back.out(1.2)',
        clearProps: 'transform,opacity,visibility'
      }, '<0.02')
    }
  }
)

watch(categoryResultKey, animateCategoryResults, { flush: 'post' })

watch(
  [secondaryOptions, () => route.query.category],
  ([options, routeCategory]) => {
    const resolvedCategoryId = catalogStore.resolveCategoryId(routeCategory, activePrimary.value)

    if (resolvedCategoryId && options.find((item) => item.id === resolvedCategoryId)) {
      activeSecondary.value = resolvedCategoryId
      return
    }

    if (!options.find((item) => item.id === activeSecondary.value)) {
      activeSecondary.value = options[0]?.id ?? ''
    }
  },
  { immediate: true }
)

watch(
  [activePrimary, activeSecondary],
  ([petType, categoryId]) => {
    catalogStore.fetchProductList({
      petType,
      categoryId,
      page: 1,
      pageSize: 20
    })
  },
  { immediate: true }
)

watch(activeSecondary, () => {
  nextTick(() => {
    const activeChip = chipScroller.value?.querySelector('.category__chip--active')
    activeChip?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'center' })
  })
})

function setPrimary(id) {
  activePrimary.value = id
  router.replace({ path: '/category', query: { pet: id } })
}

function setSecondary(id) {
  activeSecondary.value = id
  router.replace({ path: '/category', query: { pet: activePrimary.value, category: id } })
}

async function animateCategoryResults() {
  if (!motionRoot.value || import.meta.env.MODE === 'test' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return
  }

  await nextTick()
  const gridItems = motionRoot.value.querySelectorAll('.category__grid > *')
  if (!gridItems.length) return

  if (!categoryIntroComplete.value) {
    pendingCategoryResults = true
    gsap.set(gridItems, { autoAlpha: 0, y: 24, scale: 0.95 })
    return
  }

  gsap.fromTo(
    gridItems,
    { autoAlpha: 0, y: 24, scale: 0.95 },
    {
      autoAlpha: 1,
      y: 0,
      scale: 1,
      duration: 0.42,
      stagger: 0.05,
      ease: 'power3.out',
      overwrite: true,
      clearProps: 'transform,opacity,visibility'
    }
  )
}
</script>

<template>
  <div
    ref="motionRoot"
    class="category" data-restore-list="category" :aria-busy="catalogStore.loading.products"
    :class="{ 'category--intro-pending': categoryIntroPending }"
  >
    <header class="category__head page-pad">
      <router-link class="category__search button-secondary" to="/products">搜索商品</router-link>
      <h1 class="category__title font-display">分类选购</h1>
    </header>

    <div class="category__layout page-pad">
      <aside class="category__rail">
        <button
          v-for="item in primaryCategories"
          :key="item.id"
          type="button"
          class="category__primary"
          :aria-pressed="activePrimary === item.id"
          :class="{ 'category__primary--active': activePrimary === item.id }"
          @click="setPrimary(item.id)"
        >
          <span class="category__primary-emoji">{{ item.emoji }}</span>
          <span>{{ item.label }}</span>
        </button>
      </aside>

      <section class="category__content">
        <div
          ref="chipScroller"
          class="category__chips hide-scroll"
          :class="{ 'category__chips--dragging': isDraggingChips }"
          role="group"
          aria-label="商品二级分类"
          data-draggable-scroll="true"
          @pointerdown="startChipDrag"
          @pointermove="dragChips"
          @pointerup="endChipDrag"
          @pointercancel="endChipDrag"
          @pointerleave="endChipDrag"
          @click.capture="blockClickAfterDrag"
        >
          <button
            v-for="item in secondaryOptions"
            :key="item.id"
            type="button"
            class="category__chip"
            :aria-pressed="activeSecondary === item.id"
            :class="{ 'category__chip--active': activeSecondary === item.id }"
            @click="setSecondary(item.id)"
          >
            {{ item.label || item.name }}
          </button>
        </div>

        <div v-if="isInitialProductLoad" class="category__grid">
          <SkeletonBlock variant="card" />
          <SkeletonBlock variant="card" />
        </div>
        <EmptyState
          v-else-if="catalogStore.error.products"
          title="分类加载失败"
          :description="catalogStore.error.products"
          action-label="重试"
          @action="catalogStore.fetchProductList({ petType: activePrimary, categoryId: activeSecondary, page: 1, pageSize: 20 })"
        />
        <EmptyState
          v-else-if="!catalogStore.productList.length"
          icon="box"
          title="这个分类还没有商品"
          description="换个分类看看，或者稍后再来。"
          action-label="查看全部"
          @action="router.push('/products')"
        />
        <div v-else class="category__results" :inert="catalogStore.loading.products">
          <div class="category__grid">
            <ProductCard
              v-for="product in catalogStore.productList"
              :key="product.id"
              :product="product"
            />
          </div>
          <router-link v-if="catalogStore.productPagination.totalPages > 1" class="button-secondary category__all"
            :to="{ path: '/products', query: { pet: activePrimary, category: activeSecondary } }">
            查看全部 {{ catalogStore.productPagination.total }} 件
          </router-link>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.category {
  padding-bottom: var(--space-6);
}

.category__head {
  padding-top: calc(var(--safe-top) + var(--space-5));
  padding-bottom: var(--space-4);
}

.category__eyebrow {
  color: var(--color-primary);
  font-size: var(--text-2xs);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-wider);
}

.category__title {
  margin-top: 2px;
  font-size: var(--text-3xl);
  font-weight: var(--weight-semibold);
}

.category__head,
.category__rail,
.category__chips,
.category__grid > * {
  will-change: transform, opacity;
}

.category__layout {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}

.category__rail {
  position: sticky;
  top: var(--space-4);
  display: grid;
  gap: var(--space-2);
  padding: var(--space-2);
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  box-shadow: var(--shadow-xs);
}

.category__primary {
  display: grid;
  justify-items: center;
  gap: 4px;
  padding: var(--space-3) 0;
  border-radius: var(--radius-md);
  color: var(--color-text-soft);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  transition: background-color var(--dur-base) var(--ease-out), color var(--dur-base) var(--ease-out), transform var(--dur-fast) var(--ease-spring);
}

.category__primary:active {
  transform: scale(0.94);
}

.category__primary--active {
  background: var(--color-primary-deep);
  color: var(--color-text-invert);
  box-shadow: var(--shadow-brand);
}

.category__primary-emoji {
  font-size: var(--text-lg);
}

.category__content {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
}

.category__chips {
  display: flex;
  gap: var(--space-2);
  max-width: 100%;
  min-width: 0;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-behavior: smooth;
  scroll-padding-inline: var(--space-3);
  touch-action: pan-y;
  cursor: grab;
  mask-image: linear-gradient(90deg, transparent 0, #000 10px, #000 calc(100% - 22px), transparent 100%);
  padding-bottom: 2px;
  user-select: none;
  -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 10px, #000 calc(100% - 22px), transparent 100%);
  -webkit-overflow-scrolling: touch;
}

.category__chips--dragging {
  cursor: grabbing;
  scroll-behavior: auto;
}

.category__chip {
  flex-shrink: 0;
  min-height: 32px;
  padding: 0 var(--space-3);
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-text-soft);
  font-size: var(--text-sm);
  transition: all var(--dur-base) var(--ease-out);
}

.category__chip--active {
  border-color: var(--color-primary-soft);
  background: var(--color-primary-tint);
  color: var(--color-primary-deep);
  font-weight: var(--weight-semibold);
}

.category__results {
  position: relative;
  display: grid;
  gap: var(--space-2);
}

.category__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
}

.category--intro-pending .category__grid > * {
  opacity: 0;
  visibility: hidden;
  transform: translateY(24px) scale(0.95);
}
.category__search { float: right; min-height: 38px; }
@media (min-width: 680px) {
  .category__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
  .category__layout { grid-template-columns: 116px minmax(0, 1fr); }
}
@media (min-width: 1050px) {
  .category__grid { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 20px; }
}
.category__head { display: flex; align-items: center; justify-content: space-between; }
.category__search { order: 1; font-size: 14px; min-height: 40px; }
.category__all { margin-top: 20px; }
@media (max-width: 580px) {
  .category__layout { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  .category__rail { position: static; grid-template-columns: repeat(3, 1fr); padding: 5px; }
  .category__primary { display: flex; align-items: center; min-height: 42px; gap: 6px; padding: 6px; justify-content: center; }
  .category__primary-emoji { font-size: 18px; }
}
</style>
