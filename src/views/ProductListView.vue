<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/EmptyState.vue'
import ProductCard from '@/components/ProductCard.vue'
import ChipSwitch from '@/components/ChipSwitch.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import IconSvg from '@/components/IconSvg.vue'
import { gsap, useGsapMotion } from '@/composables/useGsapMotion'
import { useCatalogStore } from '@/stores/catalog'

const route = useRoute()
const router = useRouter()
const catalogStore = useCatalogStore()
const motionRoot = ref(null)

const petOptions = [
  { value: '', label: '全部' },
  { value: 'cat', label: '猫咪' },
  { value: 'dog', label: '狗狗' }
]

function replaceQuery(nextQuery) {
  const mergedQuery = {
    ...route.query,
    ...nextQuery
  }

  Object.keys(mergedQuery).forEach((key) => {
    if (mergedQuery[key] === '' || mergedQuery[key] === undefined || mergedQuery[key] === null) {
      delete mergedQuery[key]
    }
  })

  router.replace({ path: '/products', query: mergedQuery })
}

const activePet = computed({
  get: () => ['dog', 'cat'].includes(route.query.pet) ? route.query.pet : '',
  set: (value) => replaceQuery({ pet: value, category: '', page: '' })
})

const activeCategory = computed(() => route.query.category || '')
const currentPage = computed(() => Math.max(1, Math.min(100000, Math.trunc(Number(route.query.page)) || 1)))
const activeCategoryId = computed(() => catalogStore.resolveCategoryId(activeCategory.value, activePet.value))
const productListKey = computed(() => catalogStore.productList.map((product) => product.id).join(','))

const filterChips = computed(() => activePet.value ? catalogStore.categoriesByPetType(activePet.value) : catalogStore.categories)

useGsapMotion(
  motionRoot,
  ({ gsap }) => {
    gsap.timeline({ defaults: { ease: 'power3.out' } })
      .from('.plist__head', { autoAlpha: 0, y: 16, duration: 0.42 })
      .from('.plist__filter', { autoAlpha: 0, y: 12, scale: 0.9, duration: 0.28, stagger: 0.035 }, '-=0.18')
      .from('.plist__grid > *', {
        autoAlpha: 0,
        y: 28,
        scale: 0.94,
        rotationX: 8,
        duration: 0.5,
        stagger: { each: 0.06, from: 'start' },
        ease: 'back.out(1.25)'
      }, '-=0.08')
  }
)

watch(productListKey, animateProductGrid, { flush: 'post' })

const keyword = computed(() => typeof route.query.q === 'string' ? route.query.q.trim().slice(0, 80) : '')
const input = ref('')
watch(keyword, (value) => { input.value = value }, { immediate: true })
const sort = computed(() => ['popular', 'priceAsc', 'priceDesc', 'rating'].includes(route.query.sort) ? route.query.sort : '')
const available = computed(() => route.query.available === '1')
const filters = computed(() => ({
  petType: activePet.value,
  categoryId: activeCategoryId.value,
  keyword: keyword.value,
  available: available.value ? '1' : '',
  sort: sort.value,
  page: currentPage.value,
  pageSize: 12
}))

watch(filters, loadProducts, { immediate: true })

function loadProducts() {
  catalogStore.fetchProductList(filters.value)
}

function search() {
  replaceQuery({ q: input.value.trim(), page: '' })
}

function clearFilters() {
  input.value = ''
  router.replace('/products')
}

function setCategory(value) {
  replaceQuery({ category: value, page: '' })
}

function goToPage(page) {
  replaceQuery({ page })
}

async function animateProductGrid() {
  if (!motionRoot.value || import.meta.env.MODE === 'test' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return
  }

  await nextTick()
  gsap.from(motionRoot.value.querySelectorAll('.plist__grid > *'), {
    autoAlpha: 0,
    y: 24,
    scale: 0.95,
    duration: 0.42,
    stagger: 0.05,
    ease: 'power3.out',
    overwrite: true
  })
}
</script>

<template>
  <div ref="motionRoot" class="plist page-pad">
    <section class="plist__head">
      <div>
        <p class="plist__eyebrow">精选目录</p>
        <h2 class="plist__title font-display">挑点好物</h2>
      </div>
      <ChipSwitch v-model="activePet" :options="petOptions" />
    </section>

    <form class="plist__search" role="search" @submit.prevent="search">
      <IconSvg name="search" :size="20" />
      <input v-model="input" type="search" enterkeyhint="search" maxlength="80" aria-label="搜索商品" placeholder="搜索商品、品类或标签" />
      <button type="button" aria-label="拍照搜商品" @click="router.push('/search')"><IconSvg name="camera" :size="22" /></button>
      <button class="button-primary" type="submit">搜索</button>
    </form>

    <section class="plist__filters hide-scroll" aria-label="商品分类">
      <button
        type="button"
        class="plist__filter"
        :class="{ 'plist__filter--active': !activeCategoryId }"
        @click="setCategory('')"
      >
        全部
      </button>
      <button
        v-for="chip in filterChips"
        :key="chip.id"
        type="button"
        class="plist__filter"
        :class="{ 'plist__filter--active': activeCategoryId === chip.id }"
        @click="setCategory(chip.id)"
      >
        {{ chip.label || chip.name }}
      </button>
    </section>

    <section class="plist__tools">
      <span role="status">{{ catalogStore.loading.products ? '搜索中…' : `共 ${catalogStore.productPagination.total} 件` }}</span>
      <button type="button" class="stock" :aria-pressed="available" @click="replaceQuery({ available: available ? '' : '1', page: '' })">
        <IconSvg v-if="available" name="check" :size="15" /> 仅看有货
      </button>
      <label>
        <select :value="sort" aria-label="商品排序" @change="replaceQuery({ sort: $event.target.value, page: '' })">
          <option value="">综合排序</option>
          <option value="popular">销量优先</option>
          <option value="rating">评分优先</option>
          <option value="priceAsc">价格从低到高</option>
          <option value="priceDesc">价格从高到低</option>
        </select>
        <IconSvg name="arrow-down" :size="15" />
      </label>
    </section>
    <div v-if="catalogStore.loading.products" class="plist__grid">
      <SkeletonBlock variant="card" />
      <SkeletonBlock variant="card" />
      <SkeletonBlock variant="card" />
      <SkeletonBlock variant="card" />
    </div>
    <EmptyState
      v-else-if="catalogStore.error.products"
      title="商品列表加载失败"
      :description="catalogStore.error.products"
      action-label="重试"
      @action="loadProducts"
    />
    <EmptyState
      v-else-if="!catalogStore.productList.length"
      icon="box"
      title="暂时没有符合筛选的商品"
      description="换个分类或者宠物类型试试看。"
      action-label="清空筛选"
      @action="clearFilters"
    />
    <div v-else class="plist__grid">
      <ProductCard
        v-for="product in catalogStore.productList"
        :key="product.id"
        :product="product"
      />
    </div>

    <nav
      v-if="!catalogStore.loading.products && catalogStore.productPagination.totalPages > 1"
      class="plist__pager"
      aria-label="分页"
    >
      <button
        type="button"
        class="plist__pager-btn"
        :disabled="catalogStore.productPagination.page <= 1"
        aria-label="上一页"
        @click="goToPage(catalogStore.productPagination.page - 1)"
      >
        <IconSvg name="back" :size="16" :stroke="2.2" />
      </button>
      <span class="plist__pager-info">
        <strong class="font-display">{{ catalogStore.productPagination.page }}</strong>
        / {{ catalogStore.productPagination.totalPages }}
      </span>
      <button
        type="button"
        class="plist__pager-btn"
        :disabled="catalogStore.productPagination.page >= catalogStore.productPagination.totalPages"
        aria-label="下一页"
        @click="goToPage(catalogStore.productPagination.page + 1)"
      >
        <IconSvg name="arrow-right" :size="16" :stroke="2.2" />
      </button>
    </nav>
  </div>
</template>

<style scoped>
.plist {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
  padding-top: var(--space-2);
  padding-bottom: var(--space-6);
}

.plist__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
}

.plist__eyebrow {
  color: var(--color-primary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  letter-spacing: var(--tracking-wider);
}

.plist__title {
  margin-top: 2px;
  font-size: var(--text-2xl);
  font-weight: var(--weight-semibold);
}

.plist__filters {
  display: flex;
  gap: var(--space-2);
  overflow-x: auto;
  padding-bottom: 2px;
}

.plist__filter {
  flex-shrink: 0;
  min-height: 34px;
  padding: 0 var(--space-4);
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-text-soft);
  font-size: var(--text-sm);
  transition: all var(--dur-base) var(--ease-out);
}

.plist__filter--active {
  border-color: var(--color-primary-deep);
  background: var(--color-primary-deep);
  color: var(--color-text-invert);
  font-weight: var(--weight-semibold);
}

.plist__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.plist__pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-5);
  padding: var(--space-2) 0;
}

.plist__pager-btn {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-text);
  box-shadow: var(--shadow-xs);
  transition: transform var(--dur-fast) var(--ease-spring), opacity var(--dur-base) var(--ease-out);
}

.plist__pager-btn:active {
  transform: scale(0.9);
}

.plist__pager-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
  transform: none;
}

.plist__pager-info {
  color: var(--color-text-mute);
  font-size: var(--text-sm);
}

.plist__pager-info strong {
  color: var(--color-text);
  font-size: var(--text-lg);
}
.plist__head { flex-wrap: wrap; }
.plist__search, .plist__tools, .plist__tools label, .stock {
  display: flex;
  align-items: center;
  gap: 10px;
}
.plist__search {
  padding: 5px 5px 5px 16px;
  background: white;
  border-radius: 30px;
  border: 1px solid var(--color-border);
}
.plist__search:focus-within { border-color: var(--color-primary); }
.plist__search input { min-width: 0; width: 100%; font-size: 16px; }
.plist__search button { display: grid; place-items: center; min-height: 38px; min-width: 34px; flex: none; }
.plist__tools { font-size: 13px; color: var(--color-text-soft); flex-wrap: wrap; }
.plist__tools span { margin-right: auto; }
.plist__tools label { position: relative; }
.plist__tools label svg { position: absolute; right: 8px; pointer-events: none; }
.plist__tools select, .stock {
  cursor: pointer;
  background: white;
  border-radius: 20px;
  border: 1px solid var(--color-border);
  min-height: 36px;
  padding: 0 12px;
}
.plist__tools select { padding-right: 28px; }
.stock[aria-pressed="true"] { background: var(--color-primary-soft); color: var(--color-primary-deep); gap: 4px; }
@media (max-width: 380px) {
  .plist__tools { gap: 6px; font-size: 12px; }
  .stock { padding-inline: 8px; }
}
@media (min-width: 660px) {
  .plist__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }
  .plist__filters { flex-wrap: wrap; }
}
@media (min-width: 980px) {
  .plist__grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
</style>
