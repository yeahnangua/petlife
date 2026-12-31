<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'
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
const toggle = ref(null)
const expanded = ref(false)
const route = useRoute()

function closeMenu() {
  expanded.value = false
}

watch(() => route.fullPath, closeMenu)
watch(expanded, (open, _, cleanup) => {
  if (!open) return
  // WebKit can leave focus on the document after tapping a button.
  toggle.value.focus({ preventScroll: true })
  function closeOutside(event) {
    if (!nav.value.contains(event.target) && !toggle.value.contains(event.target)) closeMenu()
  }
  function dismissMenu(event) {
    if (event.key !== 'Escape') return
    closeMenu()
    toggle.value.focus({ preventScroll: true })
  }
  document.addEventListener('pointerdown', closeOutside)
  document.addEventListener('focusin', closeOutside)
  document.addEventListener('keydown', dismissMenu)
  cleanup(() => {
    document.removeEventListener('pointerdown', closeOutside)
    document.removeEventListener('focusin', closeOutside)
    document.removeEventListener('keydown', dismissMenu)
  })
})

function revealCurrentLink() {
  const menu = nav.value
  if (!menu || expanded.value) return
  const active = menu.querySelector('.is-active, .is-parent')
  if (!active) return
  if (menu.scrollWidth > menu.clientWidth) {
    menu.scrollLeft = active.offsetLeft - (menu.clientWidth - active.offsetWidth) / 2
  } else if (active.offsetTop < menu.scrollTop || active.offsetTop + active.offsetHeight > menu.scrollTop + menu.clientHeight) {
    menu.scrollTop = active.offsetTop - (menu.clientHeight - active.offsetHeight) / 2
  }
}
watch([nav, expanded, () => route.path], revealCurrentLink, { flush: 'post' })

let observer
onMounted(() => {
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(() => {
    if (!toggle.value.offsetWidth) closeMenu()
    revealCurrentLink()
  })
  observer.observe(nav.value)
})
onUnmounted(() => observer?.disconnect())
</script>

<template>
  <aside class="app-sidebar">
    <div class="brand">
      <IconSvg name="paw" :size="29" />PetLife <small>Admin</small>
      <button ref="toggle" class="menu-toggle" type="button" aria-controls="admin-nav" :aria-expanded="expanded" @click="expanded = !expanded">
        <IconSvg :name="expanded ? 'close' : 'category'" :size="16" />
        {{ expanded ? '收起菜单' : '全部菜单' }}
      </button>
    </div>
    <nav id="admin-nav" ref="nav" aria-label="管理菜单" :class="{ expanded }">
      <div v-for="group in groups" :key="group.label" class="menu-group">
        <p>{{ group.label }}</p>
        <RouterLink v-for="[label, path, icon] in group.items" :key="path" :to="path" :data-path="path" @click="closeMenu"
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
.brand > svg { color: #ffcd90; }
.brand small { color: #c2dbd0; font-size: 12px; letter-spacing: .03em; font-weight: 500; }
.menu-toggle { display: none; }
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
  .app-sidebar { height: auto; z-index: 10; min-width: 0; grid-template-rows: auto 54px; }
  .brand { padding: 6px 16px 0; font-size: 18px; }
  .brand > svg { width: 23px; height: 23px; }
  .menu-toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
    padding: 0 10px;
    min-height: 38px;
    font-size: 13px;
    font-weight: 500;
    border: 1px solid #517469;
    border-radius: var(--desk-control);
    background: #244d42;
  }
  nav:not(.expanded) {
    --visible: 4;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: calc((100% + 4px) / var(--visible) - 4px);
    gap: 4px;
    margin-inline: 10px;
    padding: 6px 0 10px;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
  }
  nav:not(.expanded) .menu-group { display: contents; }
  .menu-group p { display: none; }
  .app-sidebar__link { gap: 5px; min-height: 38px; padding: 0; justify-content: center; scroll-snap-align: start; }
  .app-sidebar__link:focus-visible { outline-offset: -3px; }
  nav.expanded {
    display: grid;
    align-self: start;
    gap: 12px;
    padding: 12px 16px 18px;
    max-height: calc(100dvh - 60px);
    overscroll-behavior: contain;
    background: #143e33;
    border-radius: 0 0 16px 16px;
    box-shadow: 0 18px 30px #112f2933;
  }
  .expanded .menu-group { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
  .expanded .menu-group:last-child { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .expanded .menu-group:not(:first-child) p { display: block; grid-column: 1 / -1; margin: 0; }
  .expanded .app-sidebar__link { min-height: 44px; }
  .expanded .app-sidebar__link:not(.is-active, .is-parent) { background: #244d42; }
  .expanded .menu-group:first-child a { grid-column: 1 / -1; }
}
@media (max-width: 539px) {
  .expanded .menu-group:not(:first-child) .app-sidebar__link {
    min-height: 60px;
    flex-direction: column;
    gap: 4px;
    font-size: 13px;
  }
}
@media (min-width: 380px) and (max-width: 539px) {
  nav:not(.expanded) { --visible: 5; }
}
@media (min-width: 540px) and (max-width: 900px) {
  nav:not(.expanded) { --visible: 7; }
}
@media (max-width: 900px) and (prefers-reduced-motion: no-preference) {
  nav.expanded { animation: desk-enter 160ms var(--ease-out); }
}
</style>
