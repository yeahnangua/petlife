<script setup>
import { computed, ref, watch } from 'vue'
import { formatStoreTime } from '@/lib/storeTime'

const props = defineProps({ history: { type: Object, required: true } })
const index = ref(0)
const records = computed(() => props.history.list.slice().reverse())
const low = computed(() => Math.min(...records.value.map(item => item.amount)))
const high = computed(() => Math.max(...records.value.map(item => item.amount)))
const points = computed(() => records.value.map(({ amount }, i, all) => ({
  x: 8 + 304 * i / (all.length - 1 || 1),
  y: high.value === low.value ? 42 : 72 - 60 * (amount - low.value) / (high.value - low.value)
})))
const path = computed(() => points.value.map(({ x, y }, i) => (i ? 'L' : 'M') + x + ' ' + y).join(' '))
const selected = computed(() => records.value[index.value])
const time = computed(() => formatStoreTime(selected.value?.observed_at))
const change = computed(() => {
  if (!index.value) return '首条记录'
  const difference = selected.value.amount - records.value[index.value - 1].amount
  if (!difference) return '持平'
  return (difference > 0 ? '涨 ¥' : '降 ¥') + Math.abs(difference)
})
watch(records, list => { index.value = Math.max(0, list.length - 1) }, { immediate: true })
</script>

<template>
  <div v-if="selected" class="history">
    <div class="numbers">
      <span>当前会员价<b>¥{{ history.amount }}</b></span>
      <span>记录内最低<b>¥{{ low }}</b></span>
      <span>记录内最高<b>¥{{ high }}</b></span>
    </div>
    <template v-if="records.length > 1">
      <div class="graph">
        <svg class="plot" viewBox="0 0 320 88" aria-hidden="true">
          <path d="M8 12H312M8 42H312M8 72H312" fill="none" stroke="#e5c4b0" stroke-dasharray="3 4" />
          <path :d="path + ' V86 H8Z'" fill="#f7803921" />
          <path :d="path" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linejoin="round" />
          <line :x1="points[index].x" :x2="points[index].x" y1="5" y2="86" stroke="currentColor" stroke-dasharray="4 3" />
          <circle v-for="({ x,y }, i) in points" :key="i" :cx="x" :cy="y" :r="i === index ? 6 : 3"
            stroke="#fff" :stroke-width="i === index ? 2 : 1" :fill="i === index ? '#204d41' : 'currentColor'" />
        </svg>
        <input v-model.number="index" type="range" min="0" :max="records.length - 1" step="1"
          aria-label="逐次查看会员价"
          :aria-valuetext="time + '，会员价 ' + selected.amount + ' 元，' + change" />
      </div>
      <div class="readout">
        <time>{{ time.slice(0, 16) }}</time>
        <strong>¥{{ selected.amount }}</strong>
        <span>{{ change }}</span>
      </div>
      <small>滑动查看最近 {{ records.length }} 次记录 · 不含券和运费</small>
    </template>
    <small v-else>从 {{ time.slice(0, 10) }} 开始记录，暂无调价。</small>
  </div>
  <small v-else>暂时没有价格记录</small>
</template>

<style scoped>
.numbers, .readout { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px; font-size: 12px; }
.numbers { margin: 14px 0 6px; }
.numbers b { display: block; font: 800 clamp(18px, 4vw, 24px) var(--font-display); color: var(--color-primary-deep); }
.numbers span:first-child b, .plot { color: var(--color-primary); }
.graph { position: relative; border-radius: 8px; }
.graph:focus-within { outline: 2px solid #204d41; outline-offset: 2px; }
.plot { display: block; width: 100%; }
input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: ew-resize;
  appearance: auto; touch-action: pan-y; }
.readout { margin: 8px 0 4px; font-variant-numeric: tabular-nums; }
.readout strong { color: var(--color-text); font-size: 15px; margin-left: auto; }
.readout span { background: #dff0e6; color: #204d41; padding: 3px 7px; border-radius: 8px; font-weight: 650; }
</style>
