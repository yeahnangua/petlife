<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getOpenings } from '@/api/public'
import { sameOpening, selection } from '@/lib/openings'
import IconSvg from './IconSvg.vue'

defineProps({ changeTo: { type: Object, required: true } })
defineEmits(['clear'])
const route = useRoute()
const choice = computed(() => selection(route.query))
const calendar = ref(null)
const pending = ref(false)
const error = ref('')
const revision = ref(0)
const match = computed(() => {
  const { store, slot, date } = choice.value
  const data = calendar.value
  const branch = data?.stores.find(item => item.id === store)
  const option = branch?.days[data.dates.indexOf(date)]?.find(item => item.id === slot)
  return sameOpening(choice.value, store, date, option) ? { branch, option } : null
})
watch([() => choice.value.date, () => choice.value.store, () => choice.value.slot, revision], async (_, __, cleanup) => {
  const controller = new AbortController()
  cleanup(() => controller.abort())
  pending.value = true
  error.value = ''
  calendar.value = null
  try {
    const data = await getOpenings(controller.signal)
    if (!controller.signal.aborted) calendar.value = data
  } catch (e) {
    if (!controller.signal.aborted) error.value = e.message
  } finally {
    if (!controller.signal.aborted) pending.value = false
  }
}, { immediate: true })
</script>

<template>
  <section class="time" :class="{ unavailable: !pending && !match }" aria-label="所选时段">
    <IconSvg name="calendar" :size="24" />
    <div role="status">
      <strong v-if="pending">正在核对所选时段…</strong>
      <strong v-else-if="error">暂时无法核对空位 <button type="button" @click="revision++">重试</button></strong>
      <template v-else-if="match">
        <strong>{{ match.branch.name }} · {{ choice.date }} {{ match.option.start }}</strong>
        <p>余 {{ match.option.remaining }} 位，请选服务后提交预约。</p>
      </template>
      <strong v-else>原时段已不可约，请重新选择。</strong>
    </div>
    <RouterLink :to="changeTo">换时间</RouterLink>
    <button type="button" @click="$emit('clear')">清除</button>
  </section>
</template>

<style scoped>
.time { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 14px; margin: 16px 0; padding: 15px 18px;
  background: #e1efe4; border-radius: 18px; color: #194b3a; font-size: 14px; }
.unavailable { background: var(--color-primary-tint); color: var(--color-primary); }
.time div { flex: 1 1 186px; }
.time strong { font-size: 16px; }
.time p { margin-top: 3px; }
.time button, .time a { display: inline-flex; align-items: center; min-height: 38px; text-decoration: underline; font-weight: 650; }
.time a { padding: 5px 14px; border-radius: 24px; background: white; text-decoration: none; }
</style>
