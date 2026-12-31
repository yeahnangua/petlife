<script setup>
import PickupPass from '@/components/PickupPass.vue'
import MyReview from '@/components/MyReview.vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BuyAgain from '@/components/BuyAgain.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import IconSvg from '@/components/IconSvg.vue'
import PriceText from '@/components/PriceText.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { formatStoreTime } from '@/lib/storeTime'
import { useToast } from '@/composables/useToast'
import { useAccountStore } from '@/stores/account'
import { cancelOrder, confirmReceipt, getOrderDetail } from '@/api/user'
import { adaptOrder } from '@/adapters/order'
import { formatCurrency } from '@/lib/pricing'
import { returnLabels } from '@/shared/returns/returns'

const route = useRoute()
const router = useRouter()

const loading = ref(false)
const error = ref('')
const order = ref(null)
const confirmOpen = ref(false)
const saving = ref(false)
const account = useAccountStore()
const { toast, success } = useToast()
const cancellable = computed(() => ['pendingShipment', 'pendingPreparation', 'readyForPickup'].includes(order.value?.status))
const receiving = computed(() => order.value?.status === 'pendingReceipt')

function setOrder(row) {
  order.value = adaptOrder(row)
  const index = account.productOrders.findIndex(item => item.id === row.id)
  if (index !== -1) {
    // A collection code belongs to this detail view only.
    const { pickup, ...summary } = order.value
    account.productOrders[index] = summary
  }
}

async function copyTracking() {
  try {
    await navigator.clipboard.writeText(order.value.trackingNo)
    success('运单号已复制')
  } catch {
    toast('请长按运单号复制')
  }
}

async function submitAction() {
  if (saving.value || !confirmOpen.value || (!cancellable.value && !receiving.value)) return
  const receive = receiving.value
  confirmOpen.value = false
  saving.value = true
  error.value = ''
  try {
    const data = receive
      ? await confirmReceipt(order.value.id)
      : await cancelOrder(order.value.id, order.value.status)
    setOrder(data.order)
    success(receive ? '已确认收货' : '订单已取消')
  } catch (err) {
    if (err.status === 409) {
      await loadOrder()
      error.value = '订单状态已更新，请核对详情'
    } else {
      error.value = '暂时无法确认操作结果，请刷新订单后再试'
    }
  } finally {
    saving.value = false
  }
}

const itemCountLabel = computed(() => order.value?.itemCount || order.value?.items.length || 0)

async function loadOrder() {
  loading.value = true
  error.value = ''

  try {
    const data = await getOrderDetail(route.params.id)
    setOrder(data.order)
  } catch (requestError) {
    if (order.value?.pickup?.code) order.value = null
    error.value = requestError instanceof Error ? requestError.message : '订单加载失败'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  loadOrder()
})
</script>

<template>
  <div class="odetail page-pad">
    <div v-if="loading" class="odetail__stack">
      <SkeletonBlock variant="card" />
      <SkeletonBlock variant="text" :lines="3" />
    </div>

    <template v-else-if="order">
      <div class="odetail__stack">
        <!-- 状态卡（深色块） -->
        <section class="odetail__status">
          <div class="odetail__status-row">
            <h2 class="odetail__status-label font-display">{{ order.statusLabel }}</h2>
            <button type="button" class="odetail__refresh" :disabled="saving" @click="loadOrder">刷新订单</button>
          </div>
          <p class="odetail__status-meta">下单时间 {{ formatStoreTime(order.createdAt) }}</p>
          <p class="odetail__status-no">订单号 {{ order.orderNo }}</p>
        </section>

        <section v-if="order.trackingNo" class="odetail__card surface-card dispatch">
          <h3 class="odetail__card-title">{{ order.carrier }}</h3>
          <div class="dispatch__tracking">
            <strong>{{ order.trackingNo }}</strong>
            <button type="button" @click="copyTracking">复制运单号</button>
          </div>
          <ol class="dispatch__steps">
            <li>已下单 <time>{{ formatStoreTime(order.createdAt).slice(5, 16) }}</time></li>
            <li>已发货 <time>{{ formatStoreTime(order.shippedAt).slice(5, 16) }}</time></li>
            <li :class="{ waiting: receiving }">{{ receiving ? '待收货' : order.receivedAt ? '已收货' : '已完成' }}
              <time v-if="order.receivedAt">{{ formatStoreTime(order.receivedAt).slice(5, 16) }}</time>
            </li>
          </ol>
          <button v-if="receiving" type="button" class="button-primary" :disabled="saving" @click="confirmOpen = true">
            {{ saving ? '正在确认…' : '确认收货' }}
          </button>
        </section>
        <p v-if="error" role="alert">{{ error }}</p>

        <PickupPass v-if="order.pickup" :order="order" />
        <section v-else class="odetail__card surface-card">
          <h3 class="odetail__card-title">收货信息</h3>
          <strong v-if="order.receiver">{{ order.receiver }} · {{ order.receiverPhone }}</strong>
          <p class="odetail__address">
            <IconSvg name="location" :size="15" :stroke="1.8" />
            {{ order.address }}
          </p>
          <p v-if="order.remark" class="odetail__remark">备注：{{ order.remark }}</p>
        </section>

        <!-- 商品清单 -->
        <section class="odetail__card surface-card">
          <h3 class="odetail__card-title">商品清单 · {{ itemCountLabel }} 件</h3>
          <article v-for="item in order.items" :key="item.id" class="odetail__item">
            <img :src="item.cover" :alt="item.title" loading="lazy" />
            <div class="odetail__item-info">
              <strong><router-link :to="'/product/' + item.productId">{{ item.title }}</router-link></strong>
              <p>{{ item.specLabel }} · x{{ item.quantity }}</p>
            </div>
            <PriceText :value="item.totalAmount" size="sm" />
            <BuyAgain v-if="['completed','cancelled'].includes(order.status) && item.productId" :item="item">
              <RouterLink v-if="order.status === 'completed' && item.lineId" class="restock" :to="{ path: '/care', query: { line: item.lineId } }">
                <IconSvg name="calendar" :size="15" />设补货提醒
              </RouterLink>
              <RouterLink v-if="order.status === 'completed' && item.lineId" class="restock"
                :to="item.latestReturn ? '/returns/' + item.latestReturn.id : '/returns/new/' + item.lineId">
                <IconSvg name="box" :size="15" />{{ item.latestReturn ? '退货 · ' + returnLabels[item.latestReturn.status] : '申请退货' }}
              </RouterLink>
            </BuyAgain>
            <MyReview v-if="order.status === 'completed' && item.lineId" kind="product"
              :source="item.lineId" :initial="item.review" :title="item.title" />
          </article>
        </section>

        <!-- 金额明细 -->
        <section class="odetail__card surface-card">
          <h3 class="odetail__card-title">金额明细</h3>
          <div class="odetail__amounts">
            <div><span>商品金额</span><strong>{{ formatCurrency(order.subtotalAmount) }}</strong></div>
            <div><span>运费</span><strong>{{ formatCurrency(order.shippingAmount) }}</strong></div>
            <div v-if="order.discountAmount">
              <span>{{ order.couponName || '优惠抵扣' }}</span>
              <strong>−{{ formatCurrency(order.discountAmount) }}</strong>
            </div>
            <div class="odetail__total">
              <span>订单总额</span>
              <PriceText :value="order.payableAmount" size="md" />
            </div>
          </div>
        </section>
        <router-link class="button-secondary" :to="'/support/order/' + order.id">联系商家 · 订单售后</router-link>
        <button v-if="cancellable" type="button" class="button-secondary"
          :disabled="saving" @click="confirmOpen = true">{{ saving ? '取消中…' : '取消订单' }}</button>
        <button type="button" class="button-primary" @click="router.replace('/orders')">查看全部订单</button>
      </div>
      <ConfirmDialog v-if="confirmOpen && receiving" open title="包裹已收到？"
        desc="请先核对商品数量和状态。确认收货后订单将完成。" confirm-label="确认收货"
        @confirm="submitAction" @cancel="confirmOpen = false" />
      <ConfirmDialog v-else-if="confirmOpen" open danger title="确定取消这笔订单？"
        :desc="order.couponId ? '取消后无法恢复，已使用的优惠券不会退回。' : '取消后无法恢复，需要重新下单。'"
        confirm-label="取消订单" @confirm="submitAction" @cancel="confirmOpen = false" />
    </template>

    <EmptyState
      v-else
      icon="order"
      title="订单暂时找不到了"
      :description="error || '可能已经被取消，先回订单列表看看。'"
      :action-label="error ? '重新加载' : '返回订单页'"
      @action="error ? loadOrder() : router.push('/orders')"
    />
  </div>
</template>

<style scoped>
.restock { min-height: 36px; display: inline-flex; gap: 5px; align-items: center; font-size: 13px; font-weight: 620; color: var(--color-primary); }
.odetail__refresh { min-height: 40px; padding: 0 14px; border: 1px solid #ffffff66; color: white; border-radius: 24px; }
.dispatch__tracking { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.dispatch__tracking strong { font-family: var(--font-mono); overflow-wrap: anywhere; user-select: all; }
.dispatch__tracking button { flex: none; background: var(--color-primary-tint); color: var(--color-primary-deep); padding: 10px 12px; border-radius: 22px; font-size: var(--text-sm); }
.dispatch__steps { display: flex; padding: 0; margin: 10px 0; list-style: none; }
.dispatch__steps li { position: relative; flex: 1; display: grid; gap: 5px; text-align: center; align-content: start; font-size: 14px; color: var(--color-primary-deep); }
.dispatch__steps li::before { content: ''; margin: 0 auto 5px; z-index: 1; width: 10px; height: 10px; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 4px var(--color-primary-tint); }
.dispatch__steps li + li::after { content: ''; position: absolute; right: 50%; top: 4px; width: 100%; border-top: 2px solid currentColor; }
.dispatch__steps .waiting { color: var(--color-text-mute); }
.dispatch__steps .waiting::after { border-top-style: dashed; }
.dispatch__steps time { font-size: 11px; color: var(--color-text-soft); font-variant-numeric: tabular-nums; }
.odetail {
  padding-top: var(--space-2);
  padding-bottom: var(--space-6);
}

.odetail__stack {
  display: grid;
  gap: var(--space-3);
}

.odetail__status {
  display: grid;
  gap: 4px;
  padding: var(--space-5);
  border-radius: var(--radius-xl);
  background: linear-gradient(150deg, #2E4A38, var(--color-primary-deep));
  color: var(--color-text-invert);
  box-shadow: var(--shadow-brand);
}

.odetail__status-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.odetail__status-label {
  font-size: var(--text-2xl);
  font-weight: var(--weight-semibold);
}

.odetail__status-meta {
  color: rgba(247, 244, 236, 0.9);
  font-size: var(--text-xs);
}

.odetail__status-no {
  color: rgba(247, 244, 236, 0.86);
  font-size: var(--text-2xs);
  font-family: var(--font-mono);
}

.odetail__card {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-5);
  border-radius: var(--radius-lg);
}

.odetail__card-title {
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
}

.odetail__address {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  color: var(--color-text-soft);
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
}

.odetail__address :deep(.icon-svg) {
  flex-shrink: 0;
  transform: translateY(2px);
  color: var(--color-primary);
}

.odetail__remark {
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.odetail__item {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr) auto;
  gap: var(--space-3);
  align-items: center;
}

.odetail__item img {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-sm);
  object-fit: cover;
  background: var(--color-surface-warm);
}

.odetail__item-info {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.odetail__item-info strong {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.odetail__item-info p {
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.odetail__amounts {
  display: grid;
  gap: var(--space-3);
}

.odetail__amounts > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.odetail__amounts span {
  color: var(--color-text-soft);
  font-size: var(--text-sm);
}

.odetail__amounts strong {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.odetail__total {
  padding-top: var(--space-3);
  border-top: 1px dashed var(--color-divider);
}

.odetail__total span {
  color: var(--color-text);
  font-weight: var(--weight-semibold);
}
</style>
