<script setup>
import { useInboxStore } from '@/stores/inbox'
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useCartStore } from '@/stores/cart'
import CatalogSearch from './CatalogSearch.vue'
import IconSvg from './IconSvg.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const cart = useCartStore()
const inbox = useInboxStore()
function refreshInbox() {
  if (auth.user?.id && route.name !== 'inbox' && !document.hidden) inbox.refresh()
}
watch([() => auth.user?.id, () => route.name], ([id, name], [previous, from]) => {
  if (id !== previous || from === 'pet-profile' || ['home', 'profile'].includes(name)) refreshInbox()
}, { immediate: true })
let refreshTimer
onMounted(() => {
  document.addEventListener('visibilitychange', refreshInbox)
  refreshTimer = window.setInterval(() => {
    if (['home', 'profile'].includes(route.name) && !inbox.active) refreshInbox()
  }, 30000)
})
onBeforeUnmount(() => {
  clearInterval(refreshTimer)
  document.removeEventListener('visibilitychange', refreshInbox)
})
const query = ref('')
const links = [
  ['home', '/', '首页'],
  ['category', '/category', '分类选购'],
  ['service', '/service', '到店服务'],
  ['orders', '/orders', '我的订单']
]
const active = computed(() => route.meta.tab || ({
  'product-list': 'category', compare: 'category', 'product-detail': 'category', search: 'category',
  openings: 'service', 'service-detail': 'service', 'booking-confirm': 'service',
  'order-detail': 'orders', 'booking-detail': 'orders', returns: 'orders', 'return-detail': 'orders',
  'return-apply': 'orders', waitlist: 'service'
})[route.name])
const count = computed(() => auth.isAuthenticated ? cart.items.reduce((n, item) => n + (item.valid ? item.quantity : 0), 0) : 0)
watch(() => route.query.q, (value) => { query.value = typeof value === 'string' ? value : '' }, { immediate: true })
watch(() => auth.user?.id, (id) => {
  if (id && !cart.hydrated && !cart.loading && !['/cart', '/order/confirm'].includes(route.path)) cart.fetchCart()
}, { immediate: true })

function submit() {
  const q = query.value.trim()
  router.push({ path: '/products', query: q ? { q } : {} })
}
</script>

<template>
  <header class="store-head" :class="{ 'store-head--inner': route.path !== '/' }">
    <div class="store-head__row page-pad">
      <router-link class="wordmark" to="/" aria-label="PetLife 首页">
        <img src="/favicon.svg" width="38" height="38" alt="" />PetLife
      </router-link>
      <nav class="store-nav" aria-label="商城导航">
        <router-link v-for="[key, path, label] in links" :key="key" :to="path" :class="{ selected: active === key }">{{ label }}</router-link>
      </nav>
      <CatalogSearch v-if="route.name !== 'product-list'" class="store-search" v-model="query" @search="submit" />
      <div class="store-head__actions">
        <router-link v-if="auth.isAuthenticated" class="head-icon inbox-link" to="/inbox" title="消息中心"
          :aria-label="inbox.unread ? '消息中心，' + inbox.unread + ' 条未读' : '消息中心'">
          <IconSvg name="bell" :size="22" /><b v-if="inbox.unread">{{ inbox.unread > 99 ? '99+' : inbox.unread }}</b>
        </router-link>
        <router-link v-if="auth.isAuthenticated" class="head-icon care-link" to="/care" title="养宠日历"
          :aria-label="inbox.careDue ? '养宠日历，' + inbox.careDue + ' 项待办' : '养宠日历'">
          <IconSvg name="calendar" :size="22" /><b v-if="inbox.careDue">{{ inbox.careDue > 99 ? '99+' : inbox.careDue }}</b>
        </router-link>
        <router-link class="head-icon" to="/collection" title="收藏与足迹" aria-label="收藏与足迹"><IconSvg name="heart" :size="24" /></router-link>
        <router-link class="head-icon consult" to="/ai-consult" title="AI 售前咨询" aria-label="AI 售前咨询"><IconSvg name="chat" :size="22" /></router-link>
        <router-link class="head-icon" to="/cart" :aria-label="count ? '购物车，' + (count > 99 ? '99+' : count) + ' 件' : '购物车'" title="购物车">
          <IconSvg name="cart" :size="23" :stroke="1.9" />
          <b v-if="count">{{ count > 99 ? '99+' : count }}</b>
        </router-link>
        <router-link v-if="auth.isAuthenticated" class="head-icon account" to="/profile" title="个人中心" aria-label="个人中心">
          <IconSvg name="user" :size="20" />
        </router-link>
        <router-link v-else class="login-link" :to="{ path: '/login', query: { redirect: route.fullPath } }">登录</router-link>
      </div>
    </div>
  </header>
</template>

<style scoped>
.store-head { background: var(--color-bg); }
.store-head__row, .store-nav, .store-head__actions, .store-search { display: flex; align-items: center; }
.store-head__row {
  max-width: var(--store-max);
  margin: auto;
  padding-block: 21px;
  gap: clamp(14px, 2.5vw, 38px);
}
.store-nav { gap: clamp(18px, 2.3vw, 34px); white-space: nowrap; font-weight: 600; }
.store-nav a { font-size: 15px; position: relative; line-height: 42px; }
.store-nav a:hover, .selected { color: var(--color-primary); }
.selected::after {
  content: ''; position: absolute; left: 14%; right: 14%; bottom: 1px;
  height: 4px; border-radius: 6px; background: var(--brand-orange); transform: rotate(-3deg);
}
.store-search { margin-left: auto; width: clamp(220px, 24vw, 340px); min-width: 148px; }
.head-icon { display: grid; place-items: center; width: 40px; height: 40px; flex: none; border-radius: 50%; }
.store-head__actions { gap: 6px; flex: none; }
.store-nav + .store-head__actions { margin-left: auto; }
.head-icon { position: relative; }
.head-icon:hover, .account { background: var(--color-primary-soft); color: var(--color-primary-deep); }
.head-icon b { position: absolute; top: -1px; right: -1px; color: white; background: var(--color-coral); font-size: 10px; line-height: 17px; min-width: 17px; padding: 0 3px; text-align: center; border-radius: 20px; }
.care-link b { background: var(--color-success); }
.login-link { margin-left: 6px; background: var(--color-primary-deep); border-radius: 24px; color: white; padding: 9px 18px; font-size: 14px; font-weight: 600; }
@media (max-width: 1090px) {
  .store-nav { gap: 18px; }
  .store-head__actions { gap: 2px; }
  .store-head__row { gap: 16px; }
  .store-search { width: 217px; }
}
@media (min-width: 960px) and (max-width: 1050px) {
  .store-head__row { gap: 12px; }
  .store-nav { gap: 12px; }
  .store-head__actions { gap: 0; }
  .store-search { width: 176px; }
}
@media (max-width: 959px) {
  .store-nav, .store-head--inner { display: none; }
  .store-head__row { gap: 14px; padding-block: calc(12px + var(--safe-top)) 14px; }
  .store-search { flex: 1; }
}
@media (max-width: 640px) {
  .store-head__row { flex-wrap: wrap; justify-content: space-between; gap: 9px; }
  .store-search { order: 3; flex-basis: 100%; }
  .store-head__actions { gap: 0; }
  .head-icon { width: 37px; }
  .account { display: none; }
}
@media (max-width: 360px) {
  .consult { display: none; }
  .wordmark { font-size: 23px; }
  .login-link { padding: 8px 13px; }
}
</style>
