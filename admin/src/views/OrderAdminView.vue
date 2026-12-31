<script setup>
import OperationFilters from '@/components/OperationFilters.vue'
import OperationPages from '@/components/OperationPages.vue'
import { formatStoreTime } from '../../../src/lib/storeTime.js'
import PickupHandoff from '@/components/PickupHandoff.vue'
import ShipmentForm from '@/components/ShipmentForm.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { useOperationPage } from '@/composables/useOperationPage'
import StatusTag from '@/components/StatusTag.vue'
import { useOperationsStore } from '@/stores/operations'
import { orderStatusFilterOptions } from '@/utils/enumLabels'

const operationsStore = useOperationsStore()
const { query, records, searching, pages, goPage, selected, statusFilter, pending, message, refresh, selectItem, confirmStatus, applyStatus } = useOperationPage('order')
</script>

<template>
  <section class="operations-page">
    <div class="operations-page__toolbar">
      <div>
        <p class="operations-page__meta">订单管理</p>
        <h2>订单履约</h2>
      </div>
      <div class="operations-page__filters">
        <select v-model="statusFilter" aria-label="订单状态" :disabled="operationsStore.submitting">
          <option v-for="item in orderStatusFilterOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
        <button type="button" class="button-primary" :disabled="operationsStore.submitting" @click="refresh">刷新</button>
      </div>
    </div>
    <OperationFilters orders :disabled="operationsStore.submitting" />
    <p v-if="message" role="status">{{ message }}</p>
    <p v-if="operationsStore.error && !operationsStore.currentOrder?.pickup" role="alert" class="operations-page__error">{{ operationsStore.error }}</p>
    <div class="operations-page__layout">
      <aside class="operations-panel">
        <header class="operations-panel__head">订单列表 · {{ pages?.total ?? records.length }}</header>
        <input v-model="query" maxlength="80" class="operations-search" @keydown.enter="goPage(1)" type="search" aria-label="搜索订单"
          placeholder="订单号、收货人、门店、商品或运单号" autocomplete="off" :disabled="operationsStore.submitting" />
        <div v-if="searching || operationsStore.loading.orders" class="operations-panel__state">正在加载订单...</div>
        <div v-else-if="!records.length && !operationsStore.error" class="operations-panel__state">
          当前没有符合条件的订单
        </div>
        <button
          v-for="item in records"
          :key="item.id"
          type="button"
          class="operations-list-item"
          :class="{ 'is-active': operationsStore.currentOrder?.id === item.id }"
          :disabled="operationsStore.submitting"
          :aria-pressed="operationsStore.currentOrder?.id === item.id"
          @click="selectItem(item.id)"
        >
          <div>
            <strong>{{ item.order_no }}</strong>
            <p>{{ item.receiver_name_snapshot }} · {{ item.item_count }} 件</p>
            <p v-if="item.pickup_store">{{ item.pickup_store }}</p>
          </div>
          <StatusTag :status="item.status" :label="item.status_label" />
        </button>
        <OperationPages v-if="pages?.totalPages > 1" :pages="pages" :disabled="operationsStore.submitting" @change="goPage" />
      </aside>

      <article class="operations-panel operations-panel--detail">
        <header class="operations-panel__head">订单详情</header>
        <div v-if="operationsStore.loading.orderDetail" class="operations-panel__state">正在加载详情...</div>
        <template v-else-if="selected">
          <div class="operations-detail__header">
            <div>
              <h3>{{ operationsStore.currentOrder.order_no }}</h3>
              <RouterLink v-if="operationsStore.currentOrder.status === 'completed'"
                :to="{ path: '/returns', query: { q: operationsStore.currentOrder.order_no, filter: 'all' } }">查询退货记录</RouterLink>
              <p>{{ formatStoreTime(operationsStore.currentOrder.created_at) }}</p>
            </div>
            <StatusTag
              :status="operationsStore.currentOrder.status"
              :label="operationsStore.currentOrder.status_label"
            />
          </div>
          <div class="operations-detail__grid">
            <div>
              <span>{{ operationsStore.currentOrder.pickup ? '提货人' : '收货人' }}</span>
              <strong>{{ operationsStore.currentOrder.receiver_name_snapshot }}</strong>
            </div>
            <div>
              <span>联系电话</span>
              <strong>{{ operationsStore.currentOrder.receiver_phone_snapshot }}</strong>
            </div>
            <div v-if="operationsStore.currentOrder.pickup" class="operations-detail__full">
              <span>自提门店</span>
              <strong>{{ operationsStore.currentOrder.pickup.address }}</strong>
            </div>
            <div v-else class="operations-detail__full">
              <span>收货地址</span>
              <strong>
                {{ operationsStore.currentOrder.receiver_region_snapshot }}
                {{ operationsStore.currentOrder.receiver_address_snapshot }}
              </strong>
            </div>
            <div v-if="operationsStore.currentOrder.discount_amount">
              <span>{{ operationsStore.currentOrder.coupon_name_snapshot || '优惠抵扣' }}</span>
              <strong>−¥{{ operationsStore.currentOrder.discount_amount }}</strong>
            </div>
            <div>
              <span>应付金额</span>
              <strong>¥{{ operationsStore.currentOrder.payable_amount ?? operationsStore.currentOrder.total_amount }}</strong>
            </div>
            <div class="operations-detail__full">
              <span>备注</span>
              <strong>{{ operationsStore.currentOrder.remark || '无' }}</strong>
            </div>
          </div>
          <div class="operations-detail__items">
            <h4>商品明细</h4>
            <article v-for="item in operationsStore.currentOrder.items" :key="item.id" class="operations-detail__item">
              <div>
                <strong>{{ item.product_title_snapshot }}</strong>
                <p>{{ item.spec_label_snapshot }} · x{{ item.quantity }}</p>
              </div>
              <span>¥{{ item.line_total }}</span>
            </article>
          </div>
          <PickupHandoff v-if="operationsStore.currentOrder.pickup" :key="operationsStore.currentOrder.id"
            :order="operationsStore.currentOrder" :error="operationsStore.error" :disabled="operationsStore.submitting"
            @action="confirmStatus" />
          <ShipmentForm v-else-if="operationsStore.currentOrder.status === 'pendingShipment'"
            :key="operationsStore.currentOrder.id" :disabled="operationsStore.submitting"
            @ship="confirmStatus('pendingReceipt', $event)" />
          <section v-if="operationsStore.currentOrder.tracking_no" class="shipment-info">
            <h4>{{ operationsStore.currentOrder.carrier }}</h4>
            <strong>{{ operationsStore.currentOrder.tracking_no }}</strong>
            <p>已发货 · {{ formatStoreTime(operationsStore.currentOrder.shipped_at) }}</p>
            <p v-if="operationsStore.currentOrder.received_at">顾客已收货 · {{ formatStoreTime(operationsStore.currentOrder.received_at) }}</p>
          </section>
          <div v-if="['pendingShipment', 'pendingReceipt'].includes(operationsStore.currentOrder.status)" class="operations-detail__actions">
            <button v-if="operationsStore.currentOrder.status === 'pendingShipment'" type="button" class="button-secondary" :disabled="operationsStore.submitting" @click="confirmStatus('cancelled')" >
              取消订单
            </button>
            <button type="button" class="button-primary" :disabled="operationsStore.submitting" @click="confirmStatus('completed')">
              标记完成
            </button>
          </div>
        </template>
        <div v-else class="operations-panel__state">选择一条订单查看详情。</div>
      </article>
    </div>
    <ConfirmDialog v-if="pending" open :title="pending.shipment ? '核对发货信息' : '确定' + pending.label + '？'"
      :desc="pending.shipment ? pending.number + ' · ' + pending.shipment.carrier + ' ' + pending.shipment.tracking_no : pending.number + '，确认后无法撤销。'" :confirm-label="pending.label"
      :danger="pending.status === 'cancelled'" @cancel="pending = null" @confirm="applyStatus" />
  </section>
</template>

<style scoped>
.operations-search { display: block; min-width: 0; width: 100%; min-height: 42px; border-radius: 12px; padding: 0 12px; border: 1px solid #d8cbbd; background: white; }
.operations-panel { min-width: 0; }
.operations-list-item { overflow-wrap: anywhere; }
.shipment-info { display: grid; gap: 6px; padding: 16px; background: #edf5eb; border-radius: 16px; overflow-wrap: anywhere; }
.shipment-info p { font-size: 13px; color: #475a4b; }
.operations-panel, .operations-detail__grid > div { min-width: 0; overflow-wrap: anywhere; }
.operations-page {
  display: grid;
  gap: 20px;
}

.operations-page__toolbar,
.operations-page__filters,
.operations-detail__header,
.operations-detail__actions,
.operations-detail__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.operations-page__meta {
  color: #866549;
}

.operations-page__filters select {
  min-height: 40px;
  padding: 0 12px;
  border: 1px solid #d8cbbd;
  border-radius: 999px;
}

.operations-page__error,
.operations-panel__state {
  padding: 16px;
  border-radius: 16px;
  background: #f6efe6;
}

.operations-page__error {
  color: #b15b38;
}

.operations-page__layout {
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  gap: 20px;
}

.operations-panel {
  display: grid;
  gap: 12px;
  align-content: start;
  padding: 20px;
  border-radius: 24px;
  background: #fff7ef;
}

.operations-panel__head {
  font-weight: 600;
}

.operations-list-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px;
  border: 0;
  border-radius: 16px;
  background: #fffdfa;
  text-align: left;
}

.operations-list-item.is-active {
  outline: 1px solid #866549;
}

.operations-list-item p,
.operations-detail__item p {
  color: #6d5e4e;
}

.operations-detail__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.operations-detail__grid span,
.operations-detail__items h4 {
  color: #866549;
}

.operations-detail__full {
  grid-column: 1 / -1;
}

.operations-detail__items {
  display: grid;
  gap: 12px;
}

.operations-detail__item {
  padding: 14px;
  border-radius: 16px;
  background: #fffdfa;
}

.button-primary,
.button-secondary {
  min-height: 40px;
  padding: 0 16px;
  border: 0;
  border-radius: 999px;
}

.button-primary {
  background: #29211b;
  color: #fff;
}

.button-secondary {
  background: #eadfd1;
}

@media (max-width: 900px) {
  .operations-page__layout {
    grid-template-columns: 1fr;
  }

  .operations-detail__grid {
    grid-template-columns: 1fr;
  }
}
</style>
