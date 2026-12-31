<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getPriceTargets, setPriceTarget, getInbox, getWatches, readMessages, setWatch } from '@/api/inbox'
import { useInboxStore } from '@/stores/inbox'
import { catalogImage } from '@/lib/catalogImage'
import { formatStoreTime } from '@/lib/storeTime'
import { waitlistLink } from '@/lib/waitlist'
import EmptyState from '@/components/EmptyState.vue'
import IconSvg from '@/components/IconSvg.vue'

const inbox = useInboxStore()
const route = useRoute()
const router = useRouter()
const choices = { all: '全部', unread: '未读', watches: '到货提醒', prices: '降价提醒' }
const labels = {
  'order.readyForPickup': '备货完成，凭自提码到店取货',
  'order.pendingReceipt': '订单已发货', 'order.completed': '订单已完成', 'order.cancelled': '订单已取消',
  'booking.pendingService': '到店时间已更改', 'booking.completed': '服务已完成', 'booking.cancelled': '预约已取消',
  'waitlist.closed': '商家调整安排，候补已结束', 'waitlist.time': '候补开场时间有调整',
  'return.approved': '退货申请已通过，请查看交回方式',
  'return.rejected': '退货申请未通过，请查看商家说明',
  'return.received': '商家已验收退货，请查看处理结果',
  'product.price': '关注的商品已到目标价',
  'coupon.issued': '商家送你一张优惠券', 'product.restock': '等候的商品已到货'
}
const waitlistTitles = {
  offered: '候补名额已保留，请尽快确认',
  booked: '候补已转为预约',
  expired: '候补名额已过期',
  cancelled: '已放弃候补名额'
}
const icons = { order: 'order', booking: 'calendar', waitlist: 'clock', product: 'box', support: 'chat', coupon: 'coupon', return: 'box' }
const filter = computed(() => ['unread', 'watches', 'prices'].includes(route.query.filter) ? route.query.filter : 'all')
const prices = computed(() => filter.value === 'prices')
const watches = computed(() => prices.value || filter.value === 'watches')
const items = ref([])
const busy = ref(false)
const error = ref('')
const before = ref(null)
const through = ref(0)
let current = 0

function present(row) {
  const [type, kind, action] = row.event.split('.')
  const id = encodeURIComponent(row.source)
  const paths = {
    product: '/product/' + id, coupon: '/coupons', order: '/orders/' + id, booking: '/bookings/' + id,
    support: '/support/' + kind + '/' + id, waitlist: waitlistLink(row.source), return: '/returns/' + id
  }
  let title = labels[row.event]
  if (type === 'support') title = action === 'close' ? '商家已结束咨询' : '商家回复了你的咨询'
  if (type === 'waitlist' && !title) {
    title = row.close_reason ? '保留名额已结束' : waitlistTitles[row.waitlist_status] || '候补名额通知'
  }
  return { ...row, title, type, icon: icons[type], path: paths[type], time: formatStoreTime(row.created_at).slice(0, 16) }
}

async function load(append = false) {
  const run = ++current
  busy.value = true
  error.value = ''
  try {
    if (watches.value) {
      const result = await (prices.value ? getPriceTargets() : getWatches())
      if (run === current) items.value = result.list
      return
    }
    const result = await getInbox({ filter: filter.value, before: append ? before.value : null })
    if (run !== current) return
    inbox.update(result.unread, result.care_due, result.tasks)
    // New messages can arrive while paging. Keep the read boundary from the first page.
    if (!append) through.value = result.latest
    before.value = result.before
    items.value = [...(append ? items.value : []), ...result.list.map(present)]
  } catch (reason) {
    if (run === current) error.value = reason.message
  } finally {
    if (run === current) busy.value = false
  }
}

async function mark(row) {
  if (busy.value) return
  const run = ++current
  busy.value = true
  error.value = ''
  try {
    if (!row?.read_at) {
      const result = await readMessages(row ? { id: row.id } : { through: through.value })
      if (run !== current) return
      inbox.update(result.unread, result.care_due, result.tasks)
    }
    if (row) await router.push(row.path)
    else await load()
  } catch (reason) {
    if (run === current) error.value = reason.message
  } finally {
    if (run === current) busy.value = false
  }
}

async function cancel(id) {
  if (busy.value) return
  const run = ++current
  busy.value = true
  error.value = ''
  try {
    await (prices.value ? setPriceTarget(id, null) : setWatch(id, false))
    if (run === current) items.value = items.value.filter(item => item.id !== id)
  } catch (reason) {
    if (run === current) error.value = reason.message
  } finally {
    if (run === current) busy.value = false
  }
}

watch(filter, () => {
  before.value = null
  through.value = 0
  items.value = []
  load()
}, { immediate: true })
onBeforeUnmount(() => current++)
</script>

<template>
  <div class="inbox page-pad">
    <header>
      <div>
        <h2>{{ prices ? '等待降价' : watches ? '等待补货' : '我的消息' }}</h2>
        <span v-if="!watches" role="status">{{ inbox.unread ? inbox.unread + ' 条未读' : '暂无未读消息' }}</span>
      </div>
      <button type="button" :disabled="busy" @click="load()">刷新</button>
      <button v-if="!watches && through" type="button" :disabled="busy" @click="mark()">全部已读</button>
    </header>
    <nav aria-label="筛选站内消息">
      <router-link v-for="(title, key) in choices" :key="key" :aria-current="filter === key ? 'page' : undefined"
        :to="{ path: '/inbox', query: key === 'all' ? {} : { filter: key } }" replace>{{ title }}</router-link>
    </nav>
    <p v-if="error" class="error" role="alert">{{ error }} <button type="button" @click="load()">重新加载</button></p>
    <p v-if="prices" class="hint">达到目标价且有货时，系统会提醒一次。点商品可修改目标价。</p>
    <p v-else-if="watches" class="hint">补货时会收到一条站内消息。提醒不会预留库存，可随时取消。</p>
    <section v-if="items.length" :aria-busy="busy" class="messages">
      <template v-if="watches">
        <article v-for="item in items" :key="item.id">
          <img :src="catalogImage(item.cover_url)" alt="" width="56" height="56" />
          <router-link v-if="prices && item.visible" :to="{ name: 'product-detail', params: { id: item.id }, query: { watch: 'price' } }">
            {{ item.title }}
            <small>现价 ¥{{ item.amount }} · 目标 ¥{{ item.target }}{{ item.available ? '' : ' · 缺货' }}</small>
          </router-link>
          <router-link v-else-if="item.visible" :to="'/product/' + encodeURIComponent(item.id)">{{ item.title }}</router-link>
          <span v-else>{{ item.title }} · 已下架</span>
          <button type="button" :disabled="busy" @click="cancel(item.id)">取消提醒</button>
        </article>
      </template>
      <template v-else>
        <button type="button" v-for="item in items" :key="item.id" class="message" :data-type="item.type"
          :class="{ unread: !item.read_at }" :disabled="busy" @click="mark(item)">
          <span class="symbol"><IconSvg :name="item.icon" :size="21" /></span>
          <span class="body">
            <strong><span v-if="!item.read_at" class="dot" aria-label="未读" role="img" />{{ item.title }}</strong>
            <span>{{ item.summary }}</span>
            <time>{{ item.time }}</time>
          </span>
          <IconSvg name="arrow-right" :size="15" />
        </button>
      </template>
    </section>
    <EmptyState v-else-if="!error && !busy" icon="bell"
      :title="prices ? '还没有设置目标价' : watches ? '还没有关注缺货商品' : filter === 'unread' ? '消息都读完了' : '还没有收到消息'"
      :description="prices ? '从商品详情页打开「价格记录与降价提醒」。' : watches ? '在售罄商品的详情页点「到货提醒我」。' : '订单进度、预约变更和商家回复会出现在这里。'" />
    <p v-if="busy" role="status">正在更新…</p>
    <button v-else-if="before" type="button" class="more" @click="load(true)">加载更多消息</button>
  </div>
</template>

<style scoped>
.inbox { margin: 18px auto 54px; max-width: 740px; }
header, header > div, nav { display: flex; align-items: center; gap: 12px; }
header { flex-wrap: wrap; }
header > div { margin-right: auto; align-items: baseline; flex-wrap: wrap; gap: 6px; }
h2 { font-size: clamp(20px, 4vw, 27px); }
header span, time, .hint, p { color: var(--color-text-soft); font-size: 13px; }
button:not(.message) { color: var(--color-primary); font-size: 14px; font-weight: 600; min-height: 42px; }
nav { flex-wrap: wrap; padding: 18px 0; gap: 6px; }
nav a { font-weight: 600; font-size: 14px; padding: 9px 16px; border-radius: 24px; background: var(--color-bg-deep); }
nav a[aria-current] { color: white; background: var(--color-primary-deep); }
.hint, .error { padding: 13px; margin-bottom: 14px; border-radius: 15px; background: var(--color-primary-tint); }
.error { color: var(--color-danger); }
.messages { border-radius: 22px; border: 1px solid var(--color-border); background: white; overflow: hidden; }
.message, article { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 14px; width: 100%; padding: 19px 16px; text-align: left; overflow-wrap: anywhere; }
.message + .message, article + article { border-top: 1px solid var(--color-divider); }
.message { color: var(--color-text-soft); font-size: 14px; }
.message:focus-visible { outline-offset: -4px; }
.unread { background: var(--color-surface-soft); }
.message:hover { background: var(--color-bg-deep); }
.body { display: grid; gap: 4px; }
strong { color: var(--color-text); font-size: 16px; }
.dot { display: inline-block; background: var(--color-primary); width: 7px; height: 7px; border-radius: 50%; margin: 0 7px 2px 0; }
.symbol { width: 44px; height: 44px; display: grid; place-items: center; background: var(--color-primary-soft); color: var(--color-primary); border-radius: 16px; }
[data-type=booking] .symbol, [data-type=product] .symbol { color: var(--color-success); background: var(--color-success-soft); }
[data-type=support] .symbol { color: var(--color-info); background: var(--color-info-soft); }
[data-type=coupon] .symbol { color: var(--color-warning); background: var(--color-warning-soft); }
article small { display: block; margin-top: 5px; color: var(--color-primary); }
@media (max-width: 450px) { nav a { font-size: 13px; padding-inline: 9px; } article { gap: 8px; padding-inline: 10px; } }
article img { object-fit: cover; border-radius: 14px; }
article a { font-weight: 600; }
.more { display: block; margin: 14px auto; }
</style>
