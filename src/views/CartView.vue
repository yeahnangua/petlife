<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import IconSvg from '@/components/IconSvg.vue'
import PriceText from '@/components/PriceText.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import Stepper from '@/components/Stepper.vue'
import CartEstimate from '@/components/CartEstimate.vue'
import { useCartStore } from '@/stores/cart'
import CartChoice from '@/components/CartChoice.vue'

const router = useRouter()
const cartStore = useCartStore()

onMounted(() => {
  cartStore.fetchCart()
})

const validItems = computed(() => cartStore.items.filter((item) => item.valid))
const invalidItems = computed(() => cartStore.invalidItems)

const stockAlerts = computed(() => {
  const totals = new Map()
  for (const item of cartStore.selectedItems) {
    const row = totals.get(item.product.id) || { ...item.product, quantity: 0 }
    row.quantity += item.quantity
    totals.set(row.id, row)
  }
  return [...totals.values()].filter(item => item.stock != null && item.quantity > item.stock)
})
const removeTarget = ref(null)
const choiceTarget = ref(null)
const allValidSelected = computed(() => validItems.value.length > 0 && validItems.value.every(item => item.selected))
const confirmClear = ref(false)
const pending = computed(() => cartStore.loading || cartStore.submitting)
function clearInvalid() {
  confirmClear.value = false
  changeCart(() => cartStore.clearInvalidItems())
}

async function changeCart(action) {
  if (cartStore.submitting) return
  try {
    await action()
  } catch {
    // The store exposes the error next to the affected list.
  }
}

function removeProduct() {
  const id = removeTarget.value.id
  removeTarget.value = null
  changeCart(() => cartStore.removeItem(id))
}

function setQuantity(item, value) {
  const delta = value - item.quantity
  if (delta !== 0) {
    changeCart(() => cartStore.updateQuantity(item.id, delta))
  }
}
</script>

<template>
  <div class="cart page-staged page-pad">
    <header class="cart__head refill-entry">
      <h2 class="cart__title font-display">全部商品<span v-if="cartStore.items.length">（{{ cartStore.items.length }}）</span></h2>
      <RouterLink class="refill-link" to="/replenishment">常购清单 <span aria-hidden="true">→</span></RouterLink>
    </header>

    <div v-if="cartStore.loading && !cartStore.hydrated" class="cart__stack">
      <SkeletonBlock variant="card" />
      <SkeletonBlock variant="card" />
    </div>

    <EmptyState
      v-else-if="cartStore.error && !cartStore.items.length"
      title="购物车加载失败"
      :description="cartStore.error"
      action-label="重试"
      @action="cartStore.fetchCart()"
    />

    <div v-else-if="cartStore.items.length" class="cart__body" :class="{ split: validItems.length }">
      <div class="cart__products">
        <p v-if="cartStore.error" role="alert">{{ cartStore.error }}
          <button type="button" @click="cartStore.fetchCart()">刷新购物车</button>
        </p>
        <p v-for="item in stockAlerts" :key="item.id" role="alert" class="cart__alert">
          {{ item.title }}各规格共选 {{ item.quantity }} 件，库存仅 {{ item.stock }} 件，请减少数量或取消勾选。
        </p>
        <div v-if="validItems.length" class="cart__bulk">
          <button type="button" :disabled="pending" @click="changeCart(() => cartStore.selectAll(!allValidSelected))">
            <span class="cart__check" :class="{ 'cart__check--on': allValidSelected }" aria-hidden="true">
              <IconSvg v-if="allValidSelected" name="check" :size="12" :stroke="3" />
            </span>
            {{ allValidSelected ? '取消全选' : '全选可购买商品' }}
          </button>
          <span aria-live="polite">已选 {{ cartStore.selectedItems.length }} / {{ validItems.length }} 项</span>
        </div>
        <section v-if="validItems.length" class="cart__stack" :inert="pending" :aria-busy="pending">
          <article v-for="item in validItems" :key="item.id" class="cart__item surface-card" :class="{ chosen: item.selected }">
            <button
              type="button"
              class="cart__check"
              :class="{ 'cart__check--on': item.selected }"
              :aria-label="(item.selected ? '取消选择' : '选择商品') + item.product.title + ' ' + item.specLabel"
              :aria-pressed="item.selected"
              @click="changeCart(() => cartStore.toggleSelection(item.id))"
            >
              <IconSvg v-if="item.selected" name="check" :size="12" :stroke="3" />
            </button>
            <img class="cart__thumb" :src="item.product.cover" :alt="item.product.title" loading="lazy" />
            <div class="cart__info">
              <div class="cart__line">
                <router-link class="cart__name" :to="'/product/' + item.product.id">{{ item.product.title }}</router-link>
                <button type="button" class="cart__remove" :aria-label="'移除' + item.product.title" @click="removeTarget = item">
                  <IconSvg name="trash" :size="17" />
                </button>
              </div>
              <button v-if="item.canChangeSpec" type="button" class="cart__spec cart__spec--edit"
                @click="choiceTarget = item">{{ item.specLabel }} · 更改规格</button>
              <p v-else class="cart__spec">{{ item.specLabel }}</p>
              <div class="cart__row">
                <PriceText :value="item.product.memberPrice ?? item.product.price" :original="item.product.price" size="md" />
                <Stepper
                  :model-value="item.quantity" :max="item.product.stock ?? 99"
                  @update:model-value="(value) => setQuantity(item, value)"
                />
              </div>
            </div>
          </article>
        </section>

        <section v-if="invalidItems.length" class="cart__invalid" :inert="pending">
          <div class="cart__invalid-head">
            <h2 class="cart__invalid-title">失效商品</h2>
            <button type="button" class="cart__clear" @click="confirmClear = true">
              <IconSvg name="trash" :size="13" :stroke="2" />
              清空
            </button>
          </div>
          <article v-for="item in invalidItems" :key="item.id" class="cart__item cart__item--invalid surface-card">
            <span class="cart__invalid-flag">失效</span>
            <img class="cart__thumb" :src="item.product.cover" :alt="item.product.title" loading="lazy" />
            <div class="cart__info">
              <div class="cart__line">
                <router-link class="cart__name" :to="'/product/' + item.product.id">{{ item.product.title }}</router-link>
                <button type="button" class="cart__remove" :aria-label="'移除' + item.product.title" @click="removeTarget = item">
                  <IconSvg name="trash" :size="17" />
                </button>
              </div>
              <button v-if="item.canChangeSpec" type="button" class="cart__spec cart__spec--edit"
                @click="choiceTarget = item">{{ item.specLabel }} · 重新选择规格</button>
              <p v-else class="cart__spec cart__spec--reason">{{ item.invalidReason }}</p>
              <RouterLink v-if="item.invalidReason === '商品已售罄'" class="cart__watch"
                :to="'/product/' + item.product.id">查看到货提醒 <IconSvg name="arrow-right" :size="13" /></RouterLink>
            </div>
          </article>
        </section>
      </div>
      <CartEstimate v-if="validItems.length"
        :disabled="pending || !!cartStore.error || !cartStore.selectedItems.length || !!stockAlerts.length" />
      <CartChoice v-if="choiceTarget" :item="choiceTarget" @close="choiceTarget = null" />
      <ConfirmDialog v-if="removeTarget" open danger title="移出购物车？"
        :desc="removeTarget.product.title + ' · ' + removeTarget.specLabel"
        confirm-label="确认移除" @confirm="removeProduct" @cancel="removeTarget = null" />
      <ConfirmDialog v-if="confirmClear" open danger title="清空失效商品？"
        :desc="'将移除 ' + invalidItems.length + ' 项失效商品，包含可重新选择规格的商品。'"
        confirm-label="确认清空" @confirm="clearInvalid" @cancel="confirmClear = false" />
    </div>

    <EmptyState
      v-else
      icon="cart"
      title="购物车还是空的"
      description="先去看看今天的主粮、零食和护理好物。"
      action-label="去逛商品"
      @action="router.push('/products')"
    />
  </div>
</template>

<style scoped>
.cart__alert { background: var(--color-warning-soft); color: var(--color-warning); padding: 12px; font-size: 14px; border-radius: 14px; }
.cart__line { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.cart__remove { display: grid; place-items: center; width: 36px; height: 36px; flex-shrink: 0; color: var(--color-text-soft); }
.cart__remove:hover, [role=alert] { color: var(--color-danger); }
.cart__stack[aria-busy=true] { opacity: .7; }
@media (max-width: 390px) {
  .cart .cart__item { grid-template-columns: 22px 62px minmax(0, 1fr); gap: 8px; }
  .cart .cart__thumb { width: 62px; height: 62px; }
  .cart .cart__row { flex-wrap: wrap; gap: 5px; }
}
.cart {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
  padding-bottom: var(--space-6);
  align-content: start;
}

.cart__title {
  font-size: clamp(20px, 2vw, 26px);
  font-weight: var(--weight-semibold);
}
.cart__title span { color: var(--color-text-soft); font-size: var(--text-lg); font-variant-numeric: tabular-nums; }
@media (prefers-reduced-motion: no-preference) {
  .cart__head { animation: fade-up var(--dur-base) var(--ease-out); }
  .cart__products, .cart > .empty-state { animation: fade-up var(--dur-base) var(--ease-out) 55ms backwards; }
}

.cart__stack {
  display: grid;
  gap: var(--space-3);
}

.cart__item {
  display: grid;
  grid-template-columns: 22px 84px minmax(0, 1fr);
  gap: var(--space-3);
  align-items: center;
  padding: var(--space-3);
  border-radius: var(--radius-lg);
}

.cart__item--invalid {
  grid-template-columns: auto 84px minmax(0, 1fr);
  background: var(--color-surface-soft);
}

.cart__check {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 1.5px solid var(--color-border);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-text-invert);
  transition: all var(--dur-base) var(--ease-out);
}

.cart__bulk { display: flex; align-items: center; justify-content: space-between; gap: 10px; color: var(--color-text-mute); font-size: var(--text-sm); }
.cart__bulk button { display: inline-flex; align-items: center; gap: 8px; min-height: 42px; padding: 0 var(--space-3); color: var(--color-text); font-weight: var(--weight-semibold); }
.cart__bulk button:disabled { opacity: .6; }
.cart__item .cart__check { position: relative; }
.cart__item .cart__check::after { content: ''; position: absolute; inset: -10px; }
.cart__spec.cart__spec--edit { min-height: 34px; text-align: left; color: var(--color-primary-deep); background: var(--color-primary-tint); font-weight: 600; overflow-wrap: anywhere; }
.cart__spec.cart__spec--edit:hover { text-decoration: underline; }
.cart__row { flex-wrap: wrap; }
.cart__clear { min-height: 40px; }
.cart__check--on {
  border-color: var(--color-primary-deep);
  background: var(--color-primary-deep);
}

.cart__thumb {
  width: 84px;
  height: 84px;
  border-radius: var(--radius-md);
  object-fit: cover;
  background: var(--color-surface-warm);
}

.cart__item--invalid .cart__thumb {
  filter: grayscale(0.8);
}

.cart__info {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.cart__name {
  font-size: 16px;
  font-weight: var(--weight-semibold);
  overflow-wrap: anywhere;
}

.cart__spec {
  justify-self: start;
  padding: 2px 8px;
  border-radius: var(--radius-xs);
  background: var(--color-surface-warm);
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.cart__spec--reason {
  background: var(--color-danger-soft);
  color: var(--color-danger);
}

.cart__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-top: 2px;
}

.cart__invalid {
  display: grid;
  gap: var(--space-3);
}

.cart__invalid-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.cart__invalid-title {
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
}

.cart__clear {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--color-text-mute);
  font-size: var(--text-sm);
}

.cart__invalid-flag {
  text-align: center;
  padding: 2px 4px;
  border-radius: var(--radius-xs);
  background: var(--color-bg-deep);
  color: var(--color-text-tint);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
}

.cart__body, .cart__products { display: grid; grid-template-columns: minmax(0,1fr); gap: 16px; align-content: start; }
.cart { max-width: 1160px; margin-inline: auto; grid-template-columns: minmax(0,1fr); }
.cart__item.chosen { border-color: #efc6ae; }
.cart__item.chosen .cart__check { background: var(--color-primary); border-color: var(--color-primary); }
.cart__check--on { color: white; }
.cart__watch { display: flex; width: fit-content; gap: 3px; align-items: center; color: var(--color-primary); font-size: 13px; font-weight: 650; min-height: 34px; }
.cart__item :deep(.stepper__btn) { width: 32px; height: 32px; }
.cart__spec { overflow-wrap: anywhere; }
.cart__products :is(button, a) { scroll-margin-block: 120px; }
@media(min-width: 960px) {
  .cart__body.split { grid-template-columns: minmax(0, 1fr) minmax(330px, 32%); gap: 24px; align-items: start; }
  .cart__item { grid-template-columns: 28px 110px minmax(0,1fr); padding: 19px; gap: 16px; }
  .cart__thumb { width: 110px; height: 110px; }
  .cart__spec { font-size: 14px; }
  .cart__bulk { font-size: 14px; }
  .cart__name { font-size: 18px; }
  .cart__head { padding-top: 0; }
}
</style>
