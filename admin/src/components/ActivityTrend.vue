<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { difference, money, sumPeriod } from '@/utils/activityReport'

const props = defineProps({
  rows: { type: Array, required: true },
  previous: Array,
  latest: String
})
defineEmits(['jump'])
const chart = ref()
const selected = ref('')
const amount = ref(false)
const totals = computed(() => sumPeriod(props.rows))
const last = computed(() => sumPeriod(props.previous))
const metrics = computed(() => amount.value ? ['orderAmount', 'bookingAmount'] : ['orders', 'bookings'])
const peak = computed(() => Math.max(1, ...props.rows.flatMap(row => metrics.value.map(key => row[key] || 0))))
const current = computed(() => props.rows.find(row => row.day === selected.value) || props.rows.at(-1))
const showDay = index => props.rows.length <= 7 || [0, 7, 14, 21, 29].includes(index)
const format = value => amount.value ? money(value) : (value || 0).toLocaleString('zh-CN') + ' 笔'
function label(day) {
  return day.day + '，订单 ' + format(day[metrics.value[0]]) + '，预约 ' + format(day[metrics.value[1]])
}
function move(event, index) {
  const last = props.rows.length - 1
  const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last }[event.key]
  if (target === undefined) return
  event.preventDefault()
  chart.value?.querySelectorAll('button')[Math.min(last, Math.max(0, target))]?.focus()
}
watch(() => props.rows, async rows => {
  if (!rows.some(row => row.day === selected.value)) {
    selected.value = (rows.findLast(day => day.orders || day.bookings) || rows.at(-1))?.day
  }
  await nextTick()
  const active = chart.value?.querySelector('[aria-pressed=true]')
  if (active) chart.value.scrollLeft = active.offsetLeft - (chart.value.clientWidth - active.offsetWidth) / 2
}, { immediate: true })
</script>

<template>
  <section class="trend panel" aria-label="经营趋势">
    <nav class="modes" aria-label="图表指标">
      <button v-for="[metric, title, key] in [[false, '新增笔数', 'count'], [true, '应付金额', 'amount']]" :key="key"
        :aria-pressed="amount === metric" @click="amount = metric">
        <span>{{ title }}</span>
        <strong>{{ metric ? money(totals[key]) : totals[key].toLocaleString('zh-CN') }}</strong>
        <small v-if="previous?.length">较上期 {{ difference(totals[key], last[key]) }}</small>
      </button>
    </nav>
    <div class="legend">
      <span><i />订单 <b>{{ format(totals[metrics[0]]) }}</b></span>
      <span><i />预约 <b>{{ format(totals[metrics[1]]) }}</b></span>
      <span v-if="totals.count" class="peak">单日最高 {{ format(peak) }}</span>
    </div>
    <div v-if="!totals.count" class="empty">
      <span>这段时间没有新增记录</span>
      <button v-if="latest" @click="$emit('jump', latest)">查看最近有记录的周期<small>{{ latest }}</small></button>
    </div>
    <div ref="chart" class="chart" :class="{ monthly: rows.length > 7, quiet: !totals.count }">
      <div class="days" role="group" aria-label="按日期查看详情">
        <button v-for="(day, index) in rows" :key="day.day" :aria-label="label(day)" :title="label(day)"
          :tabindex="day === current ? 0 : -1" :aria-pressed="day === current" @click="selected = day.day"
          @focus="selected = day.day" @keydown="move($event, index)">
          <span class="bars" aria-hidden="true">
            <i v-for="key in metrics" :key="key" :style="{ height: (day[key] || 0) / peak * 100 + '%' }" :class="{ value: day[key] }" />
          </span>
          <time :datetime="day.day">{{ showDay(index) ? day.day.slice(5).replace('-', '/') : '' }}</time>
        </button>
      </div>
    </div>
    <div class="day-detail" v-if="current" aria-live="polite">
      <header><strong>{{ current.day }}</strong><span>取消 {{ (current.cancelledOrders || 0) + (current.cancelledBookings || 0) }} 笔</span></header>
      <div class="details">
        <RouterLink v-for="[path, title, key, value] in [['orders','订单','orders','orderAmount'],['bookings','预约','bookings','bookingAmount']]"
          :key="key" :to="{ path: '/' + path, query: { created: current.day } }">
          <span>{{ title }} {{ current[key] }} 笔</span><strong>{{ money(current[value]) }}</strong>
          <span aria-hidden="true">→</span>
        </RouterLink>
      </div>
    </div>
    <dl>
      <div><dt>有效笔数</dt><dd>{{ totals.active }}</dd></div>
      <div><dt>其中自提</dt><dd>{{ totals.pickups }}</dd></div>
      <div><dt>优惠抵扣</dt><dd>{{ money(totals.discount) }}</dd></div>
      <div><dt>含配送费</dt><dd>{{ money(totals.shipping) }}</dd></div>
    </dl>
  </section>
</template>

<style scoped>
.trend { min-width: 0; container-type: inline-size; --product: #28664d; --booking: #e8a339; }
.modes { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px; }
button { padding: 0; border: 0; background: transparent; }
.modes button { display: grid; gap: 2px; text-align: left; background: #f6f8f7; border: 1px solid #edf0e9; border-radius: 11px; padding: 12px 16px; overflow-wrap: anywhere; }
.modes span { font-size: 14px; font-weight: 600; }
.modes strong { font-size: clamp(22px, 5.5cqi, 30px); line-height: 1.3; font-variant-numeric: tabular-nums; }
.modes small { color: #52655b; font-size: 12px; }
.modes button[aria-pressed=true] { border-color: #6f9b80; background: var(--desk-tint); }
.legend, .legend span, .empty, .day-detail header, .details a { display: flex; align-items: center; gap: 6px; }
.legend { gap: 10px 18px; margin: 18px 0 10px; font-size: 13px; flex-wrap: wrap; }
.legend i { display: block; width: 10px; height: 10px; border-radius: 4px; background: var(--product); }
.legend span:nth-child(2) i { background: var(--booking); }
.peak { margin-left: auto; font-size: 12px; color: #52655b; }
.empty { padding: 12px 14px; flex-wrap: wrap; justify-content: space-between; background: #f5f8f6; color: var(--desk-muted); border-radius: 13px; font-size: 13px; }
.empty button { font-weight: 650; text-decoration: underline; text-underline-offset: 3px; min-height: 36px; }
.empty small { display: inline-block; margin-left: 8px; font-size: 12px; }
.chart { position: relative; overflow: auto hidden; scrollbar-width: thin; --bar-height: 145px; }
.quiet { --bar-height: 0px; }
.days { padding: 5px 0 0; display: flex; }
.monthly .days { min-width: 750px; }
.days button { flex: 1 0 0; border-radius: 9px; min-width: 0; touch-action: manipulation; }
.days button:hover { background: #f5f6f1; }
.days [aria-pressed=true] { background: #e9f2e9; font-weight: 680; }
.days button:focus-visible { outline-offset: -3px; }
.bars { height: calc(var(--bar-height) + 8px); padding-top: 8px; display: flex; align-items: end; justify-content: center; gap: 4px;
  background: repeating-linear-gradient(to top,#e1e8df 0 1px,transparent 1px,transparent calc(var(--bar-height) / 4)); }
.quiet .bars { background: linear-gradient(to top,#e1e8df 0 1px,transparent 1px); }
.bars i { display: block; border-radius: 5px 5px 1px 1px; width: min(27%,20px); background: var(--product); }
.bars i + i { background: var(--booking); }
.bars i.value { min-height: 3px; }
time { display: block; font-size: 12px; min-height: 36px; line-height: 36px; white-space: nowrap; }
.monthly time { position: relative; left: 50%; width: max-content; transform: translateX(-50%); }
.monthly .days button:first-child time { left: 0; transform: none; }
.monthly .days button:last-child time { left: 100%; transform: translateX(-100%); }
.day-detail { padding: 12px 15px; margin-top: 12px; border-radius: 11px; background: var(--desk-canvas); }
.day-detail header { justify-content: space-between; font-size: 13px; color: #4a5d53; }
.details { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); margin-top: 6px; gap: 14px; }
.details a { color: #184d38; text-decoration: none; min-height: 36px; flex-wrap: wrap; overflow-wrap: anywhere; }
.details a + a { padding-left: 12px; border-left: 1px solid #d5e1d4; }
.details strong { margin-left: auto; }
.details a:hover { text-decoration: underline; }
dl { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); margin: 18px 0 0; gap: 8px; }
dt { color: #52655b; font-size: 13px; }
dd { margin: 3px 0 0; font-weight: 710; font-size: 16px; overflow-wrap: anywhere; }
@container (max-width: 490px) {
  .modes button { padding: 10px 12px; }
  .peak { display: none !important; }
  .legend { gap: 10px; font-size: 12px; }
  .legend span { gap: 4px; }
  .bars { gap: 2px; }
  .day-detail { padding: 11px; }
  .details a { display: grid; grid-template-columns: minmax(0,1fr) 18px; gap: 2px; font-size: 13px; }
  .details strong { margin: 0; grid-row: 2; }
  .details a span:last-child { grid-column: 2; grid-row: 1/3; }
  dl { gap: 12px; grid-template-columns: repeat(2,minmax(0,1fr)); }
}
@container (max-width: 310px) {
  time { font-size: 10px; }
}
@media (prefers-reduced-motion:no-preference) {
  .bars .value { transform-origin: bottom; animation: draw-bar 240ms var(--ease-out) 180ms backwards; }
  @keyframes draw-bar { from { transform: scaleY(.1); } }
}
</style>
