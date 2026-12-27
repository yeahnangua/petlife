<script setup>
import { computed, ref, watch } from 'vue'
import { getCareHistory } from '@/api/care'
import { dayLabel } from '@/lib/care'
import IconSvg from './IconSvg.vue'

const props = defineProps({
  calendar: { type: Object, required: true },
  upcoming: { type: Array, required: true },
  pet: String,
  petMap: { type: Map, required: true }
})
defineEmits(['jump'])
const past = ref(false)
const history = ref([])
const more = ref(false)
const limit = ref(5)
const loading = ref(false)
const error = ref('')
const rows = computed(() => past.value ? history.value : props.upcoming.slice(0, limit.value))
let sequence = 0
async function load() {
  const key = ++sequence
  error.value = ''
  loading.value = true
  try {
    const result = await getCareHistory(props.pet, history.value.at(-1)?.done_on)
    if (key === sequence) {
      history.value.push(...result.days)
      more.value = result.more
    }
  } catch (reason) {
    if (key === sequence) error.value = reason.message || '完成记录加载失败'
  } finally {
    if (key === sequence) loading.value = false
  }
}
watch([past, () => props.calendar, () => props.pet], () => {
  ++sequence
  limit.value = 5
  history.value = []
  loading.value = false
  error.value = ''
  if (past.value) load()
})
function dateText(date) {
  return props.calendar.today.slice(0, 4) === date.slice(0, 4) ? '' : date.slice(0, 4) + '年'
}
</script>

<template>
  <section class="surface-card timeline" aria-label="后续计划与完成记录">
    <header>
      <button :aria-pressed="!past" @click="past = false">接下来</button>
      <button :aria-pressed="past" @click="past = true">完成记录</button>
      <RouterLink to="/service">预约服务<IconSvg name="arrow-right" :size="13" /></RouterLink>
    </header>
    <button v-for="entry in rows" :key="entry.id || entry.done_on" class="row" @click="$emit('jump', entry.due_on || entry.done_on)">
      <time :datetime="entry.due_on || entry.done_on"><b>{{ dateText(entry.due_on || entry.done_on) }}</b>{{ dayLabel(entry.due_on || entry.done_on) }}</time>
      <span>{{ entry.title }}
        <small v-if="entry.done_on">当天完成 {{ entry.count }} 项照护</small>
        <small v-else>{{ petMap.get(entry.pet_id)?.name }}{{ entry.time ? ' · ' + entry.time : '' }}</small>
      </span>
      <IconSvg name="arrow-right" :size="14" />
    </button>
    <p v-if="loading" role="status">正在加载…</p>
    <p v-else-if="error" role="alert">{{ error }} <button @click="load">重试</button></p>
    <p v-else-if="!rows.length">{{ past ? '完成照护后，可以在这里回看。' : '暂无后续计划' }}</p>
    <button v-else-if="past ? more : upcoming.length > limit" class="more" @click="past ? load() : limit += 10">查看更多</button>
  </section>
</template>

<style scoped>
.timeline { padding: 11px 18px 2px; border-radius: 22px; }
header, a, .row { display: flex; align-items: center; }
header { border-bottom: 1px solid var(--color-divider); gap: 16px; }
header button { min-height: 46px; font-weight: 600; font-size: 15px; color: var(--color-text-soft); border-bottom: 3px solid transparent; }
header button[aria-pressed=true] { color: var(--color-primary-deep); font-weight: 720; border-color: var(--brand-orange); }
a { margin-left: auto; min-height: 40px; gap: 3px; color: var(--color-primary); font-weight: 620; font-size: 13px; }
.row { gap: 14px; text-align: left; font-weight: 650; padding: 14px 0; width: 100%; font-size: 15px; }
.row + .row { border-top: 1px solid var(--color-border-soft); }
time { color: var(--color-primary); font-size: 13px; font-weight: 650; width: 5.1em; line-height: 1.5; }
time b { display: block; font-weight: inherit; }
span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
small { display: block; font-size: 13px; margin-top: 3px; font-weight: 450; color: var(--color-text-soft); }
p, .more { display: block; padding: 18px 0; text-align: center; color: var(--color-text-soft); font-size: 14px; margin: auto; }
@media (min-width:800px) {
  .timeline { padding: 16px 26px 5px; }
  .row { padding: 16px 0; font-size: 16px; }
  header button { font-size: 17px; min-height: 52px; }
  time b { display: inline; }
  time { width: 9em; font-size: 14px; }
  a { font-size: 14px; }
}
@media (max-width:380px) {
  .timeline { padding-inline: 12px; }
  header { gap: 10px; }
}
@media (hover:hover) {
  button:hover { color: var(--color-primary); }
}
</style>
