<script setup>
import { computed, ref } from 'vue'
import BottomSheet from './BottomSheet.vue'
import IconSvg from './IconSvg.vue'

const props = defineProps({ minPrice: String, maxPrice: String })
const emit = defineEmits(['apply'])
const ranges = [
  ['50 元以内', '', '50'], ['50 至 100 元', '50', '100'],
  ['100 至 200 元', '100', '200'], ['200 元起', '200', '']
]
const open = ref(false)
const min = ref('')
const max = ref('')
const error = ref('')
const active = computed(() => Boolean(props.minPrice || props.maxPrice))

function choose(floor, ceiling) {
  min.value = floor
  max.value = ceiling
  error.value = ''
}
function start() {
  choose(props.minPrice || '', props.maxPrice || '')
  open.value = true
}
function apply() {
  const [minPrice, maxPrice] = [min.value, max.value].map(value => value.trim().normalize('NFKC'))
  if (![minPrice, maxPrice].every(value => /^\d{0,9}$/.test(value))) {
    error.value = '请输入不超过 9 位的非负整数'
    return
  }
  if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice)) {
    error.value = '最低价不能高于最高价'
    return
  }
  emit('apply', {
    minPrice: minPrice && String(Number(minPrice)),
    maxPrice: maxPrice && String(Number(maxPrice))
  })
  open.value = false
}
</script>

<template>
  <button class="filter" :class="{ active }" type="button" aria-haspopup="dialog"
    :aria-label="active ? '价格，已筛选' : '价格'" @click="start">
    <IconSvg name="filter" :size="15" />价格
  </button>
  <BottomSheet :open="open" title="单件价格" @close="open = false">
    <form class="budget" @submit.prevent="apply" @input="error = ''">
      <p>按商品会员价筛选，包含上下限，未计运费和优惠券。</p>
      <div class="presets">
        <button v-for="[label, floor, ceiling] in ranges" :key="label" type="button"
          :aria-pressed="min === floor && max === ceiling" @click="choose(floor, ceiling)">{{ label }}</button>
      </div>
      <div class="bounds">
        <label>最低价（元）<input v-model="min" type="text" inputmode="numeric" placeholder="不限" /></label>
        <label>最高价（元）<input v-model="max" type="text" inputmode="numeric" placeholder="不限" /></label>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <footer>
        <button type="button" class="button-secondary" @click="choose('', '')">重置</button>
        <button type="submit" class="button-primary">应用筛选</button>
      </footer>
    </form>
  </BottomSheet>
</template>

<style scoped>
.filter, .presets button {
  background: white; border: 1px solid var(--color-border); border-radius: 20px;
  padding: 0 12px; min-height: 36px;
}
.filter { display: flex; align-items: center; gap: 4px; }
.active, .presets [aria-pressed=true] { background: var(--color-primary-soft); color: var(--color-primary-deep); }
.budget { display: grid; gap: 16px; padding: 6px; font-size: 14px; }
.budget p { color: var(--color-text-soft); }
.presets, .bounds, footer { display: grid; gap: 10px; grid-template-columns: repeat(2, minmax(0,1fr)); }
.presets button { min-height: 40px; padding-inline: 5px; }
.presets [aria-pressed=true] { border-color: var(--color-primary); }
.bounds label { font-size: 13px; font-weight: 600; }
.bounds input { margin-top: 6px; display: block; width: 100%; background: var(--color-surface-warm); border-radius: 12px; padding: 12px; font-size: 16px; }
.budget [role=alert] { color: var(--color-danger); }
footer { margin-top: 6px; }
@media (max-width: 380px) { .filter { padding-inline: 8px; } }
</style>
