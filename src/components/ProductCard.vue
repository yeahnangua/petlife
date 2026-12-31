<script setup>
import { computed, defineAsyncComponent, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useCartStore } from '@/stores/cart'
import { useToast } from '@/composables/useToast'
import { checkoutError } from '@/lib/checkout'
import CompareToggle from './CompareToggle.vue'
import FavoriteButton from './FavoriteButton.vue'
import IconSvg from './IconSvg.vue'
import PriceText from './PriceText.vue'

const PurchaseSheet = defineAsyncComponent(() => import('./PurchaseSheet.vue'))
const props = defineProps({ comparable: Boolean, product: { type: Object, required: true } })
const router = useRouter()
const auth = useAuthStore()
const cart = useCartStore()
const { success, error } = useToast()
const destination = computed(() => '/product/' + encodeURIComponent(props.product.id))
const soldOut = computed(() => props.product.stockStatus === 'soldOut' || props.product.stock === 0)
const open = ref(false)
const quantity = ref(1)
const specs = ref({})
const options = computed(() => (props.product.specs || []).map(group => specs.value[group.group]))
const label = computed(() => options.value.length ? options.value.filter(Boolean).join(' · ') : '默认规格')
const complete = computed(() => options.value.every(Boolean))

function quickAdd() {
  if (!auth.isAuthenticated) {
    router.push({ path: '/login', query: { redirect: destination.value + '?add=1' } })
    return
  }
  specs.value = {}
  quantity.value = 1
  open.value = true
}

async function confirm() {
  if (!complete.value || soldOut.value || cart.submitting) return
  try {
    await cart.addProduct(props.product, label.value, quantity.value)
    open.value = false
    success('已加入购物车')
  } catch (reason) {
    error(checkoutError(reason))
  }
}
</script>

<template>
  <article class="product-card" :class="{ 'product-card--soldout': soldOut }">
    <div class="product-card__media">
      <img :src="product.cover" alt="" width="440" height="410" loading="lazy" decoding="async" />
      <span v-if="product.priceDrop" class="product-card__badge drop">已降 ¥{{ product.priceDrop }}</span>
      <span v-else-if="product.badge" class="product-card__badge">{{ product.badge }}</span>
      <span v-if="soldOut" class="product-card__soldout">已售罄</span>
      <CompareToggle v-if="comparable" :product="product" />
    </div>
    <div class="product-card__body">
      <h3 class="product-card__title">
        <router-link :to="destination">{{ product.title }}</router-link>
      </h3>
      <FavoriteButton :product="product" />
      <p v-if="product.subtitle" class="product-card__subtitle">{{ product.subtitle }}</p>
      <div class="product-card__meta">
        <span v-if="product.rating"><IconSvg name="star" :size="13" :stroke="1.8" />{{ product.rating }}</span>
        <span v-if="product.sold">已售 {{ product.sold }}</span>
      </div>
      <div class="product-card__footer">
        <PriceText :value="product.memberPrice ?? product.price" size="sm" :original="product.originalPrice" />
        <button v-if="!soldOut" class="product-card__cart" type="button" :aria-label="'选购' + product.title"
          :title="auth.isAuthenticated ? '加入购物车' : '登录后加入购物车'" @click="quickAdd">
          <IconSvg name="plus" :size="19" :stroke="2.4" />
        </button>
      </div>
    </div>
    <PurchaseSheet v-if="open" open :product="product" :busy="cart.submitting" action="add"
      :selected-specs="specs" :selected-spec-label="label" :complete="complete" :sold-out="soldOut"
      v-model:quantity="quantity" @choose="(key, value) => specs[key] = value" @close="open = false" @confirm="confirm" />
  </article>
</template>

<style scoped>
.product-card {
  position: relative; isolation: isolate; display: flex; flex-direction: column; min-width: 0;
  container-type: inline-size; border-radius: 20px; background: var(--color-surface);
  box-shadow: 0 0 0 1px #3525190b, 0 4px 16px #43332206;
  transition: transform .22s var(--ease-out), box-shadow .22s;
}
.product-card__media {
  position: relative; aspect-ratio: 1.13; border-radius: 20px 20px 0 0; overflow: hidden;
  background: var(--color-surface-warm);
}
.product-card__media img { width: 100%; height: 100%; object-fit: cover; transition: transform .42s var(--ease-out); }
.product-card__badge {
  position: absolute; top: 12px; left: 12px; max-width: calc(100% - 65px); border-radius: 8px;
  padding: 4px 9px; font-size: 12px; font-weight: 650; background: #fffaf1f5; color: #8b3c14;
}
.product-card__badge.drop { background: #a93412; color: white; }
.product-card__soldout {
  position: absolute; inset: 0; display: grid; place-items: center; background: #fffc;
  font-weight: 700; letter-spacing: .1em;
}
.product-card .compare-toggle { position: absolute; z-index: 1; bottom: 9px; left: 9px; }
.product-card__body { display: flex; flex: 1; flex-direction: column; min-width: 0; gap: 5px; padding: clamp(10px, 6cqw, 19px); }
.product-card__title { font-size: clamp(14px, 7cqw, 18px); line-height: 1.42; font-weight: 700; }
.product-card__title a { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.product-card__title a::after { content: ""; position: absolute; inset: 0; border-radius: 20px; }
.product-card__title a:focus-visible { outline: none; }
.product-card__title a:focus-visible::after { outline: 3px solid var(--color-primary); outline-offset: 2px; }
.product-card__subtitle { font-size: 13px; color: var(--color-text-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.product-card__meta { display: flex; align-items: center; gap: 10px; margin-top: auto; font-size: 12px; color: var(--color-text-mute); }
.product-card__meta span { display: inline-flex; align-items: center; gap: 4px; }
.product-card__meta svg { fill: #ffa931; color: #ffa931; }
.product-card__footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 3px; margin-top: 3px; }
.product-card__cart {
  position: relative; display: grid; place-items: center; margin-left: auto;
  width: 36px; height: 36px; border-radius: 50%; background: var(--color-primary-deep); color: white;
}
.product-card__cart:hover { background: var(--color-primary); }
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .product-card:hover { transform: translateY(-3px); box-shadow: 0 8px 24px #43332210; }
  .product-card:hover img { transform: scale(1.045); }
}
@container (max-width: 200px) {
  .product-card__subtitle { display: none; }
  .product-card__meta { font-size: 11px; gap: 6px; flex-wrap: wrap; }
  .product-card__badge { top: 8px; left: 8px; font-size: 10px; padding: 3px 6px; }
  .product-card .favorite { top: 6px; right: 6px; width: 32px; height: 32px; }
  .product-card__cart { width: 32px; height: 32px; }
  .product-card :deep(.price__original) { display: none; }
}
@container (min-width: 205px) {
  .product-card :deep(.price__value) { font-size: 23px; }
}
</style>
