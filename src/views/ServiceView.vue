<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/EmptyState.vue'
import ChosenOpening from '@/components/ChosenOpening.vue'
import ServiceCard from '@/components/ServiceCard.vue'
import ChipSwitch from '@/components/ChipSwitch.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import IconSvg from '@/components/IconSvg.vue'
import { gsap, useGsapMotion } from '@/composables/useGsapMotion'
import { useDragScroll } from '@/composables/useDragScroll'
import { serviceCategories } from '@/content/catalog'
import { useCatalogStore } from '@/stores/catalog'
import { useProfileStore } from '@/stores/profile'

const route = useRoute()
const router = useRouter()
const catalogStore = useCatalogStore()
const profileStore = useProfileStore()
const motionRoot = ref(null)
const serviceIntroComplete = ref(false)
const serviceIntroPending = ref(false)
let pendingServiceResults = false

const petOptions = [
  { value: 'cat', label: '猫咪' },
  { value: 'dog', label: '狗狗' }
]

const guarantees = [
  { icon: 'location', label: '自选门店' },
  { icon: 'clock', label: '查看时段余量' },
  { icon: 'paw', label: '关联宠物档案' }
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

  router.replace({ path: '/service', query: mergedQuery })
}

const activePet = computed({
  get: () => ['cat', 'dog'].includes(route.query.pet) ? route.query.pet : profileStore.activePetType,
  set: (value) => {
    profileStore.setPetType(value)
    replaceQuery({ pet: value, page: '' })
  }
})

const activeCategory = computed({
  get: () => serviceCategories.find(item => item.id === route.query.category)?.id || '',
  set: (value) => replaceQuery({ category: value, page: '' })
})

const currentPage = computed(() => Math.max(1, Math.min(100000, Math.trunc(Number(route.query.page)) || 1)))
const maxMinutes = computed(() => ['30', '60', '90'].includes(route.query.minutes) ? route.query.minutes : '')
const sort = computed(() => ['priceAsc', 'duration'].includes(route.query.sort) ? route.query.sort : '')
const keyword = computed(() => typeof route.query.q === 'string' ? route.query.q.trim().slice(0, 80) : '')
const input = ref('')
watch(keyword, value => { input.value = value }, { immediate: true })
const filters = computed(() => ({
  petType: activePet.value,
  category: activeCategory.value,
  page: currentPage.value,
  pageSize: 20,
  maxMinutes: maxMinutes.value,
  sort: sort.value,
  keyword: keyword.value
}))
function reset() {
  input.value = ''
  replaceQuery({ q: '', page: '', category: '', minutes: '', sort: '' })
}
async function load() {
  const requested = filters.value
  await catalogStore.fetchServiceList(requested)
  const pages = catalogStore.servicePagination.totalPages
  if (route.path === '/service' && requested === filters.value &&
      !catalogStore.error.services && requested.page > Math.max(1, pages)) {
    replaceQuery({ page: pages > 1 ? pages : '' })
  }
}
const calendarLink = computed(() => ({
  path: '/openings',
  query: {
    pet: activePet.value, q: keyword.value || undefined, category: activeCategory.value || undefined,
    minutes: maxMinutes.value || undefined, sort: sort.value || undefined, date: route.query.date
  }
}))
const isInitialServiceLoad = computed(() => catalogStore.loading.services && catalogStore.serviceList.length === 0)
const serviceListKey = computed(() => [
  activePet.value,
  activeCategory.value,
  currentPage.value,
  catalogStore.serviceList.map((serviceItem) => serviceItem.id).join(',')
].join(':'))
const {
  scroller: categoryScroller,
  isDragging: isDraggingCategories,
  startDrag: startCategoryDrag,
  drag: dragCategories,
  endDrag: endCategoryDrag,
  blockClickAfterDrag: blockCategoryClickAfterDrag
} = useDragScroll()

useGsapMotion(
  motionRoot,
  ({ gsap }) => {
    serviceIntroComplete.value = false
    serviceIntroPending.value = true

    const serviceItems = gsap.utils.toArray('.service__list > *')
    if (serviceItems.length) {
      gsap.set(serviceItems, { autoAlpha: 0, y: 24, scale: 0.96 })
    }

    const pager = gsap.utils.toArray('.service__pager')

    function releaseServiceCards() {
      const currentServiceItems = gsap.utils.toArray('.service__list > *')
      const shouldAnimatePendingResults = pendingServiceResults
        && currentServiceItems.some((item) => !serviceItems.includes(item))

      serviceIntroComplete.value = true
      serviceIntroPending.value = false
      pendingServiceResults = false

      if (shouldAnimatePendingResults) {
        animateServiceResults()
      }
    }

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })

    tl
      .from('.service__head', { autoAlpha: 0, y: 18, duration: 0.45 })
      .from('.service__guarantee-item', { autoAlpha: 0, y: 10, scale: 0.92, duration: 0.3, stagger: 0.05 }, '-=0.16')
      .from('.service__categories', { autoAlpha: 0, y: 12, scale: 0.97, duration: 0.34 }, '-=0.14')
      .call(releaseServiceCards, null, '<0.14')

    if (serviceItems.length) {
      tl.to(serviceItems, {
        autoAlpha: 1,
        y: 0,
        scale: 1,
        duration: 0.48,
        stagger: 0.06,
        ease: 'back.out(1.18)',
        clearProps: 'transform,opacity,visibility'
      }, '<0.02')
    }

    if (pager.length) {
      tl.from(pager, { autoAlpha: 0, y: 16, scale: 0.96, duration: 0.35 }, '-=0.18')
    }
  }
)

watch(serviceListKey, animateServiceResults, { flush: 'post' })

watch(filters, load, { immediate: true })

watch(activeCategory, () => {
  nextTick(() => {
    const activeButton = categoryScroller.value?.querySelector('.service__category--active')
    activeButton?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'center' })
  })
})

function goToPage(page) {
  replaceQuery({ page })
}

async function animateServiceResults() {
  if (!motionRoot.value || import.meta.env.MODE === 'test' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return
  }

  await nextTick()
  const serviceItems = motionRoot.value.querySelectorAll('.service__list > *')
  if (!serviceItems.length) return

  if (!serviceIntroComplete.value) {
    pendingServiceResults = true
    gsap.set(serviceItems, { autoAlpha: 0, y: 24, scale: 0.96 })
    return
  }

  gsap.fromTo(
    serviceItems,
    { autoAlpha: 0, y: 24, scale: 0.96 },
    {
      autoAlpha: 1,
      y: 0,
      scale: 1,
      duration: 0.44,
      stagger: 0.06,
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
    class="service" data-restore-list="service" :aria-busy="catalogStore.loading.services"
    :class="{ 'service--intro-pending': serviceIntroPending }"
  >
    <!-- 头部 -->
    <header class="service__head page-pad">
      <div class="service__head-row">
        <div>
          <p class="service__eyebrow">SERVICES</p>
          <h1 class="service__title font-display">门店服务<br />线上轻松预约</h1>
        </div>
        <ChipSwitch v-model="activePet" :options="petOptions" />
      </div>
      <ChosenOpening v-if="route.query.slot" :change-to="calendarLink"
        @clear="replaceQuery({ slot: '', start: '', date: '', store: '' })" />
      <RouterLink v-else class="find-time" :to="calendarLink">
        <IconSvg name="calendar" :size="24" />
        <div><strong>按时间找门店</strong><span>查看未来 7 天各店可约时段</span></div>
        <IconSvg name="arrow-right" :size="18" />
      </RouterLink>
      <div class="service__guarantee">
        <span v-for="item in guarantees" :key="item.label" class="service__guarantee-item">
          <IconSvg :name="item.icon" :size="14" :stroke="1.9" />
          {{ item.label }}
        </span>
      </div>
    </header>

    <div class="service__body page-pad">
      <!-- 分类 -->
      <section
        ref="categoryScroller"
        class="service__categories hide-scroll"
        :class="{ 'service__categories--dragging': isDraggingCategories }"
        role="group"
        aria-label="服务分类"
        data-draggable-scroll="true"
        @pointerdown="startCategoryDrag"
        @pointermove="dragCategories"
        @pointerup="endCategoryDrag"
        @pointercancel="endCategoryDrag"
        @pointerleave="endCategoryDrag"
        @click.capture="blockCategoryClickAfterDrag"
      >
        <button
          type="button"
          class="service__category"
          :class="{ 'service__category--active': !activeCategory }"
          :aria-pressed="!activeCategory"
          @click="activeCategory = ''"
        >
          <IconSvg name="service" :size="16" :stroke="1.8" />
          全部
        </button>
        <button
          v-for="item in serviceCategories"
          :key="item.id"
          type="button"
          class="service__category"
          :class="{ 'service__category--active': activeCategory === item.id }"
          :aria-pressed="activeCategory === item.id"
          @click="activeCategory = item.id"
        >
          <IconSvg :name="item.icon" :size="16" :stroke="1.8" />
          {{ item.label }}
        </button>
      </section>

      <form class="service__tools" role="search" aria-label="门店服务" @submit.prevent="replaceQuery({ q: input.trim(), page: '' })">
        <label class="service__query">
          <input v-model="input" type="search" maxlength="80" aria-label="搜索服务" placeholder="搜索服务名称或简介" />
          <button aria-label="提交服务搜索" type="submit"><IconSvg name="search" :size="18" /></button>
        </label>
        <select :value="maxMinutes" aria-label="服务时长" @change="replaceQuery({ minutes: $event.target.value, page: '' })">
          <option value="">不限时长</option>
          <option v-for="minutes in [30, 60, 90]" :key="minutes" :value="minutes">{{ minutes }} 分钟内</option>
        </select>
        <select :value="sort" aria-label="服务排序" @change="replaceQuery({ sort: $event.target.value, page: '' })">
          <option value="">默认排序</option>
          <option value="duration">用时最短</option>
          <option value="priceAsc">价格最低</option>
        </select>
        <span role="status">{{ catalogStore.loading.services ? '搜索中…' : '共 ' + catalogStore.servicePagination.total + ' 项' }}</span>
        <button v-if="sort || keyword || activeCategory || maxMinutes" type="button" @click="reset">重置</button>
      </form>
      <!-- 列表 -->
      <div v-if="isInitialServiceLoad" class="service__list">
        <SkeletonBlock variant="card" />
        <SkeletonBlock variant="card" />
      </div>
      <EmptyState
        v-else-if="catalogStore.error.services"
        icon="service"
        title="服务目录加载失败"
        :description="catalogStore.error.services"
        action-label="重试"
        @action="load"
      />
      <EmptyState
        v-else-if="!catalogStore.serviceList.length"
        icon="service"
        title="这个筛选下还没有服务"
        description="切换宠物类型或服务分类试试看。"
        action-label="查看全部"
        @action="reset"
      />
      <section v-else class="service__list" :inert="catalogStore.loading.services" :aria-busy="catalogStore.loading.services">
        <ServiceCard
          v-for="serviceItem in catalogStore.serviceList"
          :key="serviceItem.id"
          :service="serviceItem"
        />
      </section>

      <!-- 分页 -->
      <nav v-if="catalogStore.servicePagination.totalPages > 1" class="service__pager" aria-label="分页">
        <button
          type="button"
          class="service__pager-btn"
          :disabled="catalogStore.servicePagination.page <= 1"
          aria-label="上一页"
          @click="goToPage(catalogStore.servicePagination.page - 1)"
        >
          <IconSvg name="back" :size="16" :stroke="2.2" />
        </button>
        <span class="service__pager-info">
          <strong class="font-display">{{ catalogStore.servicePagination.page }}</strong>
          / {{ catalogStore.servicePagination.totalPages }}
        </span>
        <button
          type="button"
          class="service__pager-btn"
          :disabled="catalogStore.servicePagination.page >= catalogStore.servicePagination.totalPages"
          aria-label="下一页"
          @click="goToPage(catalogStore.servicePagination.page + 1)"
        >
          <IconSvg name="arrow-right" :size="16" :stroke="2.2" />
        </button>
      </nav>
    </div>
  </div>
</template>

<style scoped>
.find-time { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; background: #f9e5cd; padding: 14px 18px; border-radius: 18px; color: #61381d; margin: 15px 0; }
.find-time div { flex: 1; display: flex; gap: 1px 16px; flex-wrap: wrap; align-items: center; }
.find-time strong { font-size: 16px; }
.find-time span { font-size: 13px; }
.find-time:hover strong { text-decoration: underline; }
.service {
  padding-bottom: var(--space-6);
}

.service__head {
  display: grid;
  gap: var(--space-4);
  padding-top: calc(var(--safe-top) + var(--space-5));
  padding-bottom: var(--space-5);
  background: linear-gradient(180deg, var(--color-primary-tint), transparent);
}

.service__head-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
}

.service__eyebrow {
  color: var(--color-primary);
  font-size: var(--text-2xs);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-wider);
}

.service__title {
  margin-top: 2px;
  font-size: var(--text-3xl);
  font-weight: var(--weight-semibold);
  line-height: 1.2;
}

.service__guarantee {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
}

.service__guarantee-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--color-primary-deep);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
}

.service__head,
.service__guarantee-item,
.service__categories,
.service__list > *,
.service__pager {
  will-change: transform, opacity;
}

.service__body {
  display: grid;
  gap: var(--space-4);
}

.service__categories {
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

.service__categories--dragging {
  cursor: grabbing;
  scroll-behavior: auto;
}

.service__category {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 38px;
  padding: 0 var(--space-4);
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-text-soft);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  transition: all var(--dur-base) var(--ease-out);
}

.service__category--active {
  border-color: var(--color-primary-deep);
  background: var(--color-primary-deep);
  color: var(--color-text-invert);
}

.service__tools, .service__query { display: flex; align-items: center; gap: 8px; min-width: 0; }
.service__tools { flex-wrap: wrap; font-size: 14px; color: var(--color-text-soft); }
.service__query, .service__tools select {
  background: var(--color-surface); border: 1px solid var(--color-border); border-radius: 24px;
  padding: 0 14px; min-height: 42px;
}
.service__query { flex: 1 1 220px; padding-right: 0; }
.service__query input { flex: 1; min-width: 0; }
.service__query:focus-within { outline: 2px solid var(--color-primary); }
.service__query input:focus-visible { outline: none; }
.service__tools button { color: var(--color-primary); font-weight: 650; min-height: 40px; min-width: 44px; }
.service__query button { display: grid; place-items: center; }
.service__tools select { appearance: auto; max-width: 100%; }
.service__tools span { margin-left: auto; }
@media (max-width: 700px) {
  .service__query { flex-basis: 100%; }
  .service__tools select { padding-inline: 8px; }
  .service__tools { font-size: 13px; }
}
.service__list {
  min-width: 0;
  display: grid;
  gap: var(--space-3);
}

.service__pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-5);
  padding: var(--space-2) 0;
}

.service__pager-btn {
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

.service__pager-btn:active {
  transform: scale(0.9);
}

.service__pager-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
  transform: none;
}

.service__pager-info {
  color: var(--color-text-mute);
  font-size: var(--text-sm);
}

.service__pager-info strong {
  color: var(--color-text);
  font-size: var(--text-lg);
}

.service--intro-pending .service__list > * {
  opacity: 0;
  visibility: hidden;
  transform: translateY(24px) scale(0.96);
}
.service__head { position: relative; background: #e1f1ed; overflow: hidden; border-radius: 0 0 26px 26px; }
.service__head-row { flex-wrap: wrap; }
.service__body { padding-top: 20px; }
@media (min-width: 780px) {
  .service__head {
    margin-inline: var(--page-padding);
    padding: 34px;
    border-radius: 28px;
    background: #e1f1ed url('/images/studio/spa.webp') center 46% / cover;
  }
  .service__head-row { justify-content: flex-start; gap: 28px; }
  .service__title { font-size: 36px; color: var(--color-primary-deep); }
  .service__list { grid-template-columns: repeat(auto-fit, minmax(min(100%, 430px), 1fr)); gap: 22px; }
}
</style>
