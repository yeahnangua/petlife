<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { rescheduleBooking } from '@/api/user'
import EmptyState from '@/components/EmptyState.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import IconSvg from '@/components/IconSvg.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import WaitlistOpenings from '@/components/WaitlistOpenings.vue'
import WaitlistMove from '@/components/WaitlistMove.vue'
import { useToast } from '@/composables/useToast'
import {
  countdown, offerSecondsLeft, reschedulePayload, storeClock, waitlistBookingLink, waitlistEntryId, waitlistTime
} from '@/lib/waitlist'
import { formatStoreTime } from '@/lib/storeTime'
import { useWaitlistStore } from '@/stores/waitlist'

const router = useRouter()
const route = useRoute()
const page = ref(null)
const linkedId = computed(() => waitlistEntryId(route.query.entry))
const { success } = useToast()
const waitlist = useWaitlistStore()
const busy = ref(null)
const leaving = ref(null)
const moving = ref(null)
const expanded = ref(null)
const notice = ref('')
const checking = ref(true)
const now = ref(Date.now())
const reloadedFor = new Set()
let timer
let lastRefresh = 0
let alive = true
let located = false

const offered = computed(() => waitlist.list.filter(item => item.status === 'offered'))
const currentOffer = computed(() => offered.value.find(item => item.id === moving.value?.id))
const waiting = computed(() => waitlist.list.filter(item => item.status === 'waiting'))
const history = computed(() => waitlist.list.filter(item => !['offered', 'waiting'].includes(item.status)))
const historyPreviewSize = 8
const historyExpanded = ref(false)
const visibleHistory = computed(() => historyExpanded.value ? history.value : history.value.slice(0, historyPreviewSize))
const empty = computed(() => waitlist.loaded && !waitlist.list.length)
const linkedEntry = computed(() => linkedId.value && waitlist.list.find(item => String(item.id) === linkedId.value))

function linkTarget(entry) {
  if (entry.id === linkedEntry.value?.id) return { 'aria-current': 'true', tabindex: -1 }
}

function offerLeft(entry) {
  return offerSecondsLeft(entry.expires_at, now.value + waitlist.clockOffset)
}
function recordTime(utc) {
  return formatStoreTime(utc).slice(0, 16)
}
async function load() {
  lastRefresh = Date.now()
  const id = linkedId.value
  await waitlist.fetch('all', id)
  if (!alive || id !== linkedId.value || waitlist.loading) return
  now.value = Date.now()
  checking.value = false
  // Locate the linked record once. Background refreshes should leave keyboard focus alone.
  if (located || !linkedEntry.value || waitlist.error) return
  located = true
  if (history.value.indexOf(linkedEntry.value) >= historyPreviewSize) historyExpanded.value = true
  await nextTick()
  const target = page.value?.querySelector('[aria-current="true"]')
  target?.focus({ preventScroll: true })
  target?.scrollIntoView?.({ block: 'center' })
}
watch(linkedId, () => {
  if (route.path !== '/waitlist') return
  located = false
  notice.value = ''
  checking.value = true
  historyExpanded.value = false
  load()
})
async function move(visit) {
  const entry = moving.value
  if (busy.value || !entry || !offerLeft(entry)) return
  busy.value = entry.id
  notice.value = ''
  const slot = { id: entry.time_slot_id, label: entry.slot_label, start: entry.start_time }
  const payload = reschedulePayload(visit, entry.booking_date, slot, entry.id)
  try {
    const { booking } = await rescheduleBooking(visit.id, payload)
    if (!alive) return
    moving.value = null
    success('已改期至 ' + booking.scheduled_at)
    await router.push('/bookings/' + booking.id)
  } catch (error) {
    if (!alive) return
    moving.value = null
    notice.value = [404, 409].includes(error.status)
      ? '预约或候补名额已变化，请核对最新信息后再试。'
      : '暂时无法确认改期结果，请查看候补记录和原预约。'
    await load()
  } finally {
    busy.value = null
  }
}
async function leave(entry) {
  leaving.value = null
  if (busy.value || !entry) return
  busy.value = entry.id
  notice.value = ''
  try {
    await waitlist.leave(entry.id, entry.status)
    notice.value = entry.status === 'offered' ? '已放弃保留的名额' : '已取消候补'
  } catch (error) {
    notice.value = error?.message || '操作失败，请稍后再试'
    if (error.status === 409) await load()
  } finally {
    busy.value = null
  }
}
function tick() {
  now.value = Date.now()
  if (document.hidden || waitlist.loading || busy.value) return
  if ((waiting.value.length || offered.value.length) && now.value - lastRefresh >= 30000) return load()
  const due = offered.value.filter(item => offerLeft(item) === 0 && !reloadedFor.has(item.id))
  if (!due.length) return
  for (const item of due) reloadedFor.add(item.id)
  if (alive) load()
}
function resume() {
  if (!document.hidden) {
    now.value = Date.now()
    load()
  }
}
onMounted(() => {
  load()
  timer = setInterval(tick, 1000)
  document.addEventListener('visibilitychange', resume)
})
onBeforeUnmount(() => {
  alive = false
  clearInterval(timer)
  document.removeEventListener('visibilitychange', resume)
})
</script>

<template>
  <section ref="page" class="waitlist page-pad" :aria-busy="checking || waitlist.loading">
    <header class="waitlist__head">
      <h1>我的候补</h1>
      <button type="button" class="waitlist__refresh" :disabled="waitlist.loading" @click="load">
        {{ waitlist.loading ? '刷新中…' : '刷新' }}
      </button>
      <p>按登记顺序递补，名额最多保留 {{ waitlist.offerMinutes }} 分钟，最晚到开场前。请留意消息中心。</p>
    </header>
    <p v-if="notice" class="waitlist__notice" role="status">{{ notice }}</p>
    <p v-if="linkedId && !checking && !waitlist.error && !linkedEntry" class="waitlist__notice" role="status">
      找不到这条候补记录，请核对当前账号。
    </p>
    <p v-if="waitlist.error && waitlist.list.length" role="alert">刷新失败，当前显示上次的候补信息。请稍后重试。</p>
    <WaitlistMove v-if="moving" :entry="moving" :current="currentOffer" :seconds="offerLeft(moving)"
      :saving="Boolean(busy)" @close="moving = null" @confirm="move" />
    <ConfirmDialog v-if="leaving" open danger :title="leaving.status === 'offered' ? '确认放弃名额？' : '确认取消候补？'"
      :desc="leaving.store_name + ' · ' + waitlistTime(leaving) + '，退出后再次登记需要重新排队。'"
      confirm-label="确认退出" @cancel="leaving = null" @confirm="leave(leaving)" />

    <div v-if="checking || (waitlist.loading && !waitlist.loaded)" class="waitlist__loading" aria-label="正在加载候补">
      <SkeletonBlock v-for="n in 3" :key="n" variant="card" />
    </div>
    <EmptyState v-else-if="waitlist.error && !waitlist.list.length" icon="calendar" title="暂时无法获取候补信息"
      :description="waitlist.error" action-label="重新加载" @action="load" />
    <EmptyState v-else-if="empty" icon="calendar" title="还没有候补记录"
      description="在预约页选择已约满的时段，即可登记候补。" action-label="去预约服务" @action="router.push('/service')" />
    <template v-else>
      <section v-if="offered.length" class="waitlist__group" aria-labelledby="waitlist-offered">
        <header class="waitlist__group-head">
          <h2 id="waitlist-offered">为你保留的名额</h2>
          <span>{{ offered.length }} 个待确认</span>
        </header>
        <article v-for="entry in offered" :key="entry.id" v-bind="linkTarget(entry)" class="waitlist__card waitlist__card--offer">
          <div class="waitlist__card-top">
            <span class="waitlist__badge"><IconSvg name="clock" :size="13" :stroke="2" />候补成功</span>
            <span role="timer" class="waitlist__countdown" :aria-label="'剩余 ' + countdown(offerLeft(entry))">{{ countdown(offerLeft(entry)) }}</span>
          </div>
          <h3 class="waitlist__time">{{ waitlistTime(entry) }}</h3>
          <p v-if="entry.original_start_time" class="waitlist__change">登记时为 {{ entry.original_start_time }}，请核对新时间和保留期限。</p>
          <p class="waitlist__where"><IconSvg name="location" :size="14" />{{ entry.store_name }}</p>
          <p v-if="entry.service_title" class="waitlist__service">{{ entry.service_title }}</p>
          <p class="waitlist__deadline">
            {{ entry.paused ? '该时段已暂停接单，你的名额仍有效。' : '' }}请在 <time>{{ storeClock(entry.expires_at) }}</time> 前完成预约，逾期自动释放。
          </p>
          <div class="waitlist__actions">
            <template v-if="offerLeft(entry)">
              <button v-if="entry.reschedule_options?.length" class="button-primary" type="button"
                :disabled="Boolean(busy)" @click="moving = entry">改期已有预约</button>
              <RouterLink :class="entry.reschedule_options?.length ? 'waitlist__ghost' : 'button-primary'"
                :to="waitlistBookingLink(entry)">{{ entry.reschedule_options?.length ? '另约一次' : '去完成预约' }}</RouterLink>
            </template>
            <span v-else>名额已到期</span>
            <button type="button" class="waitlist__ghost" :disabled="Boolean(busy) || !offerLeft(entry)" @click="leaving = entry">
              {{ busy === entry.id ? '处理中…' : '放弃名额' }}
            </button>
          </div>
        </article>
      </section>

      <section v-if="waiting.length" class="waitlist__group waitlist__group--waiting" aria-labelledby="waitlist-waiting">
        <header class="waitlist__group-head">
          <h2 id="waitlist-waiting">候补中</h2>
          <span>{{ waiting.length }} 个时段</span>
        </header>
        <article v-for="entry in waiting" :key="entry.id" v-bind="linkTarget(entry)" class="waitlist__card waitlist__queue surface-card">
          <div class="waitlist__row">
            <div>
              <h3 class="waitlist__time">{{ waitlistTime(entry) }}</h3>
              <p v-if="entry.original_start_time" class="waitlist__change">登记时为 {{ entry.original_start_time }}，开场时间已调整。</p>
              <p class="waitlist__where"><IconSvg name="location" :size="14" />{{ entry.store_name }}</p>
              <p v-if="entry.service_title" class="waitlist__service">{{ entry.service_title }}</p>
              <p class="waitlist__joined">{{ recordTime(entry.created_at) }} 登记</p>
            </div>
            <span class="waitlist__rank">第 {{ entry.position }} 位</span>
          </div>
          <p v-if="entry.paused" class="waitlist__deadline">该时段已暂停接单，恢复后将按原顺序递补。</p>
          <div class="waitlist__actions waitlist__actions--quiet">
            <button v-if="entry.service_id" type="button" class="waitlist__toggle" :aria-expanded="expanded === entry.id"
              :aria-description="entry.store_name + ' · ' + waitlistTime(entry)"
              @click="expanded = expanded === entry.id ? null : entry.id">
              同店其他时段<IconSvg name="arrow-down" :size="16" />
            </button>
            <button type="button" class="waitlist__ghost" :disabled="Boolean(busy)" @click="leaving = entry">
              {{ busy === entry.id ? '处理中…' : '取消候补' }}
            </button>
          </div>
          <WaitlistOpenings v-if="expanded === entry.id" :entry="entry" />
        </article>
      </section>

      <section v-if="history.length" class="waitlist__group" aria-labelledby="waitlist-history">
        <header class="waitlist__group-head">
          <h2 id="waitlist-history">最近记录</h2>
          <button v-if="history.length > historyPreviewSize" type="button" class="waitlist__refresh"
            aria-controls="waitlist-records" :aria-expanded="historyExpanded" @click="historyExpanded = !historyExpanded">
            {{ historyExpanded ? '收起记录' : '展开 ' + history.length + ' 条记录' }}
          </button>
        </header>
        <ul id="waitlist-records" class="waitlist__history surface-card">
          <li v-for="entry in visibleHistory" :key="entry.id" v-bind="linkTarget(entry)">
            <span>
              <strong>原候补 {{ waitlistTime(entry) }}</strong>
              <small>{{ entry.store_name }}{{ entry.service_title ? ' · ' + entry.service_title : '' }}</small>
              <small v-if="entry.close_reason" class="waitlist__change">{{ entry.close_reason }}</small>
              <small v-if="entry.closed_at">{{ recordTime(entry.closed_at) }} 结束</small>
            </span>
            <RouterLink v-if="entry.status === 'booked' && entry.booking_id" :to="'/bookings/' + entry.booking_id">查看预约</RouterLink>
            <em v-else :class="'waitlist__state waitlist__state--' + entry.status">{{ entry.status_label }}</em>
          </li>
        </ul>
      </section>
    </template>
  </section>
</template>

<style scoped>
.waitlist { display: grid; gap: var(--space-5); padding-top: var(--space-2); padding-bottom: var(--space-6); }
.waitlist__head { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 6px 14px; }
.waitlist__head h1 { font-size: var(--text-3xl); letter-spacing: -0.03em; }
.waitlist__head p { grid-column: 1 / -1; color: var(--color-text-soft); font-size: var(--text-sm); line-height: 1.7; }
.waitlist__refresh { min-height: 40px; border-radius: 24px; padding: 8px 16px; background: var(--color-primary-tint); color: var(--color-primary-deep); font-size: var(--text-sm); font-weight: var(--weight-semibold); }
.waitlist__notice { padding: 10px 14px; border-radius: var(--radius-sm); background: var(--color-primary-tint); color: var(--color-primary-deep); font-size: var(--text-sm); }
.waitlist__loading, .waitlist__group { display: grid; gap: var(--space-3); }
.waitlist__group-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-3); }
.waitlist__group-head h2 { font-size: var(--text-lg); font-weight: var(--weight-semibold); }
.waitlist__group-head span { color: var(--color-text-mute); font-size: var(--text-xs); }
.waitlist__card { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-2); padding: var(--space-4); border-radius: var(--radius-lg); overflow-wrap: anywhere; }
.waitlist__card--offer { border: 1.5px solid #e7c27c; background: linear-gradient(160deg, #fff9ed, #fff1d8); }
.waitlist__card-top { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
.waitlist__badge { display: inline-flex; align-items: center; gap: 5px; font-size: var(--text-xs); font-weight: var(--weight-semibold); color: #7a4f12; }
.waitlist__countdown { font-family: var(--font-display); font-size: var(--text-xl); font-variant-numeric: tabular-nums; color: #6b4711; letter-spacing: 0.02em; }
.waitlist__time { font-size: var(--text-xl); font-weight: var(--weight-bold); font-variant-numeric: tabular-nums; }
.waitlist__where { display: inline-flex; align-items: center; gap: 5px; color: var(--color-text-soft); font-size: var(--text-sm); }
.waitlist__service { color: var(--color-text-mute); font-size: var(--text-xs); }
.waitlist__deadline { color: #6b4711; font-size: var(--text-sm); line-height: 1.6; }
.waitlist__deadline time { font-weight: var(--weight-bold); font-variant-numeric: tabular-nums; }
.waitlist__actions { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-top: var(--space-1); }
.waitlist__actions .button-primary { display: inline-flex; align-items: center; justify-content: center; min-height: 42px; padding: 9px 18px; border-radius: 24px; font-size: var(--text-sm); font-weight: var(--weight-semibold); text-decoration: none; }
.waitlist__actions--quiet { justify-content: space-between; border-top: 1px solid var(--color-border-soft); padding-top: 10px; }
.waitlist__toggle { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; color: var(--color-primary); font-size: var(--text-sm); font-weight: 650; }
.waitlist__toggle[aria-expanded="true"] :last-child { transform: rotate(180deg); }
.waitlist__queue .waitlist__row > div { display: grid; gap: 5px; min-width: 0; }
.waitlist__queue .waitlist__where svg { flex-shrink: 0; }
.waitlist__ghost { display: inline-flex; align-items: center; min-height: 38px; padding: 6px 14px; border-radius: 22px; border: 1px solid var(--color-border-soft); background: var(--color-surface); color: var(--color-text-soft); font-size: var(--text-sm); font-weight: var(--weight-semibold); text-decoration: none; }
.waitlist__row { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-3); }
.waitlist__rank { flex: none; padding: 7px 12px; border-radius: 20px; background: var(--color-primary-tint); color: var(--color-primary); font-size: var(--text-sm); font-weight: var(--weight-bold); white-space: nowrap; font-variant-numeric: tabular-nums; }
.waitlist__joined { color: var(--color-text-mute); font-size: var(--text-xs); font-variant-numeric: tabular-nums; }
.waitlist__history { margin: 0; padding: var(--space-2) var(--space-4); list-style: none; display: grid; border-radius: var(--radius-lg); }
.waitlist__history li { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: var(--space-3) 0; }
.waitlist__history li + li { border-top: 1px solid var(--color-border-soft); }
.waitlist [aria-current="true"] { outline: 2px solid var(--color-primary-deep); outline-offset: 3px; scroll-margin-top: 80px; }
.waitlist__history li[aria-current="true"] { margin: 5px -6px; padding-inline: 6px; border-radius: var(--radius-sm); background: var(--color-primary-tint); }
.waitlist__history span { display: grid; gap: 2px; min-width: 0; }
.waitlist__history strong { font-size: var(--text-sm); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.waitlist__history small { color: var(--color-text-mute); font-size: var(--text-xs); overflow-wrap: anywhere; }
.waitlist .waitlist__change { color: #884315; font-size: var(--text-sm); line-height: 1.5; }
.waitlist__history a { color: var(--color-primary-deep); font-size: var(--text-sm); font-weight: var(--weight-semibold); white-space: nowrap; }
.waitlist__state { font-style: normal; font-size: var(--text-xs); color: var(--color-text-mute); white-space: nowrap; }
.waitlist__state--booked { color: var(--color-primary-deep); }
@media (min-width: 760px) {
  .waitlist { max-width: 880px; margin-inline: auto; }
  .waitlist__group--waiting { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
  .waitlist__group-head, .waitlist__queue:only-of-type { grid-column: 1 / -1; }
  .waitlist__queue:only-of-type:has(.alternatives) { grid-template-columns: 1fr 1fr; column-gap: 28px; align-items: center; }
  .waitlist__queue:only-of-type .alternatives { grid-column: 2; grid-row: 1 / span 3; align-self: center; }
}
</style>
