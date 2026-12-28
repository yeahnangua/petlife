<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/EmptyState.vue'
import IconSvg from '@/components/IconSvg.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { getOpenings } from '@/api/public'
import { openingDays, periods } from '@/lib/openings'

const route = useRoute()
const router = useRouter()
const loading = ref(true)
const error = ref('')
const calendar = ref(null)
const serviceId = computed(() => typeof route.query.service === 'string' ? route.query.service : '')
const branch = computed(() => calendar.value?.stores.find(store => store.id === route.query.branch)?.id || '')
const period = computed(() => periods.find(item => item.id === route.query.period)?.id || '')
const days = computed(() => openingDays(calendar.value, branch.value, period.value))
const day = computed(() => days.value.find(item => item.date === route.query.date) || days.value[0])
const next = computed(() => days.value.find(item => item.date > day.value?.date && item.seats))
const back = computed(() => serviceId.value
  ? { name: 'service-detail', params: { id: serviceId.value } }
  : { path: '/service', query: serviceFilters() })
let request

function serviceFilters() {
  const options = {}
  for (const key of ['pet', 'q', 'category', 'minutes', 'sort']) {
    if (typeof route.query[key] === 'string' && route.query[key]) options[key] = route.query[key]
  }
  return options
}
function change(query) {
  router.replace({ path: '/openings', query: { ...route.query, ...query } })
}
async function load() {
  request?.abort()
  const task = request = new AbortController()
  loading.value = true
  error.value = ''
  try {
    const data = await getOpenings(task.signal)
    if (!task.signal.aborted) {
      calendar.value = data
      if (!data.dates.includes(route.query.date)) {
        const first = days.value.find(day => day.seats)
        if (first && first.date !== data.dates[0]) change({ date: first.date })
      }
    }
  } catch (e) {
    if (!task.signal.aborted) error.value = e.message || '可预约时段加载失败'
  } finally {
    if (!task.signal.aborted) loading.value = false
  }
}
function choose(store, slot) {
  const query = { store: store.id, slot: slot.id, date: day.value.date, start: slot.start }
  if (serviceId.value) router.push({ name: 'service-detail', params: { id: serviceId.value }, query })
  else router.push({ path: '/service', query: { ...serviceFilters(), ...query } })
}
function resume() {
  if (!document.hidden) load()
}
onMounted(() => {
  load()
  document.addEventListener('visibilitychange', resume)
})
onBeforeUnmount(() => {
  request?.abort()
  document.removeEventListener('visibilitychange', resume)
})
</script>

<template>
  <section class="openings page-pad" :aria-busy="loading">
    <header class="openings__head">
      <div>
        <h1>按时间找门店</h1>
        <p>查看未来 7 天的空位，时间均为北京时间。</p>
      </div>
      <RouterLink class="back" :to="back">
        <IconSvg name="back" :size="15" />{{ serviceId ? '返回服务' : '选服务' }}
      </RouterLink>
    </header>
    <div v-if="loading && !calendar" class="openings__days" aria-label="正在加载可预约时段">
      <SkeletonBlock v-for="n in 7" :key="n" variant="text" />
    </div>
    <EmptyState v-else-if="error" icon="calendar" title="暂时无法查询门店余量" :description="error" action-label="重新加载" @action="load" />
    <template v-else-if="day && calendar.stores.length">
      <p v-if="route.query.branch && !branch" role="status">原门店现已不可选，已展示所有营业门店。</p>
      <div class="planner">
        <div class="filters">
          <label>
            <IconSvg name="location" :size="17" />
            <select aria-label="筛选门店" :value="branch" @change="change({ branch: $event.target.value || undefined })">
              <option value="">全部门店</option>
              <option v-for="store in calendar.stores" :key="store.id" :value="store.id">{{ store.name }}</option>
            </select>
          </label>
          <div role="group" aria-label="到店时间">
            <button v-for="item in periods" :key="item.id" type="button" :aria-pressed="item.id === period"
              @click="change({ period: item.id || undefined })">{{ item.label }}</button>
          </div>
        </div>
        <nav class="openings__days" aria-label="选择日期">
          <button v-for="item in days" :key="item.date" type="button" :aria-pressed="item === day"
            :aria-description="item.date"
            :class="{ active: item === day }" @click="change({ date: item.date })">
            <span>{{ item.weekday }}</span>
            <strong>{{ item.label }}</strong>
            <time :datetime="item.date">{{ item.date }}</time>
            <b>{{ item.seats ? '余 ' + item.seats : '无空位' }}</b>
          </button>
        </nav>
      </div>
      <div class="openings__summary">
        <div>
          <h2>{{ day.date.slice(5).replace('-', ' 月 ') }} 日 <span>· {{ day.weekday }}</span></h2>
          <p role="status">{{ day.slots ? day.slots + ' 个时段，剩余 ' + day.seats + ' 个名额' : '所选条件下暂无空位' }}</p>
        </div>
        <button type="button" :disabled="loading" @click="load">{{ loading ? '刷新中…' : '刷新余量' }}</button>
      </div>
      <div v-if="!day.slots" class="suggestions">
        <button v-if="next" type="button" @click="change({ date: next.date })">
          看下一个可约日 · {{ next.label }} <IconSvg name="arrow-right" :size="16" />
        </button>
        <button v-if="branch || period" type="button" @click="change({ branch: undefined, period: undefined })">清除门店和时段筛选</button>
        <p v-else-if="!next">暂时没有更晚的空位，请换一天或稍后再来。</p>
      </div>
      <div class="openings__stores">
        <section v-for="store in day.stores" :key="store.id" class="openings__store surface-card">
          <header>
            <div class="pin"><IconSvg name="location" :size="20" /></div>
            <div><h3>{{ store.name }}</h3><p>{{ store.address }}</p></div>
          </header>
          <div v-if="store.openings.length" class="openings__slots">
            <button v-for="slot in store.openings" :key="slot.id" type="button" :disabled="loading"
              @click="choose(store, slot)" :aria-description="store.name + ' ' + day.date">
              <strong>{{ slot.start }}</strong><small>余 {{ slot.remaining }} 位</small>
            </button>
          </div>
          <p v-else class="empty">该店此时段暂无空位</p>
        </section>
      </div>
      <p class="note">选好时段后还需提交预约。空位以提交时为准。</p>
    </template>
    <EmptyState v-else icon="location" title="暂无营业门店" description="请稍后再来看看。" action-label="重新查询" @action="load" />
  </section>
</template>

<style scoped>
.openings { display: grid; gap: 20px; padding-block: 16px 44px; max-width: 1190px; margin: auto; grid-template-columns: minmax(0, 1fr); }
.openings__head, .openings__summary, .filters, .filters label, [role=group], .back, .openings__store header,
.suggestions, .suggestions button { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.openings__head, .openings__summary, .filters { justify-content: space-between; }
h1 { font-size: clamp(27px, 3.3vw, 40px); letter-spacing: -.04em; }
h2 { font-size: 21px; }
h2 span { color: var(--color-text-soft); font-weight: 500; font-size: 16px; }
p { font-size: 14px; color: var(--color-text-soft); }
.back, .openings__summary button, .suggestions button { min-height: 40px; border-radius: 28px; padding: 9px 16px;
  color: var(--color-primary); font-weight: 650; font-size: 14px; background: var(--color-primary-tint); }
.planner { display: grid; gap: 20px; grid-template-columns: minmax(0, 1fr); border-radius: 26px; padding: clamp(16px, 2.6vw, 30px); background: #214a40; color: white; }
.filters label { max-width: 100%; flex-wrap: nowrap; }
.filters select { background: #214a40; color: white; font-size: 16px; font-weight: 650; min-height: 38px; min-width: 0; }
.planner :focus-visible { outline-color: #ffdf8a; }
[role=group] { gap: 3px; background: #133b31; border-radius: 30px; padding: 4px; }
[role=group] button { border-radius: 30px; font-size: 14px; min-height: 36px; padding: 5px 19px; }
[role=group] [aria-pressed=true] { background: white; color: #214a40; font-weight: 700; }
.openings__days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: clamp(4px, 1vw, 12px); }
.openings__days button { background: #ffffff0d; border-radius: 16px; padding: 14px 0; display: grid; justify-items: center; gap: 4px; font-size: 13px; }
.openings__days button:hover { background: #ffffff24; }
.openings__days strong { font-size: clamp(15px, 2vw, 23px); }
.openings__days time { font-size: 12px; }
.openings__days b { font-size: 12px; margin-top: 4px; color: #c1eddb; }
.openings__days .active, .openings__days .active:hover { background: #ffdc99; color: #443116; }
.active b { color: #553911; }
.openings__stores { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 400px), 1fr)); gap: 16px; }
.openings__store { padding: clamp(16px, 2vw, 24px); border-radius: 22px; }
.openings__store header { align-items: flex-start; flex-wrap: nowrap; }
.pin { width: 42px; height: 42px; border-radius: 15px; flex: none; display: grid; place-items: center; color: #85401f; background: #ffe2c6; }
.openings__store h3 { font-size: 18px; margin-bottom: 3px; }
.openings__slots { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 96px), 1fr)); gap: 9px; margin-top: 18px; }
.openings__slots button { padding: 12px; background: #ebf5ee; color: #19523f; border-radius: 14px; }
.openings__slots button:hover { background: #cee9d7; }
.openings__slots strong { font: 800 20px var(--font-display); }
.openings__slots small { display: block; margin-top: 3px; font-size: 12px; }
.suggestions button:first-child { background: var(--color-primary-deep); color: white; }
.empty { margin-top: 18px; }
.note { text-align: center; }
@media (max-width: 760px) {
  .planner { gap: 14px; padding: 12px; border-radius: 20px; }
  [role=group] { width: 100%; }
  [role=group] button { flex: 1; padding-inline: 4px; }
  .openings__days time { display: none; }
  .openings__days button { padding: 10px 0; border-radius: 11px; font-size: 12px; }
  .openings__days strong { font-size: clamp(12px, 3.3vw, 16px); }
  .openings__days b { font-size: 11px; }
  .openings__slots { grid-template-columns: repeat(auto-fit, minmax(min(100%, 75px), 1fr)); }
  .openings__slots button { padding: 11px 4px; }
  .back { padding: 6px 12px; min-height: 34px; }
}
@media (max-width: 375px) {
  .planner { padding: 10px 6px; }
  .openings__days { gap: 2px; }
}
</style>
