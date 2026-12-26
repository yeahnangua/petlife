<script setup>
import MyReview from '@/components/MyReview.vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { formatStoreTime } from '@/lib/storeTime'
import { newCheckoutId } from '@/lib/checkout'
import { bookingCalendar } from '@/lib/bookingCalendar'
import { adaptBooking } from '@/adapters/order'
import { useToast } from '@/composables/useToast'
import RescheduleSheet from '@/components/RescheduleSheet.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import IconSvg from '@/components/IconSvg.vue'
import PriceText from '@/components/PriceText.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { useBookingStore } from '@/stores/booking'

const route = useRoute()
const router = useRouter()
const bookingStore = useBookingStore()

const confirmOpen = ref(false)
const editing = ref(false)
const { success, toast } = useToast()
const calendar = computed(() => bookingDetail.value?.can_reschedule ? bookingCalendar(bookingDetail.value) : '')

function rebook() {
  const { service_id, store_id, pet_id } = bookingDetail.value
  router.push({ path: '/booking/confirm', query: {
    service: service_id, store: store_id, pet: pet_id, request: newCheckoutId()
  } })
}

function saved(detail) {
  editing.value = false
  bookingStore.currentBooking = adaptBooking(detail)
  bookingStore.currentBookingDetail = detail
  bookingStore.error = ''
  success('已改期至 ' + detail.scheduled_at)
}

function refresh() {
  editing.value = false
  toast('预约状态已变化，正在刷新')
  bookingStore.fetchBookingDetail(route.params.id).catch(() => {})
}

onMounted(() => {
  bookingStore.fetchBookingDetail(route.params.id).catch(() => {})
})

const booking = computed(() => bookingStore.currentBooking?.id === route.params.id ? bookingStore.currentBooking : null)
const bookingDetail = computed(() => bookingStore.currentBookingDetail?.id === route.params.id ? bookingStore.currentBookingDetail : null)

async function cancelCurrentBooking() {
  confirmOpen.value = false
  await bookingStore.cancelBooking(route.params.id).catch(error => {
    if (error.status === 409) refresh()
  })
}
</script>

<template>
  <div class="bdetail page-pad">
    <div v-if="bookingStore.loading && !booking" class="bdetail__stack">
      <SkeletonBlock variant="card" />
      <SkeletonBlock variant="text" :lines="3" />
    </div>

    <template v-else-if="booking">
      <div class="bdetail__stack">
        <!-- 状态卡 -->
        <section class="bdetail__status">
          <div class="bdetail__status-row">
            <h2 class="bdetail__status-label font-display">{{ booking.statusLabel }}</h2>
            <StatusBadge :status="booking.status" :label="booking.statusLabel" />
          </div>
          <p class="bdetail__status-meta">创建时间 {{ formatStoreTime(booking.createdAt) }}</p>
          <p class="bdetail__status-no">预约号 {{ booking.orderNo }}</p>
        </section>

        <!-- 服务信息 -->
        <section class="bdetail__card surface-card">
          <article class="bdetail__service">
            <img :src="booking.service.cover" :alt="booking.service.title" loading="lazy" />
            <div class="bdetail__service-info">
              <h3>{{ booking.service.title }}</h3>
              <p class="bdetail__service-pet">
                <IconSvg name="paw" :size="13" :stroke="2" />
                {{ booking.pet.name }}
              </p>
              <p v-if="booking.discountAmount">{{ booking.couponName }} · 已减 ¥{{ booking.discountAmount }}</p>
              <PriceText :value="booking.payableAmount" size="md" />
            </div>
          </article>
        </section>

        <!-- 到店信息 -->
        <section class="bdetail__card surface-card">
          <h3 class="bdetail__card-title">到店信息</h3>
          <div class="bdetail__rows">
            <p class="bdetail__row">
              <IconSvg name="location" :size="15" :stroke="1.8" />
              {{ booking.store }}
            </p>
            <p class="bdetail__row">
              <IconSvg name="calendar" :size="15" :stroke="1.8" />
              {{ booking.scheduledAt }}
            </p>
            <p v-if="bookingDetail?.store_contact?.address" class="bdetail__row">
              <IconSvg name="location" :size="15" :stroke="1.8" />
              {{ bookingDetail.store_contact.address }}
            </p>
            <p v-if="bookingDetail?.store_contact?.phone" class="bdetail__row">
              <IconSvg name="phone" :size="15" :stroke="1.8" />
              {{ bookingDetail.store_contact.phone }}
            </p>
            <p v-if="bookingDetail?.contact_phone" class="bdetail__row">
              <IconSvg name="phone" :size="15" :stroke="1.8" />
              预约联系电话 · {{ bookingDetail.contact_phone }}
            </p>
            <p v-if="bookingDetail?.note" class="bdetail__row bdetail__row--note">
              <IconSvg name="chat" :size="15" :stroke="1.8" />
              {{ bookingDetail.note }}
            </p>
          </div>
        </section>

        <router-link class="button-secondary" :to="'/support/booking/' + booking.id">联系商家 · 预约咨询</router-link>
        <p v-if="bookingStore.error" role="alert">{{ bookingStore.error }}</p>
        <div v-if="bookingDetail?.can_reschedule" class="bdetail__manage">
          <button class="button-primary" :disabled="bookingStore.submitting" @click="editing = true">更改时间</button>
          <a v-if="calendar" class="button-secondary" :download="'PetLife-' + bookingDetail.booking_date + '.ics'"
            :href="'data:text/calendar;charset=utf-8,' + encodeURIComponent(calendar)">添加到日历</a>
          <RescheduleSheet v-if="editing" :booking="bookingDetail" @close="editing = false" @saved="saved" @refresh="refresh" />
        </div>
        <MyReview v-if="booking.status === 'completed'" kind="service" :source="booking.id"
          :initial="bookingDetail?.review" :title="booking.service.title" />
        <button v-if="bookingDetail?.service_id && ['completed', 'cancelled'].includes(booking.status)"
          class="button-primary" type="button" @click="rebook">再次预约</button>
        <button
          v-if="bookingDetail?.can_cancel"
          type="button"
          class="button-secondary bdetail__cancel"
          :disabled="bookingStore.submitting"
          @click="confirmOpen = true"
        >
          {{ bookingStore.submitting ? '处理中…' : '取消预约' }}
        </button>
      </div>

      <ConfirmDialog
        :open="confirmOpen"
        title="取消这次预约？"
        :desc="`${booking.service.title} · ${booking.scheduledAt}${booking.couponId ? '，已使用的优惠券不会退回。' : ''}`"
        confirm-label="取消预约"
        danger
        @confirm="cancelCurrentBooking"
        @cancel="confirmOpen = false"
      />
    </template>

    <EmptyState
      v-else
      icon="calendar"
      title="预约详情加载失败"
      :description="bookingStore.error || '请稍后再试。'"
      action-label="返回订单页"
      @action="router.push('/orders')"
    />
  </div>
</template>

<style scoped>
.bdetail__manage { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 12px; }
.bdetail__manage > * { padding-inline: 7px; }
.bdetail {
  padding-top: var(--space-2);
  padding-bottom: var(--space-6);
}

.bdetail__stack {
  display: grid;
  gap: var(--space-3);
}

.bdetail__status {
  display: grid;
  gap: 4px;
  padding: var(--space-5);
  border-radius: var(--radius-xl);
  background: linear-gradient(150deg, #41576B, #34465A);
  color: var(--color-text-invert);
  box-shadow: var(--shadow-md);
}

.bdetail__status-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.bdetail__status-label {
  font-size: var(--text-2xl);
  font-weight: var(--weight-semibold);
}

.bdetail__status-meta {
  color: rgba(247, 244, 236, 0.66);
  font-size: var(--text-xs);
}

.bdetail__status-no {
  color: rgba(247, 244, 236, 0.5);
  font-size: var(--text-2xs);
  font-family: var(--font-mono);
}

.bdetail__card {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-5);
  border-radius: var(--radius-lg);
}

.bdetail__card-title {
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
}

.bdetail__service {
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr);
  gap: var(--space-4);
}

.bdetail__service img {
  width: 76px;
  height: 76px;
  border-radius: var(--radius-md);
  object-fit: cover;
  background: var(--color-surface-warm);
}

.bdetail__service-info {
  display: grid;
  align-content: center;
  gap: 4px;
}

.bdetail__service-info h3 {
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
}

.bdetail__service-pet {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.bdetail__rows {
  display: grid;
  gap: var(--space-3);
}

.bdetail__row {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  color: var(--color-text-soft);
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
}

.bdetail__row :deep(.icon-svg) {
  flex-shrink: 0;
  transform: translateY(2px);
  color: var(--color-sky);
}

.bdetail__row--note {
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--color-surface-warm);
}

.bdetail__cancel {
  width: 100%;
}
</style>
