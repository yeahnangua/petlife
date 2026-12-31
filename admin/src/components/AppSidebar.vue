<script setup>
import { ref, watchPostEffect } from 'vue'
import { useRoute } from 'vue-router'
import IconSvg from './IconSvg.vue'

const menu = [
  ['概览', '/', 'home'], ['订单', '/orders', 'order'], ['预约', '/bookings', 'calendar'],
  ['日程', '/schedule', 'clock'], ['退货', '/returns', 'box'], ['售后', '/support', 'chat'], ['评价', '/reviews', 'star'],
  ['分类', '/categories', 'category'], ['商品', '/products', 'box'], ['调价', '/markdowns', 'coupon'], ['补货', '/stock-plan', 'truck'], ['服务', '/services', 'service'],
  ['门店', '/stores', 'location'], ['时段', '/time-slots', 'clock'], ['优惠券', '/coupons', 'coupon']
]
const nav = ref(null)
const route = useRoute()
watchPostEffect(() => {
  const active = Array.from(nav.value?.children || []).find(link => link.dataset.path === route.path)
  if (active && nav.value.scrollWidth > nav.value.clientWidth) {
    nav.value.scrollLeft = active.offsetLeft - (nav.value.clientWidth - active.offsetWidth) / 2
  }
})
</script>

<template>
  <aside class="app-sidebar">
    <div class="brand"><IconSvg name="paw" :size="30" /> PetLife <small>Admin</small></div>
    <nav ref="nav" aria-label="管理菜单">
      <RouterLink v-for="[label, path, icon] in menu" :key="path" :to="path" :data-path="path"
        class="app-sidebar__link" exact-active-class="is-active">
        <IconSvg :name="icon" :size="20" />{{ label }}
      </RouterLink>
    </nav>
  </aside>
</template>

<style scoped>
.app-sidebar {
  position: sticky; top: 20px; align-self: start; padding: 24px 14px;
  max-height: calc(100dvh - 40px); overflow: auto;
  color: #f8fbf6; background: #153f33; border-radius: 24px;
}
.brand { display: flex; gap: 8px; align-items: center; margin: 0 8px 32px; font-size: 23px; font-weight: 800; letter-spacing: -.8px; }
.brand svg { color: #ffe196; }
.brand small { letter-spacing: .5px; font-size: 11px; color: #bad7c6; font-weight: 500; }
nav { position: relative; display: grid; gap: 5px; }
.app-sidebar__link {
  display: flex; align-items: center; gap: 14px; padding: 0 16px; min-height: 48px;
  color: #e0ede6; border-radius: 13px; white-space: nowrap; text-decoration: none; font-size: 15px;
}
.app-sidebar__link:hover { background: #285242; }
.app-sidebar__link.is-active { color: #153f33; background: #f7f8e9; font-weight: 650; }
.app-sidebar__link:nth-child(7) { margin-top: 18px; }
@media (max-width: 900px) {
  .app-sidebar { top: 0; z-index: 10; padding: 10px; border-radius: 18px; }
  .brand { margin: 0 6px 8px; font-size: 20px; }
  nav { display: flex; overflow-x: auto; scrollbar-width: thin; }
  .app-sidebar__link, .app-sidebar__link:nth-child(7) { margin: 0; gap: 6px; min-height: 42px; padding: 0 12px; font-size: 14px; }
}
</style>
