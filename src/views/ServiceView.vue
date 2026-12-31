<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/EmptyState.vue'
import ChosenOpening from '@/components/ChosenOpening.vue'
import ServiceCard from '@/components/ServiceCard.vue'
import ChipSwitch from '@/components/ChipSwitch.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import IconSvg from '@/components/IconSvg.vue'
import { useListMotion } from '@/composables/useGsapMotion'
import { useDragScroll } from '@/composables/useDragScroll'
import { serviceCategories } from '@/content/catalog'
import { useCatalogStore } from '@/stores/catalog'
import { useProfileStore } from '@/stores/profile'

const route = useRoute()
const router = useRouter()
const catalogStore = useCatalogStore()
const profileStore = useProfileStore()
const motionRoot = ref(null)

const petOptions = [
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
const {
  scroller: categoryScroller,
  isDragging: isDraggingCategories,
  startDrag: startCategoryDrag,
  drag: dragCategories,
  endDrag: endCategoryDrag,
  blockClickAfterDrag: blockCategoryClickAfterDrag
} = useDragScroll()

useListMotion(motionRoot, {
  heading: '.service__head',
  controls: '.service__categories, .service__tools',
  results: '.service__list',
  items: () => catalogStore.loading.services ? null : catalogStore.serviceList
})

watch(filters, load, { immediate: true })

watch(activeCategory, () => {
  nextTick(() => {
    const activeButton = categoryScroller.value?.querySelector('.service__category--active')
    activeButton?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  })
})

function goToPage(page) {
  replaceQuery({ page })
}
</script>

<template>
  <div
    ref="motionRoot"
    class="service page-staged" data-restore-list="service" :aria-busy="catalogStore.loading.services"
  >
    <!-- 头部 -->
    <header class="service__head page-pad">
      <div class="service__head-row">
        <h1 class="service__title font-display">门店服务</h1>
        <ChipSwitch v-model="activePet" :options="petOptions" />
      </div>
      <ChosenOpening v-if="route.query.slot" :change-to="calendarLink"
        @clear="replaceQuery({ slot: '', start: '', date: '', store: '' })" />
      <RouterLink v-else class="find-time" :to="calendarLink">
        <IconSvg name="calendar" :size="24" />
        <div><strong>按时间找门店</strong><span>查看未来 7 天各店可约时段</span></div>
        <IconSvg name="arrow-right" :size="18" />
      </RouterLink>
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
        @pointerdown="$event.pointerType !== 'touch' && startCategoryDrag($event)"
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
        <div class="service__summary">
          <span role="status">{{ catalogStore.loading.services ? '搜索中…' : '共 ' + catalogStore.servicePagination.total + ' 项' }}</span>
          <button v-if="sort || keyword || activeCategory || maxMinutes" type="button" @click="reset">重置</button>
        </div>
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
.find-time {
  display: flex;
  align-items: center;
  gap: 12px;
  background: #ffffffed;
  padding: 14px 16px;
  border-radius: 16px;
  color: #204d41;
}
.find-time div { flex: 1; display: grid; gap: 2px; }
.find-time strong { font-size: 16px; }
.find-time span { font-size: 13px; color: #48665d; }
.find-time:hover strong { text-decoration: underline; }
.service__head :deep(.time) { margin: 0; }
.service {
  padding-bottom: var(--space-6);
}

.service__head {
  display: grid;
  gap: var(--space-4);
  padding-top: calc(var(--safe-top) + var(--space-5));
  padding-bottom: var(--space-5);
  background: #e1f1ed;
  border-radius: 0 0 24px 24px;
}

.service__head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.service__title {
  font-size: clamp(24px, 3vw, 32px);
  font-weight: var(--weight-semibold);
  line-height: 1.2;
}

.service__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  padding-top: var(--space-5);
  gap: var(--space-4);
}

.service__categories {
  display: flex;
  gap: var(--space-2);
  min-width: 0;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-behavior: smooth;
  scroll-padding-inline: var(--space-3);
  cursor: grab;
  padding: 6px;
  margin: -6px;
  user-select: none;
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
  transition: background-color var(--dur-fast), color var(--dur-fast), border-color var(--dur-fast);
}

.service__category--active {
  border-color: var(--color-primary-deep);
  background: var(--color-primary-deep);
  color: var(--color-text-invert);
}

.service__tools {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto 110px;
  gap: 8px;
  font-size: 14px;
  color: var(--color-text-soft);
}
.service__query, .service__summary { display: flex; align-items: center; gap: 8px; min-width: 0; }
.service__summary { justify-content: flex-end; font-variant-numeric: tabular-nums; }
.service__query, .service__tools select {
  background: var(--color-surface); border: 1px solid var(--color-border); border-radius: 24px;
  padding: 0 14px; height: 42px;
}
.service__query { padding-right: 0; }
.service__query input { flex: 1; min-width: 0; }
.service__query:focus-within { outline: 2px solid var(--color-primary); }
.service__query input:focus-visible { outline: none; }
.service__tools button { color: var(--color-primary); font-weight: 650; min-height: 40px; min-width: 44px; }
.service__query button { display: grid; place-items: center; }
.service__tools select { appearance: auto; min-width: 0; font-variant-numeric: tabular-nums; }
@media (max-width: 700px) {
  .service__tools { grid-template-columns: 1.08fr 1fr 100px; font-size: 13px; gap: 8px 6px; }
  .service__query { grid-column: 1 / -1; }
  .service__tools select { padding-inline: clamp(4px, 2vw, 12px); }
  .service__summary { gap: 2px; }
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

@media (min-width: 780px) {
  .service__head {
    margin-inline: var(--page-padding);
    padding: clamp(24px, 3vw, 40px);
    gap: var(--space-6);
    border-radius: 28px;
    background: #e1f1ed url('/images/studio/spa.webp') center 46% / cover;
  }
  .service__head-row { justify-content: flex-start; gap: 28px; }
  .find-time, .service__head :deep(.time) { width: min(420px, 54%); }
  .service__list { grid-template-columns: repeat(auto-fit, minmax(min(100%, 430px), 1fr)); gap: 22px; }
}
</style>
