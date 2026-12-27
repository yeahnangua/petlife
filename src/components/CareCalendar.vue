<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { calendarGrid, dayOffset, dayLabel, monthOffset, validDay, weekIndex } from '@/lib/care'
import IconSvg from './IconSvg.vue'

const props = defineProps({
  day: { type: String, required: true },
  today: { type: String, required: true },
  markers: { type: Map, required: true }
})
const emit = defineEmits(['select'])
const narrow = window.matchMedia('(max-width: 799px)')
const small = ref(narrow.matches)
const expanded = ref(false)
const grid = ref()
const compact = computed(() => small.value && !expanded.value)
const days = computed(() => calendarGrid(props.day, compact.value))
const weekdays = '一二三四五六日'
const month = computed(() => props.day.slice(0, 7))
const page = n => compact.value ? dayOffset(props.day, n * 7) : monthOffset(props.day, n)
function resize() { small.value = narrow.matches }
narrow.addEventListener('change', resize)
onBeforeUnmount(() => narrow.removeEventListener('change', resize))

function summary(date) {
  const entries = props.markers.get(date)
  return date.slice(0, 4) + '年' + dayLabel(date) + ' 星期' + weekdays[weekIndex(date)] +
    (entries?.length ? '，' + entries.length + ' 件事' : '')
}
function key(event) {
  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7,
    Home: -weekIndex(props.day), End: 6 - weekIndex(props.day) }[event.key]
  const jump = { PageUp: -1, PageDown: 1 }[event.key]
  if (offset === undefined && !jump) return
  event.preventDefault()
  const target = jump ? monthOffset(props.day, jump) : dayOffset(props.day, offset)
  if (validDay(target)) emit('select', target)
}
watch(() => props.day, async () => {
  if (!grid.value?.contains(document.activeElement)) return
  await nextTick()
  grid.value?.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true })
})
</script>

<template>
  <section class="calendar surface-card" aria-label="照护日期">
    <header>
      <strong aria-live="polite">{{ month.slice(0, 4) }}年{{ Number(month.slice(-2)) }}月</strong>
      <button v-if="small" class="expand" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ expanded ? '收起' : '展开' }}<IconSvg name="arrow-down" :size="13" />
      </button>
      <div />
      <button :aria-label="compact ? '上一周' : '上个月'" :disabled="!validDay(page(-1))" @click="emit('select', page(-1))"><IconSvg name="back" :size="17" /></button>
      <button class="today" @click="emit('select', today)">今天</button>
      <button :aria-label="compact ? '下一周' : '下个月'" :disabled="!validDay(page(1))" @click="emit('select', page(1))"><IconSvg name="arrow-right" :size="17" /></button>
    </header>
    <div ref="grid" class="days" @keydown="key">
      <span v-for="d in weekdays" :key="d">{{ d }}</span>
      <button v-for="date in days" :key="date" :aria-label="summary(date)" :aria-pressed="date === day"
        :tabindex="date === day ? 0 : -1" :disabled="!validDay(date)" :data-date="date"
        :aria-current="date === today ? 'date' : undefined" :class="{ outside: !date.startsWith(month) && !compact }"
        @click="emit('select', date)">
        {{ Number(date.slice(-2)) }}
        <span aria-hidden="true"><i v-for="mark in [...new Set(markers.get(date))].slice(0, 3)" :key="mark" :class="mark" /></span>
      </button>
    </div>
    <footer v-if="!compact">
      <span><i />照护</span><span><i class="visit" />到店</span><span><i class="birthday" />生日</span><span><i class="done" />已完成</span>
    </footer>
  </section>
</template>

<style scoped>
.calendar { border-radius: 22px; padding: 12px 16px 18px; }
header, footer, footer span, button { display: flex; align-items: center; }
header > div { flex: 1; }
header strong { font: 720 17px var(--font-display); white-space: nowrap; }
button { justify-content: center; min-height: 42px; min-width: 0; font-weight: 600; font-size: 14px; }
header button { min-width: 36px; }
header .today { color: var(--color-primary); font-size: 13px; }
.expand { gap: 2px; color: var(--color-text-soft); font-size: 12px; margin-left: 7px; }
.expand[aria-expanded=true] svg { transform: rotate(180deg); }
.days { display: grid; grid-template-columns: repeat(7,minmax(0,1fr)); row-gap: 3px; text-align: center; }
.days > span { padding: 6px 0; font-size: 12px; color: var(--color-text-soft); }
.days button { border-radius: 15px; position: relative; width: min(100%,44px); height: 46px; margin: auto; padding: 0 0 5px; font-size: 15px; }
.days .outside { color: var(--color-text-mute); font-weight: 400; }
.days button[aria-current] { color: var(--color-primary); box-shadow: inset 0 0 0 1px #da8156; }
.days button[aria-pressed=true] { background: var(--color-primary-deep); color: white; box-shadow: none; }
.days button span { display: flex; gap: 2px; position: absolute; bottom: 6px; }
i { display: block; width: 6px; height: 6px; background: #fb7134; border-radius: 50%; }
i.visit { background: #6598d9; }
i.birthday { background: #d470ac; }
i.done { background: #50a376; }
footer { gap: 8px; justify-content: space-around; margin-top: 14px; border-top: 1px solid var(--color-divider); padding-top: 14px; font-size: 12px; color: var(--color-text-soft); }
footer span { gap: 5px; }
@media (hover:hover) {
  button:hover { color: var(--color-primary); }
  .days button:hover { background-color: var(--color-primary-tint); }
}
@media (max-width: 380px) {
  .calendar { padding: 8px 8px 10px; }
  header strong { font-size: 15px; padding-left: 3px; }
  header button { min-width: 31px; }
}
@media (min-width: 800px) {
  .calendar { padding: 18px 22px 21px; }
  header { margin-bottom: 8px; }
  header strong { font-size: 21px; }
}
</style>
