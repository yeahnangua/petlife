<script setup>
import { slotText } from '@/lib/storeTime'
import { computed, defineAsyncComponent, nextTick, onMounted, ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import EmptyState from '@/components/EmptyState.vue'
import IconSvg from '@/components/IconSvg.vue'
import PetCard from '@/components/PetCard.vue'
import PriceText from '@/components/PriceText.vue'
import StickyActionBar from '@/components/StickyActionBar.vue'
import { formatCurrency } from '@/lib/pricing'
import { useAuthStore } from '@/stores/auth'
import { useCatalogStore } from '@/stores/catalog'
import { useBookingStore } from '@/stores/booking'
import { useCouponStore } from '@/stores/coupons'
import { useProfileStore } from '@/stores/profile'

const router = useRouter()
const bookingStore = useBookingStore()
const couponStore = useCouponStore()
const profileStore = useProfileStore()

const route = useRoute()
const catalog = useCatalogStore()
const auth = useAuthStore()
const preparing = ref(true)
const PetEditor = defineAsyncComponent(() => import('@/components/PetEditor.vue'))
const addingPet = ref(false)
const petsError = ref('')
async function loadPets() {
  await profileStore.fetchPets()
  petsError.value = profileStore.petsError
  const preferred = profileStore.preferredPetId
  if (!bookingStore.petId && !route.query.pet && !petsError.value && availablePets.value.some(pet => pet.id === preferred)) {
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

  const { service, store, date, request, slot, pet } = route.query
  if (typeof service === 'string' && service && (reload || bookingStore.serviceId !== service || (request && bookingStore.requestId !== request))) {
    await catalog.fetchServiceDetail(service)
    if (catalog.error.stores) {
      storeError.value = catalog.error.stores
      preparing.value = false
      return
    }
    if (catalog.currentService?.id !== service) {
      if (reload) stale.value = '暂时无法刷新预约信息，请重试'
      preparing.value = false
      return
    }
    bookingStore.prepareFromService(catalog.currentService, {
      petId: typeof pet === 'string' ? pet : undefined,
      requestId: typeof request === 'string' && /^[a-f0-9]{32}$/.test(request) ? request : undefined,
      dateOptions: catalog.serviceDates,
      slotId: typeof slot === 'string' ? slot : undefined,
      storeId: catalog.serviceStores.some((s) => s.id === store) ? store : catalog.selectedStoreId,
      date: catalog.serviceDates.some((d) => d.date === date) ? date : catalog.selectedSlotDate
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
      loadPets(), bookingStore.fetchSlots(),
      couponStore.fetchCoupons({ subtotal: serviceSubtotal.value, target: 'service' })
    ])
    if (!selectedPet.value) bookingStore.setPet(null)
    if (reload || typeof pet === 'string') bookingStore.setSlot(null)
    if (!selectedCoupon.value) bookingStore.selectedCouponId = reload ? '' : couponStore.bestCoupon?.id ?? ''
  }
  preparing.value = false
}
onMounted(() => prepare())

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

async function submitBooking() {
  const slot = bookingStore.timeSlots.find(item => item.id === bookingStore.slotId)
  if (stale.value || !selectedStore.value || !slot || !bookingStore.isReady || bookingStore.submitting || !selectedPet.value) return
  try {
    const booking = await bookingStore.submitBooking({
      service: currentService.value.title, price: serviceSubtotal.value, payable: payableAmount.value,
      duration: currentService.value.duration, pet: selectedPet.value.name,
      store: selectedStore.value.name, address: selectedStore.value.address,
      slot: slot.label, start: slot.start
    })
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
    <p v-if="preparing" role="status">正在确认门店和可预约时段…</p>
    <EmptyState v-else-if="storeError" title="暂时无法查询门店" :description="storeError"
      action-label="重新查询门店" @action="prepare(Boolean(stale))" />
    <EmptyState v-else-if="!currentService || (route.query.service && route.query.service !== currentService.id)"
      title="请重新选择预约服务" action-label="查看到店服务" @action="router.replace('/service')" />
    <EmptyState v-else-if="petsError" title="暂时无法获取宠物档案" :description="petsError"
      action-label="重新加载" @action="loadPets" />
    <template v-else-if="currentService">
      <div class="booking__stack">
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
        <section class="booking__card surface-card">
          <header class="booking__card-head">
            <span class="booking__step font-display">03</span>
            <h2 class="booking__card-title">日期与时段 · 北京时间</h2>
          </header>

          <div class="booking__dates hide-scroll">
            <button
              v-for="date in bookingStore.dateOptions"
              :key="date.date"
              type="button"
              class="booking__date" :aria-pressed="bookingStore.date === date.date"
              :class="{ 'booking__date--active': bookingStore.date === date.date }"
              @click="bookingStore.setDate(date.date)"
            >
              <span class="booking__date-label">{{ date.label }}</span>
              <span class="booking__date-week">{{ date.weekday }}</span>
            </button>
          </div>

          <p v-if="route.query.pet && !bookingStore.slotId && !bookingStore.loading" class="booking__slot-state">
            请重新选择到店时间，并核对门店和宠物资料。
          </p>
          <p v-if="bookingStore.loading" class="booking__slot-state">正在查询时段余量…</p>
          <button v-else-if="!bookingStore.timeSlots.length" type="button" @click="bookingStore.fetchSlots()">
            暂无可用时段，点击重新查询
          </button>
          <div v-else class="booking__slots">
            <button
              v-for="slot in bookingStore.timeSlots"
              :key="slot.id"
              type="button"
              class="booking__slot" :aria-pressed="bookingStore.slotId === slot.id"
              :class="{
                'booking__slot--active': bookingStore.slotId === slot.id,
                'booking__slot--disabled': !slot.available
              }"
              :disabled="!slot.available"
              @click="bookingStore.setSlot(slot.id)"
            >
              {{ slotText(slot) }}
              <small v-if="slot.available">余 {{ slot.remaining }}</small>
              <small v-else>{{ slot.started ? '已开始' : slot.paused ? '暂停预约' : '已约满' }}</small>
            </button>
          </div>
        </section>

        <!-- 04 优惠券 -->
        <section class="booking__card surface-card">
          <header class="booking__card-head">
            <span class="booking__step font-display">04</span>
            <h2 class="booking__card-title">优惠券</h2>
            <span class="booking__coupon-count">{{ couponStore.availableCoupons.length }} 张可用</span>
          </header>
          <p v-if="couponStore.error" role="alert">优惠券加载失败，当前按原价预约。</p>
          <div v-if="couponStore.availableCoupons.length" class="booking__coupons">
            <label class="booking__coupon" :class="{ 'booking__coupon--active': !bookingStore.selectedCouponId }">
              <input v-model="bookingStore.selectedCouponId" name="coupon" type="radio" value="" class="sr-only" />
              <span>本次不使用优惠券</span>
            </label>
            <label
              v-for="coupon in couponStore.availableCoupons"
              :key="coupon.id"
              class="booking__coupon"
              :class="{ 'booking__coupon--active': bookingStore.selectedCouponId === coupon.id }"
            >
              <input v-model="bookingStore.selectedCouponId" name="coupon" type="radio" :value="coupon.id" class="sr-only" />
              <span class="booking__coupon-main">
                <strong>{{ coupon.name }}</strong>
                <small>{{ coupon.description || `满 ${coupon.minOrderAmount} 减 ${coupon.amount}` }}</small>
              </span>
              <span class="booking__coupon-amount">-{{ formatCurrency(coupon.amount) }}</span>
            </label>
          </div>
          <div v-if="couponStore.checkoutUnavailableCoupons.length" class="booking__coupons booking__coupons--muted">
            <article
              v-for="coupon in couponStore.checkoutUnavailableCoupons"
              :key="coupon.id"
              class="booking__coupon booking__coupon--disabled"
            >
              <span class="booking__coupon-main">
                <strong>{{ coupon.name }}</strong>
                <small>{{ coupon.unavailableReason || `满 ${coupon.minOrderAmount} 可用` }}</small>
              </span>
              <span class="booking__coupon-amount">-{{ formatCurrency(coupon.amount) }}</span>
            </article>
          </div>
          <p
            v-if="!couponStore.error && !couponStore.availableCoupons.length && !couponStore.checkoutUnavailableCoupons.length"
            class="booking__coupon-empty"
          >
            暂无可用优惠券
          </p>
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
          <p v-else-if="bookingStore.error" class="booking__error" role="alert">{{ bookingStore.error }}</p>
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
          <span class="booking__bar-meta">
            {{ [selectedPet?.name, selectedStore?.name].filter(Boolean).join(' · ') || '请完成预约信息' }}
          </span>
          <PriceText :value="payableAmount" size="lg" />
        </div>
        <button v-if="!availablePets.length" class="button-primary" type="button" @click="addingPet = true">新增档案</button>
        <button
          v-else type="button"
          class="button-primary booking__submit-btn"
          :disabled="!!stale || !bookingStore.isReady || !selectedPet || bookingStore.submitting"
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
.booking__coupon:focus-within { outline: 2px solid var(--color-primary); }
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

.booking__coupon-count,
.booking__coupon-empty {
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.booking__coupon-count {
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

.booking__dates {
  display: flex;
  gap: var(--space-2);
  overflow-x: auto;
  padding-bottom: 2px;
}

.booking__date {
  flex-shrink: 0;
  display: grid;
  justify-items: center;
  gap: 2px;
  min-width: 62px;
  padding: var(--space-2) var(--space-3);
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

.booking__slot {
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

.booking__slot-state {
  color: var(--color-text-mute);
  font-size: var(--text-sm);
  text-align: center;
  padding: var(--space-2) 0;
}

.booking__coupons {
  display: grid;
  gap: var(--space-2);
}

.booking__coupons--muted {
  margin-top: calc(var(--space-2) * -1);
}

.booking__coupon {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1.5px solid var(--color-border-soft);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}

.booking__coupon--active {
  border-color: var(--color-primary-deep);
  background: var(--color-primary-tint);
}

.booking__coupon--disabled {
  opacity: 0.58;
}

.booking__coupon-main {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.booking__coupon-main strong {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.booking__coupon-main small {
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.booking__coupon-amount {
  flex-shrink: 0;
  color: var(--color-coral);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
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
</style>
