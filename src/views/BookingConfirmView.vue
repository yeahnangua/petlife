<script setup>
import CheckoutCoupons from '@/components/CheckoutCoupons.vue'
import { bestSaving } from '@/lib/couponChoice'
import { sameOpening, selection } from '@/lib/openings'
import { slotText } from '@/lib/storeTime'
import {
  activeOffer, activeWaiting, canBookSlot, canJoinWaitlist as acceptsQueue,
  countdown, offerSecondsLeft, slotAvailabilityText, waitlistEntryId, waitlistLink, waitlistTime
} from '@/lib/waitlist'
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import EmptyState from '@/components/EmptyState.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import IconSvg from '@/components/IconSvg.vue'
import PetCard from '@/components/PetCard.vue'
import PriceText from '@/components/PriceText.vue'
import StickyActionBar from '@/components/StickyActionBar.vue'
import { useAuthStore } from '@/stores/auth'
import { useCatalogStore } from '@/stores/catalog'
import { useBookingStore } from '@/stores/booking'
import { useCouponStore } from '@/stores/coupons'
import { useProfileStore } from '@/stores/profile'
import { useWaitlistStore } from '@/stores/waitlist'

const router = useRouter()
const bookingStore = useBookingStore()
const couponStore = useCouponStore()
const waitlist = useWaitlistStore()
const claiming = ref(false)
const profileStore = useProfileStore()

const route = useRoute()
const catalog = useCatalogStore()
const auth = useAuthStore()
const preparing = ref(true)
const PetEditor = defineAsyncComponent(() => import('@/components/PetEditor.vue'))
const addingPet = ref(false)
const petsError = ref('')
const now = ref(Date.now())
const liveOffers = computed(() => waitlist.list.filter(item => item.status === 'offered' &&
  item.store_id === bookingStore.storeId && offerSecondsLeft(item.expires_at, now.value + waitlist.clockOffset) > 0))
const reservedDates = computed(() => new Set(liveOffers.value.map(item => item.booking_date)))
function offerForSlot(slot) {
  return activeOffer(liveOffers.value, bookingStore.storeId, bookingStore.date, slot?.id)
}
function waitingForSlot(slot) {
  return activeWaiting(waitlist.list, bookingStore.storeId, bookingStore.date, slot?.id)
}
function slotSelectable(slot) {
  return canBookSlot(slot, offerForSlot(slot))
}
function alreadyBooked(slot) {
  return !waitlist.error && waitlist.hasBooking(bookingStore.storeId, bookingStore.date, slot.id)
}
function canJoinWaitlist(slot) {
  return !waitlist.error && acceptsQueue(slot) && !alreadyBooked(slot) && !offerForSlot(slot) && !waitingForSlot(slot)
}
const leaving = ref(null)
const queueTarget = computed(() => route.query.join === '1' && bookingStore.timeSlots.find(slot =>
  sameOpening(selection(route.query), bookingStore.storeId, bookingStore.date, slot) && !slot.started))
const requestedQueue = computed(() => canJoinWaitlist(queueTarget.value) ? queueTarget.value : null)
const selectedOffer = computed(() => bookingStore.selectedOffer)
const selectedOfferLeft = computed(() => selectedOffer.value ? offerSecondsLeft(selectedOffer.value.expires_at, now.value + waitlist.clockOffset) : 0)
const selectedSlot = computed(() => {
  if (selectedOffer.value && !selectedOfferLeft.value) return undefined
  const slot = bookingStore.timeSlots.find(row => row.id === bookingStore.slotId)
  return slotSelectable(slot) ? slot : undefined
})

function clearLostHold() {
  bookingStore.setSlot(null)
  if (!waitlist.error) bookingStore.error = '原保留名额已失效，请重新选择时段。'
}

// A refresh may release a hold and make the same slot publicly available.
watch(selectedOffer, (current, previous) => {
  if (preparing.value || !previous || current?.id === previous.id) return
  if (previous.store_id === bookingStore.storeId && previous.booking_date === bookingStore.date &&
    previous.time_slot_id === bookingStore.slotId) clearLostHold()
})
const leaveOriginal = ref(false)
const fromWaitlist = computed(() => waitlistEntryId(route.query.fromWaitlist))
const originalQueue = computed(() => {
  const source = fromWaitlist.value
  if (!source) return null
  return waitlist.list.find(item => String(item.id) === source && item.store_id === bookingStore.storeId &&
    item.service_id === bookingStore.serviceId && (item.status === 'waiting' || item.status === 'offered') &&
    (item.booking_date !== bookingStore.date || item.time_slot_id !== bookingStore.slotId))
})
watch(() => [bookingStore.storeId, bookingStore.date, bookingStore.slotId], () => { leaveOriginal.value = false })
watch(() => originalQueue.value?.status, status => {
  if (status !== 'waiting' && leaveOriginal.value) {
    leaveOriginal.value = false
    bookingStore.error = '原候补状态已变化，请先核对候补记录。'
  }
})
const waitlistBusy = ref(null)
const waitlistMessage = ref('')
const messageEntryId = ref(null)
watch(() => [bookingStore.storeId, bookingStore.date], () => { waitlistMessage.value = '' })
const hasWaitlistSlots = computed(() => bookingStore.timeSlots.some(slot => canJoinWaitlist(slot) || waitingForSlot(slot)))
const expiredHandled = new Set()
let clockTimer
let mounted = true
function tick() {
  now.value = Date.now()
  if (document.hidden || preparing.value || bookingStore.submitting || waitlist.loading || waitlistBusy.value) return
  const expired = waitlist.list.filter(item => item.status === 'offered' &&
    offerSecondsLeft(item.expires_at, now.value + waitlist.clockOffset) === 0 && !expiredHandled.has(item.id))
  if (!expired.length) return
  for (const item of expired) expiredHandled.add(item.id)
  if (mounted) refreshOffers()
}
async function refreshOffers() {
  if (!mounted || !bookingStore.serviceId || !bookingStore.storeId || !bookingStore.date) return
  await Promise.all([waitlist.fetch('week', fromWaitlist.value), bookingStore.fetchSlots({ autoSelect: false })])
}
function resumeOffers() {
  if (!document.hidden && !preparing.value && !bookingStore.submitting && !waitlistBusy.value) {
    now.value = Date.now()
    refreshOffers()
  }
}
async function onJoinWaitlist(slot) {
  if (waitlistBusy.value) return
  waitlistBusy.value = slot.id
  waitlistMessage.value = ''
  messageEntryId.value = null
  try {
    const mine = await bookingStore.joinWaitlist(slot.id)
    if (bookingStore.storeId !== mine.store_id || bookingStore.date !== mine.booking_date) return
    messageEntryId.value = mine.id
    waitlistMessage.value = mine.status === 'offered' ? '名额已保留，请选择时段完成预约'
      : slotText(slot) + ' 已加入候补，当前第 ' + mine.position + ' 位'
  } catch (error) {
    waitlistMessage.value = error?.message || '加入候补失败，请稍后再试'
    if (error.status === 409) await refreshOffers()
  } finally {
    waitlistBusy.value = null
  }
}
async function onLeaveWaitlist(entry) {
  leaving.value = null
  if (!entry || waitlistBusy.value) return
  waitlistBusy.value = entry.time_slot_id
  waitlistMessage.value = ''
  messageEntryId.value = entry.id
  try {
    await bookingStore.leaveWaitlist(entry.id)
    waitlistMessage.value = '已取消候补'
  } catch (error) {
    waitlistMessage.value = error?.message || '取消候补失败，请稍后再试'
    if (error.status === 409) await refreshOffers()
  } finally {
    waitlistBusy.value = null
  }
}
const entry = route.fullPath
const saved = window.history.state?.bookingSelection
const draft = saved && saved.entry === entry && saved.owner === auth.user?.id ? saved : null

// Keep changes on this history entry. Contact details and notes stay in memory.
function rememberSelection() {
  if (route.fullPath !== entry || !auth.user?.id || !bookingStore.serviceId) return
  const { requestId, storeId, date, petId } = bookingStore
  const bookingSelection = {
    owner: auth.user.id, entry, request: requestId, store: storeId, date, pet: petId,
    slot: selectedSlot.value?.id, start: selectedSlot.value?.start
  }
  if (selectedOffer.value) bookingSelection.waitlist = String(selectedOffer.value.id)
  else if (route.query.waitlist) bookingSelection.waitlist = null
  try {
    window.history.replaceState({ ...window.history.state, bookingSelection }, '')
  } catch {
    // Browsers can restrict history updates. Keep the current form usable.
  }
}
watch(() => [bookingStore.petId, bookingStore.storeId, bookingStore.date, bookingStore.slotId], () => {
  if (!preparing.value) rememberSelection()
})

async function loadPets() {
  await profileStore.fetchPets()
  petsError.value = profileStore.petsError
  const preferred = profileStore.preferredPetId
  if (!bookingStore.petId && !route.query.pet && !draft?.pet && !petsError.value && availablePets.value.some(pet => pet.id === preferred)) {
    bookingStore.setPet(preferred)
  }
}

async function useNewPet(pet) {
  bookingStore.setPet(pet.id)
  addingPet.value = false
  await bookingStore.fetchSlots({ autoSelect: false })
}

const storeError = ref('')
const stale = ref('')
const refreshButton = ref(null)
async function prepare(reload = false) {
  preparing.value = true
  storeError.value = ''
  const { phone, note, petId, date: oldDate, storeId, requestId } = bookingStore

  const { service } = route.query
  const choice = draft || route.query
  const { store, date, request, slot, pet } = choice
  if (typeof service === 'string' && service && (reload || draft || bookingStore.serviceId !== service || bookingStore.requestId !== request)) {
    await catalog.fetchServiceDetail(service, { store, date, deferSlots: true })
    if (catalog.error.stores) {
      storeError.value = catalog.error.stores
      preparing.value = false
      return
    }
    if (catalog.currentService?.id !== service) {
      storeError.value = catalog.error.serviceDetail || '暂时无法刷新预约信息，请重试'
      preparing.value = false
      return
    }
    bookingStore.prepareFromService(catalog.currentService, {
      petId: typeof pet === 'string' ? pet : undefined,
      requestId: typeof request === 'string' && /^[a-f0-9]{32}$/.test(request) ? request : undefined,
      dateOptions: catalog.serviceDates,
      slotId: typeof slot === 'string' ? slot : undefined,
      storeId: catalog.serviceStores.some((s) => s.id === store) ? store : catalog.selectedStoreId,
      date: typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : catalog.selectedSlotDate
    })
  }
  if (reload) {
    bookingStore.phone = phone
    bookingStore.note = note
    bookingStore.petId = petId
    bookingStore.requestId = requestId
    if (bookingStore.dateOptions.some(item => item.date === oldDate)) bookingStore.date = oldDate
    if (bookingStore.storeOptions.some(item => item.id === storeId)) bookingStore.storeId = storeId
  }
  stale.value = ''
  if (!bookingStore.phone) bookingStore.phone = auth.user?.phone || ''
  if (bookingStore.serviceId) {
    await Promise.all([
      loadPets(), waitlist.fetch('week', fromWaitlist.value),
      couponStore.fetchCoupons({ subtotal: serviceSubtotal.value, target: 'service', offers: 1 })
    ])
    now.value = Date.now()
    await bookingStore.fetchSlots({ autoSelect: !reload && !draft && !pet && !slot })
    if (queueTarget.value && !bookingStore.slotId) {
      if (alreadyBooked(queueTarget.value)) bookingStore.error = '你已预约这个时段，请选择其他时段。'
      else if (requestedQueue.value || waitingForSlot(queueTarget.value)) bookingStore.error = ''
    }
    if (!selectedPet.value) bookingStore.setPet(null)
    if (reload || (!draft && typeof pet === 'string')) bookingStore.slotId = null
    else if (slot && selectedSlot.value && !sameOpening(selection(choice), bookingStore.storeId, bookingStore.date, selectedSlot.value)) {
      bookingStore.setSlot(null)
      bookingStore.error = '原门店、日期或时段已变化，请重新选择到店时间'
    } else if (bookingStore.slotId && (choice.waitlist || route.query.waitlist)) {
      // Older history entries have no hold field. Only inherit the link for its original slot.
      let expected = choice.waitlist
      if (expected === undefined && sameOpening(selection(route.query), bookingStore.storeId, bookingStore.date, selectedSlot.value)) {
        expected = route.query.waitlist
      }
      if (expected && (waitlist.error || !selectedOfferLeft.value || String(selectedOffer.value?.id) !== expected)) clearLostHold()
    }
    if (!selectedCoupon.value) bookingStore.selectedCouponId = reload ? '' : bestSaving(couponStore.availableCoupons, serviceSubtotal.value)?.id ?? ''
    rememberSelection()
  }
  preparing.value = false
}
onMounted(() => {
  clockTimer = setInterval(tick, 1000)
  document.addEventListener('visibilitychange', resumeOffers)
  prepare()
})
onBeforeUnmount(() => {
  mounted = false
  clearInterval(clockTimer)
  document.removeEventListener('visibilitychange', resumeOffers)
})

const currentService = computed(() => bookingStore.currentService)
const availablePets = computed(() => profileStore.pets.filter((pet) =>
  bookingStore.petType === 'all' || bookingStore.petType === pet.type
))
const selectedPet = computed(
  () => availablePets.value.find((pet) => pet.id === bookingStore.petId) ?? null
)
const selectedStore = computed(
  () => bookingStore.storeOptions.find((item) => item.id === bookingStore.storeId) ?? null
)
const serviceSubtotal = computed(() => currentService.value?.memberPrice ?? currentService.value?.price ?? 0)
const selectedCoupon = computed(
  () => couponStore.items.find((item) => item.id === bookingStore.selectedCouponId && item.available) ?? null
)
const discountAmount = computed(() => Math.min(serviceSubtotal.value, selectedCoupon.value?.amount ?? 0))
const payableAmount = computed(() => Math.max(serviceSubtotal.value - discountAmount.value, 0))
const appointmentTime = computed(() => {
  if (bookingStore.loading) return '正在查询余量…'
  if (!selectedSlot.value || !bookingStore.date) return '请选择到店时间'
  return bookingStore.date.slice(5).replace('-', '/') + ' ' + (selectedSlot.value.start || selectedSlot.value.label)
})
const picker = ref(null)
function editTime() {
  const target = picker.value?.querySelector('.booking__date--active') ||
    picker.value?.querySelector('.booking__date')
  target?.focus({ preventScroll: true })
  target?.scrollIntoView({ block: 'center', inline: 'center' })
}

async function submitBooking() {
  const slot = selectedSlot.value
  if (claiming.value || stale.value || !selectedStore.value || !slot || !bookingStore.isReady || bookingStore.submitting || !selectedPet.value) return
  try {
    const withdrawId = leaveOriginal.value && originalQueue.value?.status === 'waiting' ? originalQueue.value.id : undefined
    const booking = await bookingStore.submitBooking({
      service: currentService.value.title, price: serviceSubtotal.value, payable: payableAmount.value,
      duration: currentService.value.duration, pet: selectedPet.value.name,
      store: selectedStore.value.name, address: selectedStore.value.address,
      slot: slot.label, start: slot.start
    }, withdrawId)
    await router.replace({ path: `/bookings/${booking.id}`, query: { backTo: '/' } })
  } catch (error) {
    if ([404, 409].includes(error.status) && !['time slot is full', 'time slot has started'].includes(error.message)) {
      stale.value = bookingStore.error
      await nextTick()
      refreshButton.value?.focus()
    }
  }
}
</script>

<template>
  <div class="booking page-pad page-with-submit-bar">
    <ConfirmDialog v-if="leaving" open danger title="确认取消候补？" confirm-label="确认退出"
      :desc="leaving.store_name + ' · ' + waitlistTime(leaving) + '，再次登记需要重新排队。'"
      @cancel="leaving = null" @confirm="onLeaveWaitlist(leaving)" />
    <p v-if="preparing" role="status">正在确认门店和可预约时段…</p>
    <EmptyState v-else-if="storeError" title="暂时无法核对预约信息" :description="storeError"
      action-label="重新查询门店" @action="prepare(Boolean(stale))" />
    <EmptyState v-else-if="!currentService || (route.query.service && route.query.service !== currentService.id)"
      title="请重新选择预约服务" action-label="查看到店服务" @action="router.replace('/service')" />
    <EmptyState v-else-if="petsError" title="暂时无法获取宠物档案" :description="petsError"
      action-label="重新加载" @action="loadPets" />
    <template v-else-if="currentService">
      <div class="booking__stack" :inert="bookingStore.submitting">
        <!-- 服务摘要 -->
        <section class="booking__service surface-card">
          <img :src="currentService.cover" :alt="currentService.title" />
          <div class="booking__service-info">
            <h2 class="booking__service-title">{{ currentService.title }}</h2>
            <p class="booking__service-meta">
              <IconSvg name="clock" :size="13" :stroke="2" />
              {{ currentService.duration }} 分钟
            </p>
            <PriceText :value="currentService.memberPrice ?? currentService.price" size="md" />
          </div>
        </section>

        <!-- 01 选择宠物 -->
        <section class="booking__card surface-card">
          <header class="booking__card-head">
            <span class="booking__step font-display">01</span>
            <h2 class="booking__card-title">选择宠物</h2>
            <button class="new-pet" type="button" :disabled="bookingStore.submitting" @click="addingPet = true">
              + 新增宠物
            </button>
          </header>
          <p v-if="!availablePets.length" class="pet-guide">
            {{ profileStore.pets.length ? '暂无适合这项服务的宠物。' : '先创建宠物档案。' }}保存档案后可继续预约，时段余量会重新核对。
          </p>
          <div class="booking__pets">
            <PetCard
              v-for="pet in availablePets"
              :key="pet.id"
              :pet="pet"
              :active="bookingStore.petId === pet.id"
              @select="bookingStore.setPet(pet.id)"
            />
          </div>
        </section>

        <!-- 02 选择门店 -->
        <section class="booking__card surface-card">
          <header class="booking__card-head">
            <span class="booking__step font-display">02</span>
            <h2 class="booking__card-title">选择门店</h2>
          </header>
          <p v-if="!bookingStore.storeOptions.length" role="status">当前没有营业门店，请稍后再试。</p>
          <button
            v-for="storeItem in bookingStore.storeOptions"
            :key="storeItem.id"
            type="button"
            class="booking__store" :aria-pressed="bookingStore.storeId === storeItem.id"
            :class="{ 'booking__store--active': bookingStore.storeId === storeItem.id }"
            @click="bookingStore.setStore(storeItem.id)"
          >
            <span class="booking__store-radio" />
            <span class="booking__store-info">
              <strong>{{ storeItem.name }}</strong>
              <small>{{ storeItem.address }}</small>
            </span>
          </button>
        </section>

        <!-- 03 日期与时段 -->
        <section ref="picker" class="booking__card booking__picker surface-card">
          <header class="booking__card-head">
            <span class="booking__step font-display">03</span>
            <h2 class="booking__card-title">日期与时段 · 北京时间</h2>
          </header>

          <div class="booking__dates">
            <button
              v-for="date in bookingStore.dateOptions"
              :key="date.date"
              type="button" :disabled="!selectedStore" :aria-description="date.date"
              class="booking__date" :aria-pressed="bookingStore.date === date.date"
              :class="{ 'booking__date--active': bookingStore.date === date.date }"
              @click="bookingStore.setDate(date.date)"
            >
              <span class="booking__date-label">{{ date.label }}</span>
              <span class="booking__date-week">{{ date.weekday }}</span>
              <small v-if="reservedDates.has(date.date)">已保留</small>
              <small v-else-if="date.remaining != null">{{ date.remaining ? '余' + date.remaining : '无余量' }}</small>
            </button>
          </div>

          <p v-if="bookingStore.error && !bookingStore.slotId && !stale" role="alert" class="booking__error">{{ bookingStore.error }}</p>
          <p v-else-if="route.query.pet && !bookingStore.slotId && !bookingStore.loading" class="booking__slot-state">
            请重新选择到店时间，并核对门店和宠物资料。
          </p>
          <p v-if="bookingStore.loading" class="booking__slot-state" role="status">正在查询时段余量…</p>
          <button v-else-if="!bookingStore.timeSlots.length && bookingStore.date && selectedStore" type="button"
            @click="bookingStore.fetchSlots({ autoSelect: false })">
            暂无可用时段，点击重新查询
          </button>
          <div v-else class="booking__slots">
            <p v-if="requestedQueue && !bookingStore.slotId" class="booking__target">
              {{ slotText(requestedQueue) }} 已约满，可以登记候补或选择其他时段。
            </p>
            <div v-for="slot in bookingStore.timeSlots" :key="slot.id" class="booking__slot-cell">
              <button
                type="button"
                class="booking__slot" :aria-pressed="bookingStore.slotId === slot.id"
                :class="{
                  'booking__slot--active': bookingStore.slotId === slot.id,
                  'booking__slot--disabled': !slotSelectable(slot),
                  'booking__slot--offer': Boolean(offerForSlot(slot)) && bookingStore.slotId !== slot.id
                }"
                :disabled="!slotSelectable(slot)"
                @click="bookingStore.setSlot(slot.id)"
              >
                {{ slotText(slot) }}
                <small v-if="offerForSlot(slot)">候补名额已保留</small>
                <small v-else>{{ slotAvailabilityText(slot, alreadyBooked(slot)) }}</small>
              </button>
              <button
                v-if="canJoinWaitlist(slot)"
                type="button"
                class="booking__waitlist"
                :class="{ 'booking__waitlist--target': requestedQueue?.id === slot.id }"
                :aria-label="slotText(slot) + ' 登记候补'"
                :disabled="Boolean(waitlistBusy)"
                @click="onJoinWaitlist(slot)"
              >
                {{ waitlistBusy === slot.id ? '加入中…' : '登记候补' }}
              </button>
              <button
                v-else-if="waitingForSlot(slot) && (!selectedSlot || waitingForSlot(slot).id !== originalQueue?.id)"
                type="button"
                class="booking__waitlist booking__waitlist--on"
                :disabled="Boolean(waitlistBusy)"
                :aria-label="slotText(slot) + ' 候补第 ' + waitingForSlot(slot).position + ' 位，点击取消'"
                @click="leaving = waitingForSlot(slot)"
              >
                {{ waitlistBusy === slot.id ? '处理中…' : '第 ' + waitingForSlot(slot).position + ' 位 · 取消' }}
              </button>
            </div>
          </div>
          <p v-if="waitlist.error" class="booking__error" role="alert">
            暂时无法核对你的预约和候补。
            <button type="button" :disabled="waitlist.loading || bookingStore.loading" @click="refreshOffers">重新核对</button>
          </p>
          <p v-if="waitlistMessage" class="booking__waitlist-note" role="status">
            {{ waitlistMessage }} <RouterLink :to="waitlistLink(messageEntryId)">查看我的候补 →</RouterLink>
          </p>
          <p v-if="selectedOffer && selectedOfferLeft" class="booking__offer">
            候补名额已为你保留，请在 <strong>{{ countdown(selectedOfferLeft) }}</strong> 内提交预约
          </p>
          <p v-else-if="selectedOffer" class="booking__error" role="alert">保留已到期，请重新查询余量。<button type="button" @click="refreshOffers">重新查询</button></p>
          <label v-if="originalQueue?.status === 'waiting' && selectedSlot" class="booking__original">
            <input v-model="leaveOriginal" type="checkbox" :disabled="bookingStore.submitting || !!stale" />
            <span>预约成功后，退出 {{ waitlistTime(originalQueue) }} 的候补
              <small>当前第 {{ originalQueue.position }} 位。默认继续排队，退出后再次登记将排到队尾。</small>
            </span>
          </label>
          <p v-else-if="originalQueue?.status === 'offered'" class="booking__waitlist-note">
            原时段 {{ waitlistTime(originalQueue) }} 已为你保留。<RouterLink :to="waitlistLink(originalQueue.id)">查看我的候补</RouterLink>
          </p>
          <p v-if="hasWaitlistSlots && !originalQueue" class="booking__waitlist-help">
            满员时段可登记候补。按顺序递补，最多保留 {{ waitlist.offerMinutes }} 分钟，最晚到开场前。请留意消息中心。
          </p>
        </section>

        <!-- 04 优惠券 -->
        <section class="booking__card surface-card">
          <header class="booking__card-head">
            <span class="booking__step font-display">04</span>
            <h2 class="booking__card-title">优惠券</h2>
            <span class="booking__coupon-count">{{ couponStore.availableCoupons.length }} 张可用</span>
          </header>
          <CheckoutCoupons v-model="bookingStore.selectedCouponId" v-model:pending="claiming" target="service"
            :subtotal="serviceSubtotal" :disabled="bookingStore.submitting || !!stale" />
        </section>

        <!-- 05 联系与备注 -->
        <section class="booking__card surface-card">
          <header class="booking__card-head">
            <span class="booking__step font-display">05</span>
            <h2 class="booking__card-title">联系与备注</h2>
          </header>
          <p v-if="stale" class="booking__error" role="alert">
            {{ stale }} <button ref="refreshButton" type="button" @click="prepare(true)">刷新预约信息</button>
          </p>
          <p v-else-if="bookingStore.error && bookingStore.slotId" class="booking__error" role="alert">{{ bookingStore.error }}</p>
          <label class="booking__field">
            <span>联系电话</span>
            <input v-model="bookingStore.phone" type="tel" autocomplete="tel" required placeholder="填写门店联系号码" />
          </label>
          <label class="booking__field">
            <span>预约备注</span>
            <textarea
              v-model="bookingStore.note"
              rows="3"
              placeholder="比如怕生、对牛肉过敏、需要提前电话联系"
            />
          </label>
        </section>
      </div>

      <PetEditor v-if="addingPet" booking :allowed-type="bookingStore.petType"
        @saved="useNewPet" @close="addingPet = false" />
      <StickyActionBar>
        <div class="booking__bar-info">
          <button type="button" class="booking__time" :disabled="bookingStore.submitting || !selectedStore"
            @click="editTime">
            <span aria-live="polite">{{ appointmentTime }}</span>
            <IconSvg name="arrow-right" :size="14" />
          </button>
          <span class="booking__bar-meta">
            {{ [selectedPet?.name, selectedStore?.name].filter(Boolean).join(' · ') || '请完成预约信息' }}
          </span>
          <PriceText :value="payableAmount" size="lg" />
        </div>
        <button v-if="!availablePets.length" class="button-primary" type="button" @click="addingPet = true">新增档案</button>
        <button
          v-else type="button"
          class="button-primary booking__submit-btn"
          :disabled="claiming || !!stale || !selectedSlot || !bookingStore.isReady || !selectedPet || bookingStore.submitting"
          @click="submitBooking"
        >
          {{ bookingStore.submitting ? '提交中…' : '提交预约' }}
        </button>
      </StickyActionBar>
    </template>

    <EmptyState
      v-else
      icon="calendar"
      title="先从服务详情发起预约"
      description="当前没有待确认的服务预约，回服务页重新选择即可。"
      action-label="去服务页"
      @action="router.push('/service')"
    />
  </div>
</template>

<style scoped>
.new-pet { margin-left: auto; min-height: 42px; color: var(--color-primary-deep); font-weight: 600; font-size: 14px; }
.pet-guide { color: var(--color-text-soft); font-size: 14px; line-height: 1.75; }
@media (min-width: 780px) {
  .booking .booking__stack { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
  .booking__stack > :first-child, .booking__stack > :nth-child(4) { grid-column: 1 / -1; }
}
.booking {
  padding-top: var(--space-2);
  padding-bottom: var(--space-6);
}

.booking__stack {
  display: grid;
  gap: var(--space-3);
}

.booking__service {
  display: grid;
  grid-template-columns: 84px minmax(0, 1fr);
  gap: var(--space-4);
  padding: var(--space-4);
  border-radius: var(--radius-xl);
}

.booking__service img {
  width: 84px;
  height: 84px;
  border-radius: var(--radius-md);
  object-fit: cover;
  background: var(--color-surface-warm);
}

.booking__service-info {
  display: grid;
  align-content: center;
  gap: 4px;
}

.booking__service-title {
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
}

.booking__service-meta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.booking__card {
  display: grid;
  gap: var(--space-4);
  padding: var(--space-5);
  border-radius: var(--radius-lg);
}

.booking__card-head {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
}

.booking__step {
  color: var(--color-primary);
  font-size: var(--text-2xl);
  font-weight: var(--weight-bold);
  font-style: italic;
}

.booking__card-title {
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
}

.booking__coupon-count {
  color: var(--color-text-mute);
  font-size: var(--text-xs);
  margin-left: auto;
}

.booking__pets {
  display: grid;
  gap: var(--space-2);
}

.booking__store {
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

.booking__store--active {
  border-color: var(--color-primary);
  background: var(--color-primary-tint);
}

.booking__store-radio {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  border: 1.5px solid var(--color-border);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  transition: all var(--dur-base) var(--ease-out);
}

.booking__store--active .booking__store-radio {
  border-width: 5px;
  border-color: var(--color-primary-deep);
}

.booking__store-info {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.booking__store-info strong {
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
}

.booking__store-info small {
  color: var(--color-text-mute);
  font-size: var(--text-xs);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.booking__dates { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: clamp(3px, 1vw, 8px); }
.booking__picker { min-width: 0; }
.booking__date small { font-size: 12px; font-variant-numeric: tabular-nums; }
.booking__date--active small { color: #fff; }
@media (max-width: 480px) {
  .booking .booking__picker { padding-inline: 10px; }
  .booking .booking__date-label, .booking .booking__date-week { font-size: 12px; }
}
@media (max-width: 365px) {
  .booking__dates { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}

.booking__date {
  flex-shrink: 0;
  display: grid;
  justify-items: center;
  gap: 2px;
  min-width: 0;
  padding: var(--space-2) 0;
  border: 1.5px solid var(--color-border-soft);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  transition: all var(--dur-base) var(--ease-out);
}

.booking__date--active {
  border-color: var(--color-primary-deep);
  background: var(--color-primary-deep);
}

.booking__date-label {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.booking__date-week {
  color: var(--color-text-mute);
  font-size: var(--text-sm);
}

.booking__date--active .booking__date-label {
  color: var(--color-text-invert);
}

.booking__date--active .booking__date-week {
  color: #fff;
}

.booking__slots {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
}

.booking__slot-cell {
  display: grid;
  gap: 4px;
  min-width: 0;
  align-content: start;
}

.booking__slot {
  width: 100%;
  display: grid;
  justify-items: center;
  gap: 1px;
  padding: var(--space-2) 0;
  border: 1.5px solid var(--color-primary-soft);
  border-radius: var(--radius-sm);
  background: var(--color-primary-tint);
  color: var(--color-primary-deep);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  transition: all var(--dur-base) var(--ease-out);
}

.booking__slot small {
  font-size: var(--text-sm);
  font-weight: var(--weight-regular);
  opacity: 1;
}

.booking__slot--active {
  border-color: var(--color-primary-deep);
  background: var(--color-primary-deep);
  color: var(--color-text-invert);
}

.booking__slot--disabled {
  border-color: var(--color-border-soft);
  background: var(--color-bg-deep);
  color: var(--color-text-tint);
  cursor: not-allowed;
}

.booking__slot--offer {
  border-color: #e0b25e;
  background: #fff7e6;
  color: #6b4711;
}

.booking__waitlist {
  min-height: 40px;
  padding: 5px 6px;
  border: 1px dashed var(--color-primary-soft);
  border-radius: 10px;
  background: var(--color-surface);
  color: var(--color-primary-deep);
  font-size: 12px;
  font-weight: 650;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}

.booking__target {
  grid-column: 1 / -1;
  padding: 10px 12px;
  border-radius: 12px;
  background: #fff4df;
  color: #6e4a12;
  font-size: 14px;
}
.booking__waitlist--target { background: var(--color-primary-deep); color: white; border-style: solid; }
.booking__waitlist-note a { text-decoration: underline; text-underline-offset: 3px; }
.booking__original { display: flex; align-items: flex-start; gap: 10px; padding: 12px; border-radius: 14px;
  font-size: var(--text-sm); line-height: 1.5; background: var(--color-surface-warm); cursor: pointer; }
.booking__original input { appearance: auto; flex: none; width: 18px; height: 18px; margin: 2px 0 0; accent-color: var(--color-primary); }
.booking__original input:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 3px; }
.booking__original small { display: block; margin-top: 4px; font-size: var(--text-xs); color: var(--color-text-soft); }
.booking__waitlist--on {
  border-style: solid;
  border-color: #e8c786;
  background: #fff4df;
  color: #6e4a12;
}

.booking__offer {
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: #fff4df;
  color: #6b4711;
  font-size: var(--text-sm);
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.booking__offer strong {
  font-weight: var(--weight-bold);
}

.booking__waitlist-note,
.booking__waitlist-help {
  color: var(--color-text-mute);
  font-size: var(--text-sm);
  text-align: center;
  line-height: 1.6;
}

.booking__waitlist-note {
  color: var(--color-primary-deep);
  font-weight: var(--weight-semibold);
}

.booking__slot-state {
  color: var(--color-text-mute);
  font-size: var(--text-sm);
  text-align: center;
  padding: var(--space-2) 0;
}

.booking__field {
  display: grid;
  gap: var(--space-2);
}

.booking__field span {
  color: var(--color-text-soft);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.booking__field input,
.booking__field textarea {
  width: 100%;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  font-size: var(--text-body);
  transition: border-color var(--dur-base) var(--ease-out), box-shadow var(--dur-base) var(--ease-out);
}

.booking__field textarea {
  resize: none;
}

.booking__field input:focus,
.booking__field textarea:focus {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px var(--color-primary-tint);
}

.booking__error {
  color: var(--color-danger);
  font-size: var(--text-sm);
}

.booking__bar-info {
  display: grid;
  gap: 1px;
  flex: 1;
  min-width: 0;
}

.booking__bar-meta {
  color: var(--color-text-mute);
  font-size: var(--text-sm);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.booking__submit-btn {
  min-width: 132px;
}
.booking :deep(.sticky-bar) { margin-inline: 0; padding: 9px 14px; }
.booking__time {
  display: flex; align-items: center; gap: 4px; width: fit-content;
  min-height: 26px; color: var(--color-primary-deep); font-size: 14px;
  font-weight: 700; font-variant-numeric: tabular-nums;
}
.booking__time + .booking__bar-meta { margin-bottom: 3px; }
@media (max-width: 380px) {
  .booking :deep(.sticky-bar) { gap: 6px; padding-inline: 10px; }
  .booking__submit-btn { min-width: 104px; padding-inline: 10px; }
  .booking__time { font-size: 13px; }
}
</style>
