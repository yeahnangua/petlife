<script setup>
import OperationFilters from '@/components/OperationFilters.vue'
import OperationPages from '@/components/OperationPages.vue'
import { formatStoreTime } from '../../../src/lib/storeTime.js'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { useOperationPage } from '@/composables/useOperationPage'
import StatusTag from '@/components/StatusTag.vue'
import { useOperationsStore } from '@/stores/operations'
import { bookingStatusFilterOptions } from '@/utils/enumLabels'

const operationsStore = useOperationsStore()
const { query, records, searching, pages, goPage, selected, statusFilter, pending, message, refresh, selectItem, confirmStatus, applyStatus } = useOperationPage('booking')
</script>

<template>
  <section class="operations-page">
    <div class="operations-page__toolbar">
      <OperationFilters :disabled="operationsStore.submitting" />
      <div class="operations-page__filters">
        <label>状态
          <select v-model="statusFilter" aria-label="预约状态" :disabled="operationsStore.submitting">
            <option v-for="item in bookingStatusFilterOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
          </select>
        </label>
        <button type="button" class="button-primary" :disabled="operationsStore.submitting" @click="refresh">刷新</button>
      </div>
    </div>
    <p v-if="message" role="status">{{ message }}</p>
    <p v-if="operationsStore.error" role="alert" class="operations-page__error">{{ operationsStore.error }}</p>
    <div class="operations-page__layout">
      <aside class="operations-panel">
        <h2 class="operations-panel__head">预约列表 · {{ pages?.total ?? records.length }}</h2>
        <input v-model="query" maxlength="80" class="operations-search" @keydown.enter="goPage(1)" type="search" aria-label="搜索预约"
          placeholder="预约号、服务、宠物或门店" autocomplete="off" :disabled="operationsStore.submitting" />
        <div v-if="searching || operationsStore.loading.bookings" class="operations-panel__state">正在加载预约...</div>
        <div v-else-if="!records.length && !operationsStore.error" class="operations-panel__state">
          当前没有符合条件的预约
        </div>
        <button
          v-for="item in records"
          :key="item.id"
          type="button"
          class="operations-list-item"
          :class="{ 'is-active': operationsStore.currentBooking?.id === item.id }"
          :disabled="operationsStore.submitting"
          :aria-pressed="operationsStore.currentBooking?.id === item.id"
          @click="selectItem(item.id)"
        >
          <div>
            <strong>{{ item.booking_no }}</strong>
            <p>{{ item.pet_name_snapshot }} · {{ item.scheduled_at }}</p>
          </div>
          <StatusTag :status="item.status" :label="item.status_label" />
        </button>
        <OperationPages v-if="pages?.totalPages > 1" :pages="pages" :disabled="operationsStore.submitting" @change="goPage" />
      </aside>

      <article class="operations-panel operations-panel--detail">
        <h2 class="operations-panel__head">预约详情</h2>
        <div v-if="operationsStore.loading.bookingDetail" class="operations-panel__state">正在加载详情...</div>
        <template v-else-if="selected">
          <div class="operations-detail__header">
            <div>
              <h3>{{ operationsStore.currentBooking.booking_no }}</h3>
              <p>{{ formatStoreTime(operationsStore.currentBooking.created_at) }}</p>
            </div>
            <StatusTag
              :status="operationsStore.currentBooking.status"
              :label="operationsStore.currentBooking.status_label"
            />
          </div>
          <div class="operations-detail__grid">
            <div>
              <span>宠物</span>
              <strong>{{ operationsStore.currentBooking.pet_name_snapshot }}</strong>
            </div>
            <div>
              <span>服务</span>
              <strong>{{ operationsStore.currentBooking.service_title_snapshot }}</strong>
            </div>
            <div>
              <span>门店</span>
              <strong>{{ operationsStore.currentBooking.store_name_snapshot }}</strong>
            </div>
            <div>
              <span>时段</span>
              <strong>{{ operationsStore.currentBooking.scheduled_at }}</strong>
            </div>
            <div>
              <span>联系电话</span>
              <strong>{{ operationsStore.currentBooking.contact_phone }}</strong>
            </div>
            <div v-if="operationsStore.currentBooking.discount_amount">
              <span>{{ operationsStore.currentBooking.coupon_name_snapshot || '优惠抵扣' }}</span>
              <strong>−¥{{ operationsStore.currentBooking.discount_amount }}</strong>
            </div>
            <div>
              <span>应付金额</span>
              <strong>¥{{ operationsStore.currentBooking.payable_amount ?? operationsStore.currentBooking.service_price_snapshot }}</strong>
            </div>
            <div class="operations-detail__full">
              <span>备注</span>
              <strong>{{ operationsStore.currentBooking.note || '无' }}</strong>
            </div>
          </div>
          <div v-if="operationsStore.currentBooking.status === 'pendingService'" class="operations-detail__actions">
            <button type="button" class="button-secondary" :disabled="operationsStore.submitting" @click="confirmStatus('cancelled')">
              取消预约
            </button>
            <button type="button" class="button-primary" :disabled="operationsStore.submitting" @click="confirmStatus('completed')">
              标记完成
            </button>
          </div>
        </template>
        <div v-else class="operations-panel__state">选择一条预约查看详情。</div>
      </article>
    </div>
    <ConfirmDialog v-if="pending" open :title="'确定' + pending.label + '？'"
      :desc="pending.number + ' · ' + pending.time + '，确认后无法撤销。'" :confirm-label="pending.label"
      :danger="pending.status === 'cancelled'" @cancel="pending = null" @confirm="applyStatus" />
  </section>
</template>
