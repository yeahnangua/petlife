<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getStores } from '@/api/public'
import { useAuthStore } from '@/stores/auth'
import PickupChoice from '@/components/PickupChoice.vue'
import AddressEditor from '@/components/AddressEditor.vue'
import BottomSheet from '@/components/BottomSheet.vue'
import EmptyState from '@/components/EmptyState.vue'
import IconSvg from '@/components/IconSvg.vue'
import PriceText from '@/components/PriceText.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import StickyActionBar from '@/components/StickyActionBar.vue'
import { getAddresses, createOrder } from '@/api/user'
import { adaptAddress } from '@/adapters/profile'
import { formatCurrency, getOrderPriceBreakdown } from '@/lib/pricing'
import { checkoutError, checkoutPayload, loadDirectItem, newCheckoutId } from '@/lib/checkout'
import { useCartStore } from '@/stores/cart'
import { useCouponStore } from '@/stores/coupons'

const router = useRouter()
const { query } = useRoute()
const direct = ['buy', 'option', 'quantity', 'checkout'].some((key) => key in query)
const requestId = typeof query.checkout === 'string' && /^[a-f0-9]{32}$/.test(query.checkout)
  ? query.checkout : newCheckoutId()
const loadError = ref('')
const selectedItems = ref([])
const cartStore = useCartStore()
const couponStore = useCouponStore()

const loading = ref(false)
const note = ref('')
const addresses = ref([])
const addressError = ref('')
const selectedAddressId = ref('')
const editing = ref(null)
const savingAddress = ref(false)
const selectedCouponId = ref('')
const auth = useAuthStore()
const pickup = ref(false)
const pickupForm = ref(null)
const stores = ref([])
const storeError = ref(false)
const storeLoading = ref(false)
const storeId = ref('')
const branch = computed(() => stores.value.find(row => row.id === storeId.value))
const receiver = ref('')
const phone = ref('')
const phoneError = ref('')
const destinationLabel = computed(() => {
  if (pickup.value) return branch.value?.name.replace(/^PetLife.*?·\s*/, '') || '请选择自提门店'
  if (addressError.value) return '收货地址未加载'
  const address = selectedAddress.value
  return address ? (address.tag || '寄送') + ' · ' + address.phone : '请先选择地址'
})
let storeRequest = 0

async function loadStores() {
  const ticket = ++storeRequest
  storeError.value = false
  storeLoading.value = true
  stores.value = []
  try {
    const data = await getStores()
    if (ticket !== storeRequest) return
    stores.value = data.list.filter(item => item.pickup_enabled)
    if (!storeId.value && stores.value.length === 1) storeId.value = stores.value[0].id
  } catch {
    if (ticket === storeRequest) storeError.value = true
  } finally {
    if (ticket === storeRequest) storeLoading.value = false
  }
}

function chooseMethod(collect) {
  pickup.value = collect
  phoneError.value = ''
  if (!stale.value) submitError.value = ''
  if (collect && !receiver.value && !phone.value) {
    receiver.value = selectedAddress.value?.name || auth.user?.nickname || ''
    phone.value = selectedAddress.value?.phone || auth.user?.phone || ''
  }
}

function chooseAddress(saved, latest) {
  addresses.value = latest ?? [saved, ...addresses.value.filter(item => item.id !== saved.id)]
  selectedAddressId.value = saved.id
  editing.value = null
  if (!stale.value) submitError.value = ''
}

async function reloadAddresses() {
  savingAddress.value = true
  try {
    const data = await getAddresses()
    addresses.value = data.list.map(adaptAddress)
    addressError.value = ''
    editing.value = null
  } catch (error) {
    addressError.value = error.message || '地址加载失败'
    editing.value = null
  } finally {
    savingAddress.value = false
  }
}
const submitError = ref('')
const submitting = ref(false)
const stale = ref(false)
const refreshButton = ref(null)

const selectedAddress = computed(
  () => addresses.value.find((item) => item.id === selectedAddressId.value) ?? null
)
const selectedCoupon = computed(
  () => couponStore.items.find((item) => item.id === selectedCouponId.value && item.available) ?? null
)
const priceBreakdown = computed(() => getOrderPriceBreakdown(selectedItems.value, selectedCoupon.value, pickup.value))

watch(
  addresses,
  (value) => {
    if (!value.length) {
      selectedAddressId.value = ''
      return
    }

    if (value.some((item) => item.id === selectedAddressId.value)) {
      return
    }

    selectedAddressId.value = value.find((item) => item.isDefault)?.id ?? value[0]?.id ?? ''
  },
  { immediate: true }
)

let loadedOnce = false
async function loadPage() {
  loading.value = true
  stale.value = false
  submitError.value = ''

  try {
    loadError.value = ''
    if (direct) {
      selectedItems.value = [await loadDirectItem(query)]
    } else {
      await cartStore.fetchCart()
      if (cartStore.error) throw new Error(cartStore.error)
      selectedItems.value = [...cartStore.selectedItems]
    }
    if (!selectedItems.value.length) return
    loadStores()
    addressError.value = ''
    const subtotal = getOrderPriceBreakdown(selectedItems.value).subtotal
    const [addressData] = await Promise.all([
      getAddresses().catch(error => {
        addressError.value = error.message || '地址加载失败'
        return { list: [] }
      }),
      couponStore.fetchCoupons({ subtotal, target: 'product' })
    ])

    addresses.value = (addressData.list || []).map(adaptAddress)
    if (!loadedOnce || (selectedCouponId.value && !selectedCoupon.value)) {
      selectedCouponId.value = couponStore.bestCoupon?.id ?? ''
    }
    loadedOnce = true
  } catch (requestError) {
    loadError.value = checkoutError(requestError)
  } finally {
    loading.value = false
  }
}

async function submitOrder() {
  if (stale.value || submitting.value || !selectedItems.value.length || loadError.value) return
  const address = selectedAddress.value
  const store = branch.value
  const number = phone.value.replace(/[ ()-]/g, '')
  if (pickup.value) {
    if (!pickupForm.value?.validate() || !store) return
    if (!/^\+?\d{7,15}$/.test(number)) {
      phoneError.value = '请填写可联系的手机号或座机号'
      return
    }
  } else if (addressError.value) {
    return
  } else if (!address) {
    submitError.value = '下单前需要先添加收货地址'
    editing.value = {}
    return
  }

  submitting.value = true
  submitError.value = ''

  try {
    const data = await createOrder({
      request_id: requestId,
      ...checkoutPayload(selectedItems.value, direct),
      ...(pickup.value
        ? { pickup: { store_id: store.id, name: receiver.value, phone: number } }
        : { address_id: address.id }),
      confirmation: {
        ...(pickup.value ? {
          store_id: store.id, store_name: store.name, address: store.address,
          phone: store.phone, business_hours: store.business_hours
        } : {
          receiver_name: address.name, receiver_phone: address.phone, region: address.region,
          detail_address: address.detail
        }),
        shipping: priceBreakdown.value.shipping,
        discount: priceBreakdown.value.discount, payable: priceBreakdown.value.payable
      },
      ...(selectedCoupon.value ? { coupon_id: selectedCoupon.value.id } : {}),
      remark: note.value.trim()
    })
    if (!direct) await cartStore.fetchCart()
    await router.replace({
      path: `/orders/${data.order.id}`,
      query: { backTo: '/' }
    })
  } catch (requestError) {
    stale.value = [404, 409].includes(requestError.status)
    submitError.value = checkoutError(requestError)
    await nextTick()
    refreshButton.value?.focus()
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  loadPage()
})
</script>

<template>
  <div class="oconfirm page-pad page-with-submit-bar">
    <div v-if="loading" class="oconfirm__stack">
      <SkeletonBlock variant="card" />
      <SkeletonBlock variant="text" :lines="3" />
    </div>

    <EmptyState v-else-if="loadError" title="暂时无法确认订单" :description="loadError"
      action-label="重新加载" @action="loadPage" />
    <div v-else-if="selectedItems.length" class="checkout">
      <div class="oconfirm__stack">
        <div v-if="stores.length || pickup || storeError" class="fulfillment" role="group" aria-label="收货方式">
          <button type="button" :aria-pressed="!pickup" :disabled="submitting" @click="chooseMethod(false)">
            <IconSvg name="truck" :size="19" />快递配送
          </button>
          <button type="button" :aria-pressed="pickup" :disabled="submitting" @click="chooseMethod(true)">
            <IconSvg name="location" :size="19" />到店自提 <small v-if="stores.length">免运费</small>
          </button>
        </div>
        <section v-if="pickup" class="oconfirm__card surface-card">
          <p v-if="storeLoading" role="status">正在查询可自提门店…</p>
          <div v-else-if="!stores.length" class="no-stores" role="status">
            {{ storeError ? '未能查询自提门店' : '暂无门店接受自提，可改用快递配送' }}
            <button type="button" class="button-secondary" @click="loadStores">重新查询门店</button>
          </div>
          <PickupChoice v-else ref="pickupForm" v-model:store-id="storeId" v-model:name="receiver" v-model:phone="phone"
            :disabled="submitting" :stores="stores" @update:phone="phoneError = ''" />
          <p v-if="phoneError" class="oconfirm__error" role="alert">{{ phoneError }}</p>
        </section>
        <section v-else-if="addressError" class="oconfirm__card surface-card">
          <p role="alert">{{ addressError }}</p>
          <button type="button" :disabled="savingAddress" class="button-secondary" @click="reloadAddresses">重新加载收货地址</button>
        </section>
        <section v-else class="oconfirm__card surface-card">
          <header class="oconfirm__card-head">
            <h2 class="oconfirm__card-title">收货地址</h2>
            <button v-if="addresses.length" type="button" class="oconfirm__manage" :disabled="submitting" @click="editing = {}">
              <IconSvg name="plus" :size="15" />
              新增地址
            </button>
          </header>

          <div v-if="addresses.length" class="oconfirm__addresses">
            <label
              v-for="address in addresses"
              :key="address.id"
              class="oconfirm__address"
              :class="{ 'oconfirm__address--active': selectedAddressId === address.id }"
            >
              <input v-model="selectedAddressId" name="destination" :disabled="submitting" type="radio" :value="address.id" class="sr-only" />
              <span class="oconfirm__address-radio" />
              <span class="oconfirm__address-body">
                <strong>
                  {{ address.name }}
                  <i v-if="address.tag" class="oconfirm__address-tag">{{ address.tag }}</i>
                  <i v-if="address.isDefault" class="oconfirm__address-tag oconfirm__address-tag--default">默认</i>
                </strong>
                <small>{{ address.phone }}</small>
                <p>{{ address.displayAddress }}</p>
              </span>
            </label>
          </div>
          <button v-else type="button" class="oconfirm__no-address" @click="editing = {}">
            <IconSvg name="plus" :size="16" :stroke="2.2" />
            还没有收货地址，点击新增
          </button>
          <button v-if="selectedAddress" class="oconfirm__manage" type="button" :disabled="submitting"
            @click="editing = selectedAddress">
            <IconSvg name="edit" :size="15" />编辑选中地址
          </button>
          <BottomSheet v-if="editing" open :title="editing.id ? '编辑收货地址' : '新增收货地址'"
            @close="!savingAddress && (editing = null)">
            <AddressEditor :address="editing" :first="!addresses.length" confirm-label="保存并使用"
              @busy="savingAddress = $event" @cancel="editing = null" @saved="chooseAddress" @reload="reloadAddresses" />
          </BottomSheet>
        </section>

        <!-- 商品清单 -->
        <section class="oconfirm__card surface-card">
          <header class="oconfirm__card-head">
            <h2 class="oconfirm__card-title">商品清单</h2>
            <span v-if="direct" class="oconfirm__direct">单独购买 · 不影响购物车</span>
          </header>
          <article v-for="item in selectedItems" :key="item.id" class="oconfirm__item">
            <img :src="item.product.cover" :alt="item.product.title" loading="lazy" />
            <div class="oconfirm__item-info">
              <strong>{{ item.product.title }}</strong>
              <p>{{ item.specLabel }} · x{{ item.quantity }}</p>
            </div>
            <PriceText
              :value="(item.product.memberPrice ?? item.product.price) * item.quantity"
              size="sm"
            />
          </article>
        </section>

        <!-- 配送与备注 -->
        <section class="oconfirm__card surface-card">
          <h2 class="oconfirm__card-title">配送与备注</h2>
          <div class="oconfirm__row">
            <span class="oconfirm__row-label">
              <IconSvg :name="pickup ? 'location' : 'truck'" :size="15" :stroke="1.8" />
              配送方式
            </span>
            <strong class="oconfirm__row-value">{{ pickup ? '门店自提 · 免运费' : '标准配送' }}</strong>
          </div>
          <label class="oconfirm__note">
            <span>订单备注</span>
            <textarea v-model="note" :disabled="submitting" rows="3" placeholder="告诉门店你的额外需求" />
          </label>
        </section>

      </div>
      <div class="checkout__summary">
        <!-- 优惠券 -->
        <section class="oconfirm__card surface-card">
          <header class="oconfirm__card-head">
            <h2 class="oconfirm__card-title">优惠券</h2>
            <span class="oconfirm__coupon-count">{{ couponStore.availableCoupons.length }} 张可用</span>
          </header>

          <p v-if="couponStore.error" class="oconfirm__coupon-empty">
            优惠券加载失败，当前按原价结算。
            <button type="button" @click="loadPage">重新加载</button>
          </p>
          <div v-if="couponStore.availableCoupons.length" class="oconfirm__coupons">
            <label class="oconfirm__coupon" :class="{ 'oconfirm__coupon--active': !selectedCouponId }">
              <input v-model="selectedCouponId" name="coupon" :disabled="submitting" type="radio" value="" class="sr-only" />
              <span class="oconfirm__coupon-main"><strong>本次不使用优惠券</strong></span>
            </label>
            <label
              v-for="coupon in couponStore.availableCoupons"
              :key="coupon.id"
              class="oconfirm__coupon"
              :class="{ 'oconfirm__coupon--active': selectedCouponId === coupon.id }"
            >
              <input v-model="selectedCouponId" name="coupon" :disabled="submitting" type="radio" :value="coupon.id" class="sr-only" />
              <span class="oconfirm__coupon-main">
                <strong>{{ coupon.name }}</strong>
                <small>{{ coupon.description || `满 ${coupon.minOrderAmount} 减 ${coupon.amount}` }}</small>
              </span>
              <span class="oconfirm__coupon-amount">-{{ formatCurrency(coupon.amount) }}</span>
            </label>
          </div>
          <div v-if="couponStore.checkoutUnavailableCoupons.length" class="oconfirm__coupons oconfirm__coupons--muted">
            <article
              v-for="coupon in couponStore.checkoutUnavailableCoupons"
              :key="coupon.id"
              class="oconfirm__coupon oconfirm__coupon--disabled"
            >
              <span class="oconfirm__coupon-main">
                <strong>{{ coupon.name }}</strong>
                <small>{{ coupon.unavailableReason || `满 ${coupon.minOrderAmount} 可用` }}</small>
              </span>
              <span class="oconfirm__coupon-amount">-{{ formatCurrency(coupon.amount) }}</span>
            </article>
          </div>
          <p
            v-if="!couponStore.error && !couponStore.availableCoupons.length && !couponStore.checkoutUnavailableCoupons.length"
            class="oconfirm__coupon-empty"
          >
            暂无可用优惠券
          </p>
        </section>

        <!-- 金额明细 -->
        <section class="oconfirm__card surface-card">
          <h2 class="oconfirm__card-title">金额明细</h2>
          <div class="oconfirm__breakdown">
            <div><span>商品小计</span><strong>{{ formatCurrency(priceBreakdown.subtotal) }}</strong></div>
            <div><span>{{ pickup ? '自提免运费' : '配送费' }}</span><strong>{{ formatCurrency(priceBreakdown.shipping) }}</strong></div>
            <div v-if="priceBreakdown.discount > 0">
              <span>优惠抵扣</span><strong>-{{ formatCurrency(priceBreakdown.discount) }}</strong>
            </div>
            <div class="oconfirm__total">
              <span>应付金额</span>
              <PriceText :value="priceBreakdown.payable" size="md" />
            </div>
          </div>
        </section>

        <p v-if="submitError" class="oconfirm__error" role="alert">
          {{ submitError }}
          <button ref="refreshButton" type="button" @click="loadPage">刷新订单信息</button>
        </p>
        <StickyActionBar>
          <div class="oconfirm__bar-info">
            <span class="oconfirm__bar-meta" aria-live="polite">
              {{ destinationLabel }}
            </span>
            <PriceText :value="priceBreakdown.payable" size="lg" />
          </div>
          <button
            type="button"
            class="button-primary oconfirm__submit"
            :disabled="submitting || stale || (pickup ? !stores.length : !!addressError)"
            @click="submitOrder"
          >
            {{ submitting ? '提交中…' : pickup ? '提交自提订单' : addressError ? '请重试地址' : selectedAddress ? '提交订单' : '新增收货地址' }}
          </button>
        </StickyActionBar>
      </div>
    </div>

    <EmptyState
      v-else
      icon="cart"
      title="没有可提交的商品"
      description="先从购物车里勾选商品，再来确认订单。"
      action-label="返回购物车"
      @action="router.push('/cart')"
    />
  </div>
</template>

<style scoped>
.fulfillment { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); grid-column: 1/-1; border-radius: 20px; padding: 5px; background: var(--color-surface-warm); gap: 4px; }
.fulfillment button { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 48px; color: var(--color-text-soft); border-radius: 16px; font-weight: 650; font-size: 15px; }
.fulfillment button[aria-pressed=true] { color: var(--color-text); box-shadow: var(--shadow-sm); background: white; }
.fulfillment [aria-pressed=true] svg { color: var(--color-primary); }
.fulfillment small { border-radius: 8px; padding: 2px 5px; background: var(--color-success-soft); color: var(--color-success); font-size: 11px; }
.no-stores { display: grid; gap: 14px; }
@media (max-width: 380px) { .fulfillment button { font-size: 13px; gap: 3px; } }
.oconfirm .oconfirm__bar-meta { font-size: 12px; }
.oconfirm__direct { font-size: var(--text-xs); color: var(--color-primary); }
.oconfirm__error button, .oconfirm__coupon-empty button { color: var(--color-primary-deep); text-decoration: underline; }
.oconfirm__coupon:focus-within, .oconfirm__address:focus-within { outline: 2px solid var(--color-primary); }
.checkout, .checkout__summary { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
.checkout__summary { display: contents; }
.checkout :deep(.sticky-bar) { margin: 0; }
.oconfirm { max-width: 1160px; margin: 0 auto; }
@media (min-width: 880px) {
  .checkout { grid-template-columns: minmax(0, 1.35fr) minmax(340px, 1fr); align-items: start; gap: 24px; }
  .checkout .oconfirm__stack { gap: 16px; }
  .checkout__summary { display: grid; position: sticky; top: 72px; }
  .checkout__summary :deep(.page-submit-bar) { position: static; }
  .checkout__summary :deep(.sticky-bar) { background: var(--color-primary-deep); color: white; box-shadow: none; border: 0; }
  .checkout__summary .oconfirm__bar-meta, .checkout__summary .oconfirm__bar-info :deep(.price) { color: white; }
  .checkout__summary .oconfirm__submit { background: #ffdb92; color: var(--color-primary-deep); box-shadow: none; }
  .checkout .oconfirm__card { padding: 24px; gap: 18px; }
  .checkout .oconfirm__card-title { font-size: 19px; }
  .checkout .oconfirm__item-info strong, .checkout .oconfirm__breakdown :is(span, strong) { font-size: 15px; }
}
@media (max-width: 360px) {
  .checkout :deep(.sticky-bar) { padding: 8px 10px; }
  .checkout .oconfirm__submit { min-width: 0; padding-inline: 16px; }
}
.oconfirm {
  padding-top: var(--space-2);
  padding-bottom: var(--space-6);
}

.oconfirm__stack {
  display: grid;
  gap: var(--space-3);
}

.oconfirm__card {
  display: grid;
  gap: var(--space-4);
  padding: var(--space-5);
  border-radius: var(--radius-lg);
}

.oconfirm__card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.oconfirm__card-title {
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
}

:is(.oconfirm__address, .oconfirm__coupon):focus-within {
  outline: 2px solid var(--color-primary-deep);
  outline-offset: 2px;
}

.oconfirm__manage {
  min-height: 42px;
  width: fit-content;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: var(--color-text-mute);
  font-size: var(--text-sm);
}

.oconfirm__addresses {
  display: grid;
  gap: var(--space-2);
}

.oconfirm__address {
  display: flex;
  gap: var(--space-3);
  padding: var(--space-4);
  border: 1.5px solid var(--color-border-soft);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  cursor: pointer;
  transition: all var(--dur-base) var(--ease-out);
}

.oconfirm__address--active {
  border-color: var(--color-primary);
  background: var(--color-primary-tint);
}

.oconfirm__address-radio {
  width: 16px;
  height: 16px;
  margin-top: 3px;
  flex-shrink: 0;
  border: 1.5px solid var(--color-border);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  transition: all var(--dur-base) var(--ease-out);
}

.oconfirm__address--active .oconfirm__address-radio {
  border-width: 5px;
  border-color: var(--color-primary-deep);
}

.oconfirm__address-body {
  overflow-wrap: anywhere;
  display: grid;
  gap: 2px;
  min-width: 0;
}

.oconfirm__address-body strong {
  flex-wrap: wrap;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
}

.oconfirm__address-tag {
  padding: 1px 7px;
  border-radius: var(--radius-full);
  background: var(--color-surface-warm);
  color: var(--color-text-mute);
  font-size: var(--text-2xs);
  font-style: normal;
  font-weight: var(--weight-medium);
}

.oconfirm__address-tag--default {
  background: var(--color-primary-soft);
  color: var(--color-primary-deep);
}

.oconfirm__address-body small {
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.oconfirm__address-body p {
  color: var(--color-text-soft);
  font-size: var(--text-sm);
  line-height: var(--leading-snug);
}

.oconfirm__no-address {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: var(--space-5);
  border: 1.5px dashed var(--color-border);
  border-radius: var(--radius-md);
  color: var(--color-text-mute);
  font-size: var(--text-sm);
}

.oconfirm__error {
  color: var(--color-danger);
  font-size: var(--text-sm);
}

.oconfirm__item {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr) auto;
  gap: var(--space-3);
  align-items: center;
}

.oconfirm__item img {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-sm);
  object-fit: cover;
  background: var(--color-surface-warm);
}

.oconfirm__item-info {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.oconfirm__item-info strong {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oconfirm__item-info p {
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.oconfirm__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.oconfirm__row-label {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-soft);
  font-size: var(--text-sm);
}

.oconfirm__row-value {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.oconfirm__note {
  display: grid;
  gap: var(--space-2);
}

.oconfirm__note span {
  color: var(--color-text-soft);
  font-size: var(--text-sm);
}

.oconfirm__note textarea {
  width: 100%;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  font-size: var(--text-sm);
  resize: none;
  transition: border-color var(--dur-base) var(--ease-out), box-shadow var(--dur-base) var(--ease-out);
}

.oconfirm__note textarea:focus {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px var(--color-primary-tint);
}

.oconfirm__coupon-count,
.oconfirm__coupon-empty {
  color: var(--color-text-mute);
  font-size: var(--text-sm);
}

.oconfirm__coupons {
  display: grid;
  gap: var(--space-2);
}

.oconfirm__coupons--muted {
  margin-top: var(--space-2);
}

.oconfirm__coupon {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-sm);
  background: var(--color-surface-soft);
  cursor: pointer;
  transition: border-color var(--dur-base) var(--ease-out), background var(--dur-base) var(--ease-out);
}

.oconfirm__coupon--active {
  border-color: var(--color-coral);
  background: var(--color-coral-soft);
}

.oconfirm__coupon--disabled {
  cursor: default;
  opacity: 0.62;
}

.oconfirm__coupon-main {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.oconfirm__coupon-main strong {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.oconfirm__coupon-main small {
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.oconfirm__coupon-amount {
  color: var(--color-coral);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
}

.oconfirm__breakdown {
  display: grid;
  gap: var(--space-3);
}

.oconfirm__breakdown > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.oconfirm__breakdown span {
  color: var(--color-text-soft);
  font-size: var(--text-sm);
}

.oconfirm__breakdown strong {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.oconfirm__total {
  padding-top: var(--space-3);
  border-top: 1px dashed var(--color-divider);
}

.oconfirm__total span {
  font-weight: var(--weight-semibold);
  color: var(--color-text);
}

.oconfirm__bar-info {
  display: grid;
  gap: 1px;
  flex: 1;
  min-width: 0;
}

.oconfirm__bar-meta {
  color: var(--color-text-mute);
  font-size: var(--text-2xs);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oconfirm__submit {
  min-width: 132px;
}
</style>
