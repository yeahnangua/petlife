<script setup>
import { computed } from 'vue'
import { useComparison } from '@/stores/comparison'
import IconSvg from './IconSvg.vue'

const props = defineProps({ product: { type: Object, required: true } })
const comparison = useComparison()
const selected = computed(() => comparison.ids.includes(props.product.id))
</script>

<template>
  <button type="button" class="compare-toggle" :aria-label="'对比' + product.title" :aria-pressed="selected"
    @click="comparison.toggle(product.id)">
    <IconSvg :name="selected ? 'check' : 'compare'" :size="16" />对比
  </button>
</template>

<style scoped>
.compare-toggle {
  display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  font-size: 12px; font-weight: 650; color: var(--color-primary-deep); background: #fff;
  padding: 0 10px; min-height: 32px; border-radius: 16px; box-shadow: 0 1px 6px #35251919;
}
.compare-toggle[aria-pressed=true] { background: var(--color-primary-deep); color: white; }
.compare-toggle:hover { box-shadow: 0 0 0 2px var(--color-primary); }
</style>
