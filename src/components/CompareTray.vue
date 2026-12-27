<script setup>
import { useComparison, maxProducts } from '@/stores/comparison'
import IconSvg from './IconSvg.vue'

const comparison = useComparison()
</script>

<template>
  <aside v-if="comparison.ids.length" class="compare-tray" aria-label="商品对比">
    <IconSvg name="compare" :size="19" />
    <span role="status">已选 {{ comparison.ids.length }} / {{ maxProducts }} 件</span>
    <router-link to="/compare">查看对比<IconSvg name="arrow-right" :size="16" /></router-link>
  </aside>
</template>

<style scoped>
.compare-tray {
  position: sticky; bottom: calc(12px + var(--shell-bottom-offset, var(--safe-bottom))); z-index: 5; justify-self: center;
  width: min(100%, 380px); border-radius: 28px; display: flex; align-items: center; gap: 8px;
  background: var(--color-primary-deep); color: white; font-weight: 650; font-size: 14px;
  padding: 7px 7px 7px 18px; box-shadow: 0 6px 18px #35251933;
}
.compare-tray a {
  margin-left: auto; display: flex; align-items: center; gap: 4px; padding: 0 12px 0 16px;
  background: var(--color-primary-soft); color: var(--color-primary-deep); height: 40px; border-radius: 22px;
}
</style>
