<script setup>
import { computed, ref, watch } from 'vue'
import { getOpenings } from '@/api/public'
import { nearbyOpenings } from '@/lib/openings'
import { useWaitlistStore } from '@/stores/waitlist'

const props = defineProps({ entry: { type: Object, required: true } })
const waitlist = useWaitlistStore()
const calendar = ref(null)
const loading = ref(false)
const failed = ref(false)
const retry = ref(0)
const slots = computed(() => nearbyOpenings(calendar.value, props.entry, waitlist.list, waitlist.bookedSlots))

// A queue refresh can promote or remove this card while its calendar is loading.
watch([() => props.entry, retry], async (_, previous, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  loading.value = true
  failed.value = false
  try {
    const result = await getOpenings(controller.signal)
    if (!controller.signal.aborted) calendar.value = result
  } catch {
    if (!controller.signal.aborted) failed.value = true
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}, { immediate: true })

function bookingLink(slot) {
  const entry = props.entry
  return {
    path: '/booking/confirm',
    query: {
      service: entry.service_id, store: entry.store_id, date: slot.date, slot: slot.id, start: slot.start,
      fromWaitlist: String(entry.id)
    }
  }
}
</script>

<template>
  <section class="alternatives" aria-label="同店可约时段" :aria-busy="loading">
    <p v-if="loading && !calendar" role="status">正在查询同店余量…</p>
    <p v-else-if="failed" role="alert">暂时无法获取余量。<button type="button" @click="retry++">重新查询</button></p>
    <template v-else-if="slots.length">
      <div class="alternatives__slots">
        <RouterLink v-for="slot in slots" :key="slot.key" :to="bookingLink(slot)">
          <span>{{ slot.date.slice(5).replace('-', '/') }} {{ slot.weekday }}</span>
          <strong>{{ slot.start }}</strong>
          <span>余 {{ slot.remaining }} 位</span>
        </RouterLink>
      </div>
      <p>选好时段后，可在确认页决定是否退出原候补。</p>
    </template>
    <p v-else>未来七天没有其他可推荐的时段。
      <RouterLink :to="{ path: '/openings', query: { service: entry.service_id, date: entry.booking_date } }">查看其他门店</RouterLink>
    </p>
  </section>
</template>

<style scoped>
.alternatives { display: grid; gap: 10px; font-size: var(--text-sm); line-height: 1.5; }
.alternatives__slots { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 72px), 1fr)); gap: 8px; }
.alternatives__slots a { display: grid; justify-items: center; align-content: center; gap: 2px; border: 1px solid #c7e4d7;
  padding: 9px 3px; border-radius: 14px; color: #225d49; background: #f2f9f4; font-size: var(--text-xs);
  font-variant-numeric: tabular-nums; text-decoration: none; }
.alternatives__slots a:hover, .alternatives__slots a:focus-visible { border-color: #276e53; background: #e1f3e8; }
strong { font: 700 clamp(18px, 5vw, 22px)/1.25 var(--font-display); color: #123e31; }
p { color: var(--color-text-soft); font-size: var(--text-xs); }
p a, button { color: var(--color-primary); font-weight: 650; text-decoration: underline; text-underline-offset: 3px; }
</style>
