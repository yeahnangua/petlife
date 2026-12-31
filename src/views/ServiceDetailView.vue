<script setup>
import CatalogGallery from '@/components/CatalogGallery.vue'
import { checkoutError } from '@/lib/checkout'
import { selection, sameOpening } from '@/lib/openings'
import { slotText } from '@/lib/storeTime'
import { activeOffer, activeWaiting, canJoinWaitlist, slotAvailabilityText, waitlistConfirmLink, waitlistLink } from '@/lib/waitlist'
import VerifiedReviews from '@/components/VerifiedReviews.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/EmptyState.vue'
import IconSvg from '@/components/IconSvg.vue'
import PriceText from '@/components/PriceText.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { useAuthStore } from '@/stores/auth'
import { useBookingStore } from '@/stores/booking'
import { useCatalogStore } from '@/stores/catalog'
import { useWaitlistStore } from '@/stores/waitlist'

const route = useRoute()
const router = useRouter()
const bookingStore = useBookingStore()
const catalogStore = useCatalogStore()
const auth = useAuthStore()
const waitlist = useWaitlistStore()

const service = computed(() => catalogStore.currentService)
const storeOptions = computed(() => catalogStore.serviceStores)
const dateOptions = computed(() => catalogStore.serviceDates)
const timeSlots = computed(() => catalogStore.serviceSlots)

function refreshVisits() {
  if (document.hidden || !auth.isAuthenticated || (waitlist.loading && waitlist.view === 'week')) return
  waitlist.fetch('week')
}
function refreshAvailability() {
  if (document.hidden) return
  refreshVisits()
  if (catalogStore.selectedStoreId && !catalogStore.loading.slots && !catalogStore.loading.stores) {
    catalogStore.fetchServiceSlots()
  }
}
let refreshTimer
watch(() => auth.user?.id, refreshVisits, { immediate: true })
onMounted(() => {
  document.addEventListener('visibilitychange', refreshAvailability)
  refreshTimer = setInterval(refreshAvailability, 30000)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', refreshAvailability)
  clearInterval(refreshTimer)
})

const slotChoices = computed(() => {
  const { selectedStoreId: store, selectedSlotDate: date } = catalogStore
  return timeSlots.value.map(slot => {
    if (slot.started || !auth.isAuthenticated || waitlist.error) return { slot }
    const offer = activeOffer(waitlist.list, store, date, slot.id)
    if (offer) return { slot, entryId: offer.id, queue: '查看保留名额' }
    const waiting = activeWaiting(waitlist.list, store, date, slot.id)
    if (waiting) return { slot, entryId: waiting.id, queue: '候补第 ' + waiting.position + ' 位' }
    return { slot, booked: waitlist.hasBooking(store, date, slot.id) }
  })
})
const preferred = ref(null)
const picker = ref(null)
const notice = ref('')
const mustChoose = ref(false)
const earliest = computed(() => dateOptions.value.find(day => day.earliest))
// A link and a manual choice both refer to a specific branch, day and start time.
watch(() => catalogStore.loading.slots, loading => {
  if (loading || catalogStore.loading.stores || catalogStore.error.slots || !preferred.value?.slot) return
  const slot = timeSlots.value.find(item => item.id === preferred.value.slot && item.available)
  if (!sameOpening(preferred.value, catalogStore.selectedStoreId, catalogStore.selectedSlotDate, slot)) {
    preferred.value = null
    mustChoose.value = true
    notice.value = '原门店、日期或时段已变化，请重新选择到店时间'
  } else if (!preferred.value.start) {
    // Older links only carry the slot ID. Remember the first verified start.
    selectSlot(slot)
  }
})

function clearChoice() {
  preferred.value = null
  notice.value = mustChoose.value ? '请重新选择到店时间' : ''
}

function selectSlot(slot) {
  preferred.value = {
    store: catalogStore.selectedStoreId, date: catalogStore.selectedSlotDate,
    slot: slot.id, start: slot.start
  }
  notice.value = ''
  mustChoose.value = false
}

function chooseStore(storeId) {
  if (storeId !== preferred.value?.store) clearChoice()
  catalogStore.selectServiceStore(storeId)
}

function chooseDate(date) {
  if (date !== preferred.value?.date) clearChoice()
  catalogStore.selectServiceDate(date)
}

async function chooseEarliest() {
  const day = earliest.value
  if (!day || catalogStore.loading.slots) return
  clearChoice()
  const pending = catalogStore.selectServiceDate(day.date)
  const request = catalogStore.requests.slots
  const slots = await pending
  if (request !== catalogStore.requests.slots || catalogStore.error.slots || preferred.value?.slot) return
  const slot = slots.find(item => item.available && item.id === day.earliest.id && item.start === day.earliest.start)
  if (slot) selectSlot(slot)
  else notice.value = '这个时段已变化，请重新选择'
  await nextTick()
  picker.value?.querySelector('.sdetail__date--active')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  picker.value?.querySelector('.sdetail__slot[aria-pressed=true]')?.focus()
}
const selectedStore = computed(() =>
  storeOptions.value.find((item) => item.id === catalogStore.selectedStoreId) ?? null
)
const canBook = computed(() =>
  Boolean(service.value && !notice.value && storeOptions.value.length && catalogStore.serviceHasBookableSlot)
)
const bookLabel = computed(() => {
  if (catalogStore.loading.stores) return '正在查询门店…'
  if (catalogStore.error.stores) return '请重新查询门店'
  if (catalogStore.loading.slots) return '正在查询时段'
  if (catalogStore.error.slots) return '查询失败'
  if (notice.value) return '请重新选择时段'
  if (canBook.value) return '立即预约'
  if (!storeOptions.value.length) return '暂无可约门店'
  return earliest.value ? '请选择其他日期' : '暂无可约时段'
})

const requested = computed(() => selection(route.query))
watch(() => route.fullPath, () => {
  if (route.name !== 'service-detail') return
  mustChoose.value = false
  notice.value = ''
  preferred.value = requested.value
  catalogStore.fetchServiceDetail(route.params.id, requested.value)
}, { immediate: true })

function bookService() {
  if (!canBook.value) return
  bookingStore.prepareFromService(
    {
      ...service.value,
      storeOptions: storeOptions.value,
      timeSlots: timeSlots.value,
      dateOptions: dateOptions.value
    },
    {
      slotId: preferred.value?.slot || slotChoices.value.find(item => item.slot.available && !item.booked)?.slot.id,
      date: catalogStore.selectedSlotDate,
      storeId: catalogStore.selectedStoreId
    }
  )
  router.push({
    path: '/booking/confirm',
    query: { service: service.value.id, store: bookingStore.storeId, date: bookingStore.date, slot: bookingStore.slotId,
      start: timeSlots.value.find(item => item.id === bookingStore.slotId)?.start, request: bookingStore.requestId }
  })
}
</script>

<template>
  <div v-if="catalogStore.loading.serviceDetail" class="page-pad sdetail__loading">
    <SkeletonBlock variant="image" />
    <SkeletonBlock variant="text" :lines="3" />
  </div>

  <div v-else-if="service" class="sdetail page-staged">
    <CatalogGallery class="sdetail__hero" :item="service" label="服务图片" />

    <div class="sdetail__content page-pad">
      <!-- 摘要 -->
      <section class="sdetail__summary surface-card">
        <span v-if="service.tagline" class="sdetail__tagline">{{ service.tagline }}</span>
        <h1 class="sdetail__title font-display">{{ service.title }}</h1>
        <div class="sdetail__meta">
          <span class="sdetail__meta-item">
            <IconSvg name="clock" :size="14" :stroke="2" />
            {{ service.duration }} 分钟
          </span>
          <i v-if="service.rating" class="sdetail__meta-sep" />
          <span v-if="service.rating" class="sdetail__meta-item sdetail__meta-item--amber">
            <IconSvg name="star" :size="14" :stroke="2" />
            {{ service.rating }} 分
          </span>
          <i v-if="service.reviewCount" class="sdetail__meta-sep" />
          <span v-if="service.reviewCount" class="sdetail__meta-item">{{ service.reviewCount }} 条{{ service.verifiedCount ? '已核实评价' : '历史评价' }}</span>
        </div>
        <div class="sdetail__price-row">
          <PriceText :value="service.memberPrice ?? service.price" size="lg" :original="service.originalPrice" />
          <span class="sdetail__member-chip">会员价</span>
        </div>
        <p v-if="service.suitable.length" class="sdetail__suitable">
          <IconSvg name="paw" :size="14" :stroke="1.9" />
          适用：{{ service.suitable.join('、') }}
        </p>
      </section>

      <!-- 服务包含 -->
      <section v-if="service.includes.length" class="sdetail__panel surface-card">
        <h2 class="sdetail__panel-title">服务包含</h2>
        <ul class="sdetail__includes">
          <li v-for="item in service.includes" :key="item">
            <span class="sdetail__check">
              <IconSvg name="check" :size="11" :stroke="3" />
            </span>
            {{ item }}
          </li>
        </ul>
      </section>

      <!-- 预约门店 -->
      <section class="sdetail__panel surface-card">
        <div class="branch-header">
          <h2 class="sdetail__panel-title">预约门店</h2>
          <RouterLink :to="{ path: '/openings', query: { service: service.id, date: catalogStore.selectedSlotDate || undefined } }">
            比较各店余量 <IconSvg name="arrow-right" :size="14" />
          </RouterLink>
        </div>
        <p v-if="catalogStore.loading.stores" role="status">正在查询门店…</p>
        <div v-else-if="catalogStore.error.stores" class="sdetail__slot-state" role="alert">
          <p>{{ catalogStore.error.stores }}</p>
          <button type="button" class="button-secondary" @click="catalogStore.fetchServiceStores(null, requested)">重新查询门店</button>
        </div>
        <p v-else-if="!storeOptions.length">暂时没有提供此服务的门店。</p>
        <button
          v-for="storeItem in storeOptions"
          :key="storeItem.id"
          type="button"
          class="sdetail__store"
          :aria-pressed="catalogStore.selectedStoreId === storeItem.id"
          :class="{ 'sdetail__store--active': catalogStore.selectedStoreId === storeItem.id }"
          @click="chooseStore(storeItem.id)"
        >
          <span class="sdetail__store-radio" />
          <span class="sdetail__store-info">
            <strong>{{ storeItem.name }}</strong>
            <small>
              <IconSvg name="location" :size="11" :stroke="2" />
              {{ storeItem.address }}
            </small>
          </span>
          <span class="sdetail__store-hours">{{ storeItem.businessHours || '可预约' }}</span>
        </button>
      </section>

      <!-- 日期与时段 -->
      <section v-if="selectedStore" ref="picker" class="sdetail__panel surface-card">
        <div class="sdetail__date-head">
          <h2 class="sdetail__panel-title">预约日期</h2>
          <button v-if="!catalogStore.error.slots" type="button" class="sdetail__refresh"
            :disabled="catalogStore.loading.slots" @click="refreshAvailability">
            {{ catalogStore.loading.slots ? '刷新中…' : '刷新余量' }}
          </button>
        </div>
        <button
          v-if="earliest && !catalogStore.error.slots"
          type="button" class="sdetail__earliest" :disabled="catalogStore.loading.slots"
          @click="chooseEarliest"
        >
          <IconSvg name="clock" :size="16" />
          最早可约 · {{ earliest.label }} {{ earliest.earliest.start }}
          <strong>选此时段</strong>
        </button>
        <div class="sdetail__dates hide-scroll">
          <button
            v-for="date in dateOptions"
            :key="date.date"
            type="button"
            class="sdetail__date"
            :aria-pressed="catalogStore.selectedSlotDate === date.date"
            :class="{ 'sdetail__date--active': catalogStore.selectedSlotDate === date.date }"
            @click="chooseDate(date.date)"
          >
            <span class="sdetail__date-label">{{ date.label }}</span>
            <span class="sdetail__date-week">{{ date.weekday }}</span>
            <small v-if="date.remaining != null && !catalogStore.error.slots" class="sdetail__date-remaining">
              {{ date.remaining ? '余 ' + date.remaining : '无余量' }}
            </small>
          </button>
        </div>

        <div class="sdetail__slots-head">
          <h2 class="sdetail__panel-title">可选时段 · 北京时间</h2>
          <span class="sdetail__slots-store">{{ selectedStore?.name || '请选择门店' }}</span>
        </div>
        <p v-if="notice" role="alert" class="sdetail__slot-state">{{ notice }}</p>
        <p v-if="auth.isAuthenticated && waitlist.error" role="alert" class="sdetail__slot-state">
          暂时无法核对你的预约和候补。
          <button type="button" class="sdetail__retry" :disabled="waitlist.loading" @click="refreshVisits">重新核对</button>
        </p>
        <p v-if="catalogStore.loading.slots && !timeSlots.length" role="status" class="sdetail__slot-state">正在查询实时余量…</p>
        <div v-else-if="catalogStore.error.slots" role="alert" class="sdetail__slot-state">
          <p>{{ checkoutError({ message: catalogStore.error.slots }) }}</p>
          <button type="button" class="sdetail__retry" @click="refreshAvailability">重新查询</button>
        </div>
        <p v-else-if="!timeSlots.length" class="sdetail__slot-state">门店暂未安排时段</p>
        <div v-else class="sdetail__slots" :aria-busy="catalogStore.loading.slots">
          <div v-for="{ slot, queue, entryId, booked } in slotChoices" :key="slot.id" class="sdetail__slot-cell">
            <button type="button"
            :disabled="!slot.available" :aria-pressed="preferred?.slot === slot.id"
            @click="selectSlot(slot)"
            class="sdetail__slot"
            :class="{ 'sdetail__slot--disabled': !slot.available }"
            >
              {{ slotText(slot) }}
              <small>{{ slotAvailabilityText(slot, booked) }}</small>
            </button>
            <RouterLink v-if="queue" :to="waitlistLink(entryId)" class="sdetail__waitlist" :aria-label="slotText(slot) + ' ' + queue">
              {{ queue }}
            </RouterLink>
            <RouterLink
              v-else-if="!booked && canJoinWaitlist(slot) && (!auth.isAuthenticated || (waitlist.loaded && !waitlist.error))"
              class="sdetail__waitlist"
              :to="waitlistConfirmLink({ serviceId: service.id, storeId: catalogStore.selectedStoreId, date: catalogStore.selectedSlotDate, slot })"
              :aria-label="slotText(slot) + ' 已约满，登记候补'"
            >
              候补
            </RouterLink>
          </div>
        </div>
      </section>

      <!-- 注意事项 -->
      <section v-if="service.tips.length" class="sdetail__panel surface-card">
        <h2 class="sdetail__panel-title">注意事项</h2>
        <ul class="sdetail__tips">
          <li v-for="tip in service.tips" :key="tip">{{ tip }}</li>
        </ul>
      </section>
      <VerifiedReviews kind="service" :item="service" />
    </div>

    <!-- 底部操作栏 -->
    <div class="sdetail__action-bar">
      <div class="sdetail__action-price">
        <span>会员价</span>
        <PriceText :value="service.memberPrice ?? service.price" size="lg" />
      </div>
      <button type="button" class="button-primary sdetail__book-btn" :disabled="!canBook" @click="bookService">
        {{ bookLabel }}
      </button>
    </div>
  </div>

  <div v-else class="page-pad sdetail__missing">
    <EmptyState
      icon="service"
      title="这个服务暂时不可用"
      :description="catalogStore.error.serviceDetail || '先回服务页看看其他可预约项目。'"
      action-label="返回服务页"
      @action="router.push('/service')"
    />
  </div>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
  .sdetail__hero { animation: fade-up var(--dur-base) var(--ease-out); }
  .sdetail__summary { animation: fade-up var(--dur-base) var(--ease-out) 55ms backwards; }
  .sdetail__panel { animation: fade-up var(--dur-base) var(--ease-out) 110ms backwards; }
}

.branch-header, .branch-header a { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
.branch-header { justify-content: space-between; }
.branch-header a { min-height: 40px; color: var(--color-primary); font-size: 14px; font-weight: 600; }
.sdetail {
  padding-bottom: calc(var(--shell-bottom-offset) + var(--action-bar-height) + var(--space-8));
}

.sdetail__loading,
.sdetail__missing {
  display: grid;
  gap: var(--space-4);
  padding-top: var(--space-4);
}

@media (max-width: 819px) {
  .sdetail__hero { aspect-ratio: 1 / .82; }
}

.sdetail__content {
  position: relative;
  display: grid;
  gap: var(--space-3);
  margin-top: calc(-1 * var(--space-6));
}

.sdetail__summary {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-5);
  border-radius: var(--radius-xl);
}

.sdetail__tagline {
  justify-self: start;
  padding: 3px 10px;
  border-radius: var(--radius-full);
  background: var(--color-info-soft);
  color: #4E6B80;
  font-size: var(--text-2xs);
  font-weight: var(--weight-bold);
}

.sdetail__title {
  font-size: var(--text-2xl);
  font-weight: var(--weight-semibold);
}

.sdetail__meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.sdetail__meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.sdetail__meta-item--amber {
  color: var(--color-amber-text);
  font-weight: var(--weight-semibold);
}

.sdetail__meta-sep {
  width: 3px;
  height: 3px;
  border-radius: var(--radius-full);
  background: var(--color-text-tint);
}

.sdetail__price-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-1);
}

.sdetail__member-chip {
  padding: 2px 8px;
  border-radius: var(--radius-full);
  background: var(--color-amber-soft);
  color: var(--color-amber-text);
  font-size: var(--text-2xs);
  font-weight: var(--weight-bold);
}

.sdetail__suitable {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-1);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--color-primary-tint);
  color: var(--color-primary-deep);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
}

.sdetail__panel {
  display: grid;
  gap: var(--space-4);
  padding: var(--space-5);
  border-radius: var(--radius-lg);
}

.sdetail__panel-title {
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
}

.sdetail__includes {
  display: grid;
  gap: var(--space-3);
}

.sdetail__includes li {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
  color: var(--color-text-soft);
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
}

.sdetail__check {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  transform: translateY(2px);
  border-radius: var(--radius-full);
  background: var(--color-primary-tint);
  color: var(--color-primary);
}

.sdetail__store {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4);
  border: 1.5px solid var(--color-border-soft);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  text-align: left;
  transition: all var(--dur-base) var(--ease-out);
}

.sdetail__store--active {
  border-color: var(--color-primary);
  background: var(--color-primary-tint);
}

.sdetail__store-radio {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  border: 1.5px solid var(--color-border);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  transition: all var(--dur-base) var(--ease-out);
}

.sdetail__store--active .sdetail__store-radio {
  border-width: 5px;
  border-color: var(--color-primary-deep);
}

.sdetail__store-info {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 3px;
}

.sdetail__store-info strong {
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
}

.sdetail__store-info small {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--color-text-mute);
  font-size: var(--text-xs);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sdetail__store-hours {
  flex-shrink: 0;
  color: var(--color-primary-deep);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
}

.sdetail__date-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.sdetail__refresh {
  min-height: 40px;
  padding: 6px 12px;
  border-radius: var(--radius-full);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  color: var(--color-primary-deep);
  background: var(--color-primary-tint);
}
.sdetail__dates {
  display: flex;
  gap: var(--space-2);
  overflow-x: auto;
  padding-bottom: 2px;
}

.sdetail__date {
  display: grid;
  justify-items: center;
  gap: 2px;
  min-width: 60px;
  flex: 1 0 auto;
  padding: var(--space-2);
  border: 1.5px solid var(--color-border-soft);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  transition: all var(--dur-base) var(--ease-out);
}

.sdetail__date--active {
  border-color: var(--color-primary-deep);
  background: var(--color-primary-deep);
}

.sdetail__date-label {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.sdetail__date-remaining {
  color: var(--color-success);
  font-weight: var(--weight-bold);
  font-size: var(--text-xs);
}

.sdetail__date-week {
  color: var(--color-text-soft);
  font-size: var(--text-xs);
}

.sdetail__date--active > * {
  color: var(--color-text-invert);
}

.sdetail__earliest {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 8px 12px;
  background: var(--color-success-soft);
  color: var(--color-success);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
}

.sdetail__earliest strong { margin-left: auto; }
.sdetail__retry { min-height: 44px; color: var(--color-primary); font-weight: 700; }

.sdetail__slots-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: var(--space-2);
}

.sdetail__slots-store {
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.sdetail__slots {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
}

.sdetail__slot {
  display: grid;
  justify-items: center;
  gap: 1px;
  padding: var(--space-2) 0;
  border: 1px solid var(--color-primary-soft);
  border-radius: var(--radius-sm);
  background: var(--color-primary-tint);
  color: var(--color-primary-deep);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.sdetail__slot small {
  font-size: var(--text-2xs);
  font-weight: var(--weight-regular);
  opacity: 0.75;
}

.sdetail__slot[aria-pressed="true"] {
  background: var(--color-primary-soft);
  box-shadow: inset 0 0 0 2px var(--color-primary);
}
.sdetail__slot--disabled {
  border-color: var(--color-border-soft);
  background: var(--color-bg-deep);
  color: var(--color-text-tint);
}

.sdetail__slot-cell {
  display: grid;
  gap: 5px;
  align-content: start;
}

.sdetail__waitlist {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 34px;
  border: 1px solid #e7c27c;
  border-radius: var(--radius-sm);
  background: #fff9ed;
  color: #7a4f12;
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  text-decoration: none;
}

.sdetail__slot-state {
  color: var(--color-text-mute);
  font-size: var(--text-sm);
  text-align: center;
  padding: var(--space-3) 0;
}

.sdetail__tips {
  display: grid;
  gap: var(--space-2);
}

.sdetail__tips li {
  position: relative;
  padding-left: var(--space-4);
  color: var(--color-text-soft);
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
}

.sdetail__tips li::before {
  content: '';
  position: absolute;
  left: 2px;
  top: 9px;
  width: 5px;
  height: 5px;
  border-radius: var(--radius-full);
  background: var(--color-amber);
}

.sdetail__action-bar {
  position: fixed;
  right: max(var(--space-4), calc((100vw - var(--mobile-max)) / 2 + var(--space-4)));
  bottom: calc(var(--shell-bottom-offset) + var(--space-4));
  left: max(var(--space-4), calc((100vw - var(--mobile-max)) / 2 + var(--space-4)));
  z-index: var(--z-sticky);
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-surface) 92%, transparent);
  box-shadow: var(--shadow-float);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}

.sdetail__action-price {
  display: grid;
  gap: 1px;
}

.sdetail__action-price > span {
  color: var(--color-text-mute);
  font-size: var(--text-2xs);
}

.sdetail__book-btn {
  flex: 1;
  min-height: 46px;
}

@media (min-width: 820px) {
  .sdetail {
    display: grid; align-items: start; gap: 22px clamp(24px, 3vw, 46px);
    grid-template-columns: minmax(0, .95fr) minmax(0, 1.05fr);
    grid-template-rows: auto auto 1fr;
    padding: 10px var(--page-padding) 42px;
  }
  .sdetail__hero {
    grid-column: 1; grid-row: 1 / 3; border-radius: 28px; overflow: hidden;
    position: sticky; top: 72px;
  }
  .sdetail__content { grid-column: 2; margin-top: 0; padding: 0; min-width: 0; }
  .sdetail__content > * { min-width: 0; }
  .sdetail__title { font-size: clamp(24px, 2.1vw, 34px); font-weight: 750; }
  .sdetail__summary { padding: 26px; }
  .sdetail__action-bar { position: sticky; grid-column: 2; grid-row: 2; left: auto; right: auto; bottom: 15px; }

  .sdetail__panel { padding: 22px; }
  .sdetail__panel-title { font-size: 19px; }
}
</style>
