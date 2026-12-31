<script setup>
import { ref, watchPostEffect } from 'vue'
import { useRoute } from 'vue-router'
import IconSvg from './IconSvg.vue'

const groups = [
  { label: '工作台', items: [['概览', '/', 'home']] },
  { label: '交易与客户', items: [
    ['订单', '/orders', 'order'], ['预约', '/bookings', 'calendar'],
    ['退货', '/returns', 'box'], ['售后', '/support', 'chat'], ['评价', '/reviews', 'star']
  ] },
  { label: '商品与营销', items: [
    ['商品', '/products', 'box'], ['分类', '/categories', 'category'],
    ['调价', '/markdowns', 'price'], ['补货', '/stock-plan', 'truck'], ['优惠券', '/coupons', 'coupon']
  ] },
  { label: '门店与服务', items: [
    ['日程', '/schedule', 'calendar'], ['服务', '/services', 'service'],
    ['门店', '/stores', 'location'], ['时段', '/time-slots', 'clock']
  ] }
]
const nav = ref(null)
const route = useRoute()
watchPostEffect(() => {
  const path = '/' + route.path.split('/')[1]
  const menu = nav.value
  const active = Array.from(menu?.querySelectorAll('[data-path]') || []).find(link => link.dataset.path === path)
  if (!active) return
  if (menu.scrollWidth > menu.clientWidth) {
    menu.scrollLeft = active.offsetLeft - (menu.clientWidth - active.offsetWidth) / 2
  } else if (active.offsetTop < menu.scrollTop || active.offsetTop + active.offsetHeight > menu.scrollTop + menu.clientHeight) {
    menu.scrollTop = active.offsetTop - (menu.clientHeight - active.offsetHeight) / 2
  }
})
</script>

<template>
  <aside class="app-sidebar">
    <div class="brand"><IconSvg name="paw" :size="29" />PetLife <small>Admin</small></div>
    <nav ref="nav" aria-label="管理菜单">
      <div v-for="group in groups" :key="group.label" class="menu-group">
        <p>{{ group.label }}</p>
        <RouterLink v-for="[label, path, icon] in group.items" :key="path" :to="path" :data-path="path"
          class="app-sidebar__link" exact-active-class="is-active" :class="{ 'is-parent': route.path.startsWith(path + '/') }">
          <IconSvg :name="icon" :size="18" />{{ label }}
        </RouterLink>
      </div>
    </nav>
  </aside>
</template>

<style scoped>
.app-sidebar {
  position: sticky;
  top: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr);
  height: 100dvh;
  color: white;
  background: #143e33;
}
.brand { display: flex; gap: 9px; align-items: center; padding: 23px 20px; font-size: 22px; font-weight: 750; letter-spacing: -.6px; }
.brand svg { color: #ffcd90; }
.brand small { color: #c2dbd0; font-size: 12px; letter-spacing: .03em; font-weight: 500; }
nav { position: relative; overflow: auto; scrollbar-width: thin; scrollbar-color: #628678 transparent; padding: 0 14px 16px; }
.menu-group { display: grid; gap: 2px; }
.menu-group p { margin: clamp(12px, 2vh, 22px) 14px 5px; font-size: 12px; color: #a3c4b7; letter-spacing: .05em; }
.menu-group:first-child p { display: none; }
.app-sidebar__link {
  display: flex;
  align-items: center;
  gap: 13px;
  padding: 0 14px;
  min-height: clamp(36px, 4.4vh, 44px);
  color: #ecf6ef;
  border-radius: var(--desk-control);
  white-space: nowrap;
  text-decoration: none;
  font-weight: 500;
}
.app-sidebar__link svg { color: #b0cfc0; }
.app-sidebar__link:hover { background: #295347; }
.app-sidebar__link:is(.is-active, .is-parent) { color: #143e33; background: #e1f2e7; font-weight: 650; }
.app-sidebar__link:is(.is-active, .is-parent) svg { color: currentColor; }
@media (min-width: 901px) and (max-height: 820px) {
  .brand { padding-block: 16px; }
  .menu-group p { margin-block: 10px 3px; }
  .app-sidebar__link { min-height: 34px; }
}
@media (max-width: 900px) {
  .app-sidebar { height: auto; z-index: 10; display: block; min-width: 0; }
  .brand { padding: 10px 16px 4px; font-size: 18px; }
  .brand svg { width: 23px; height: 23px; }
  nav, .menu-group { display: flex; gap: 4px; }
  nav { padding: 6px 12px 10px; }
  .menu-group p { display: none; }
  .menu-group + .menu-group { border-left: 1px solid #477064; padding-left: 4px; }
  .app-sidebar__link { gap: 6px; min-height: 38px; padding: 0 12px; }
}
</style>
