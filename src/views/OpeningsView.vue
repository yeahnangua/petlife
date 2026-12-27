<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/EmptyState.vue'
import IconSvg from '@/components/IconSvg.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { getOpenings } from '@/api/public'

const route = useRoute()
const router = useRouter()
const loading = ref(true)
const error = ref('')
const calendar = ref({ dates: [], stores: [] })
const selectedDay = ref(0)
const serviceId = computed(() => typeof route.query.service === 'string' ? route.query.service : '')
const dates = computed(() => calendar.value.dates.map((date, index) => ({
  date,
  label: index === 0 ? '今天' : index === 1 ? '明天' : `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`
})))
const day = computed(() => dates.value[selectedDay.value] || dates.value[0])
const stores = computed(() => calendar.value.stores.map(store => ({ ...store, openings: store.days?.[selectedDay.value] || [] })))
const available = computed(() => stores.value.reduce((sum, store) => sum + store.openings.length, 0))
async function load() {
  loading.value = true
  error.value = ''
  try { calendar.value = await getOpenings(); selectedDay.value = Math.min(selectedDay.value, Math.max(calendar.value.dates.length - 1, 0)) }
  catch (reason) { error.value = reason?.message || '可预约时段加载失败' }
  finally { loading.value = false }
}
function choose(store, slot) {
  if (serviceId.value) router.push({ path: `/service/${encodeURIComponent(serviceId.value)}`, query: { store: store.id, slot: slot.id, date: day.value.date } })
  else router.push({ path: '/service', query: { store: store.id, slot: slot.id, date: day.value.date } })
}
onMounted(load)
</script>

<template>
  <main class="openings page-pad" :aria-busy="loading">
    <header class="openings__head">
      <div><p class="openings__eyebrow">FIND YOUR TIME</p><h1 class="font-display">按时间找门店</h1><p>先看哪家店有空，再选择适合毛孩子的服务。</p></div>
      <button type="button" class="button-secondary openings__back" @click="router.push('/service')"><IconSvg name="arrow-left" :size="15" /> 选服务</button>
    </header>
    <div v-if="loading" class="openings__days" aria-label="正在加载可预约时段"><SkeletonBlock v-for="n in 7" :key="n" variant="text" /></div>
    <EmptyState v-else-if="error" icon="calendar" title="暂时无法查询门店余量" :description="error" action-label="重新加载" @action="load" />
    <template v-else>
      <nav class="openings__days hide-scroll" aria-label="选择日期"><button v-for="(item, index) in dates" :key="item.date" type="button" :aria-pressed="selectedDay === index" :class="{ active: selectedDay === index }" @click="selectedDay = index"><strong>{{ item.label }}</strong><small>{{ item.date }}</small></button></nav>
      <div class="openings__summary" role="status"><IconSvg name="clock" :size="17" /> {{ day?.date }} · {{ available ? `有 ${available} 个可选时段` : '当天已约满' }}</div>
      <div v-if="stores.length" class="openings__stores"><section v-for="store in stores" :key="store.id" class="openings__store surface-card"><header><div class="openings__pin"><IconSvg name="location" :size="19" /></div><div><h2>{{ store.name }}</h2><p>{{ store.address }}</p></div></header><div v-if="store.openings.length" class="openings__slots"><button v-for="slot in store.openings" :key="slot.id" type="button" @click="choose(store, slot)" :aria-label="`${store.name} ${day.date} ${slot.label}，余 ${slot.remaining} 位`"><strong>{{ slot.start }}</strong><small>余 {{ slot.remaining }} 位</small></button></div><p v-else class="openings__empty">当天没有空闲时段</p></section></div>
      <EmptyState v-else icon="location" title="暂无营业门店" description="请稍后再来看看。" />
    </template>
  </main>
</template>

<style scoped>
.openings { display: grid; gap: 18px; padding-top: calc(var(--safe-top) + 24px); padding-bottom: 40px; max-width: 980px; }
.openings__head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
.openings__head h1 { margin: 4px 0 7px; color: var(--color-primary-deep); font-size: clamp(30px, 5vw, 46px); }
.openings__head p { margin: 0; color: var(--color-text-soft); }.openings__eyebrow { color: var(--color-primary); font-size: 11px; font-weight: 800; letter-spacing: .16em; }
.openings__back { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }.openings__days { display: flex; gap: 8px; overflow-x: auto; padding: 3px 0 5px; }
.openings__days button { min-width: 80px; padding: 12px 10px; border: 1px solid var(--color-border); border-radius: 15px; background: var(--color-surface); color: var(--color-text-soft); text-align: left; }.openings__days button.active { border-color: var(--color-primary); background: var(--color-primary); color: white; box-shadow: 0 4px 12px #194b3a33; }.openings__days strong, .openings__days small { display: block; }.openings__days small { margin-top: 4px; font-size: 11px; }
.openings__summary { display: flex; align-items: center; gap: 7px; color: var(--color-primary-deep); font-size: 14px; font-weight: 700; }.openings__stores { display: grid; gap: 14px; }.openings__store { padding: 18px; }.openings__store header { display: flex; gap: 12px; align-items: flex-start; }.openings__store h2 { margin: 1px 0 5px; font-size: 18px; }.openings__store header p { margin: 0; color: var(--color-text-soft); font-size: 13px; }.openings__pin { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 12px; background: var(--color-primary-tint); color: var(--color-primary); }
.openings__slots { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 17px; }.openings__slots button { min-width: 86px; padding: 10px 12px; border: 1px solid #c6ddd4; border-radius: 12px; background: #f5fbf8; color: var(--color-primary-deep); text-align: left; transition: transform .18s ease, background .18s ease; }.openings__slots button:hover { transform: translateY(-2px); background: var(--color-primary-tint); }.openings__slots strong, .openings__slots small { display: block; }.openings__slots small { margin-top: 3px; font-size: 11px; color: var(--color-text-soft); }.openings__empty { margin: 16px 0 0; color: var(--color-text-soft); font-size: 13px; }
@media (max-width: 560px) { .openings { padding-inline: 16px; }.openings__head { flex-direction: column; }.openings__back { align-self: flex-start; }.openings__store { padding: 15px; } }
</style>
