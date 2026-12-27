<script setup>
import { computed } from 'vue'
import { dayLabel, kinds, repeatLabel } from '@/lib/care'
import IconSvg from './IconSvg.vue'

const props = defineProps({
  item: { type: Object, required: true },
  name: { type: String, required: true },
  today: { type: String, required: true },
  busy: Boolean
})
defineEmits(['edit', 'act', 'remove'])
const plan = computed(() => kinds[props.item.kind])
const due = computed(() => props.item.due_on <= props.today)
</script>

<template>
  <article :class="{ finished: item.done_on || item.status === 'completed' }" :aria-label="name + ' · ' + item.title">
    <span class="symbol" :class="item.kind">
      <IconSvg :name="item.done_on ? 'check' : plan?.icon || (item.kind === 'visit' ? 'service' : 'gift')" :size="22" />
    </span>
    <div class="entry">
      <h3>{{ item.title }}</h3>
      <p>{{ name }} <template v-if="item.done_on">· 已完成<span v-if="item.undoable && item.next"> · 下次 {{ dayLabel(item.next) }}</span></template>
        <template v-else-if="plan">· {{ repeatLabel(item.every_days) }}
          <strong v-if="item.due_on < today">· {{ dayLabel(item.due_on) }} 已逾期</strong>
        </template>
        <template v-else-if="item.kind === 'visit'">· {{ item.time }} · {{ item.status === 'completed' ? '已到店' : '待到店' }}<br />{{ item.store }}</template>
        <template v-else>· 生日快乐</template>
      </p>
      <small v-if="item.product">{{ item.spec || item.product }}</small>
    </div>
    <template v-if="item.done_on">
      <button v-if="item.undoable" :disabled="busy" @click="$emit('act', 'undo', item)">撤销</button>
      <button v-if="item.undoable && !item.next" class="delete" :disabled="busy" :aria-label="'删除计划 ' + item.title"
        @click="$emit('remove', item)"><IconSvg name="trash" :size="16" /></button>
    </template>
    <template v-else-if="plan">
      <button v-if="due" class="complete" :disabled="busy" :aria-label="'完成 ' + item.title"
        @click="$emit('act', 'complete', item)"><IconSvg name="check" :size="15" :stroke="2.4" />完成</button>
      <div class="options">
        <button :disabled="busy" @click="$emit('edit', item)">编辑</button>
        <button v-if="due" :disabled="busy" @click="$emit('act', 'postpone', item)">移至明天</button>
        <RouterLink v-if="item.kind === 'weigh' && due" :to="{ path: '/pets', query: { pet: item.pet_id, weight: '1' } }">记体重</RouterLink>
        <RouterLink v-else-if="item.product_id" :to="'/product/' + item.product_id">查看商品</RouterLink>
        <RouterLink v-else-if="item.kind === 'restock'" to="/products">去选购</RouterLink>
      </div>
    </template>
    <RouterLink v-else-if="item.kind === 'visit'" :to="'/bookings/' + item.id">看预约<IconSvg name="arrow-right" :size="13" /></RouterLink>
  </article>
</template>

<style scoped>
article { display: grid; gap: 2px 11px; align-items: center; grid-template-columns: 44px minmax(0, 1fr) auto auto; padding: 17px 0 8px; }
article:has(.options) .entry { grid-column: 2 / 4; }
article:not(:has(.options)) { padding-bottom: 17px; }
article + article { border-top: 1px solid var(--color-divider); }
.symbol { display: grid; place-items: center; border-radius: 16px; width: 44px; height: 44px; color: #884827; background: #fff0df; }
.symbol.weigh, .symbol.visit { color: #305574; background: #daeaf9; }
.symbol.play { color: #804f00; background: #fff0bd; }
.symbol.birthday, .symbol.restock { color: #874343; background: #ffe6e2; }
.finished .symbol { background: #e2f2e8; color: #256448; border-radius: 50%; }
.entry { overflow-wrap: anywhere; }
.entry:has(+ a) { grid-column: 2 / 4; }
h3 { font-size: 16px; line-height: 1.4; font-weight: 650; }
p, small { font-size: 13px; color: var(--color-text-soft); line-height: 1.6; margin-top: 3px; }
strong { color: var(--color-danger); font-weight: 550; }
.options { grid-column: 2 / -1; display: flex; align-items: center; gap: 2px 18px; flex-wrap: wrap; }
button, a { display: inline-flex; gap: 3px; align-items: center; justify-content: center; font-size: 13px; font-weight: 620; min-height: 36px; color: var(--color-text-soft); }
.complete { padding: 0 12px; background: #e0f1e4; color: #195936; border-radius: 28px; min-height: 38px; }
a { color: var(--color-primary); }
.delete { min-width: 34px; }
@media (hover:hover) {
  .complete:hover { color: white; background: var(--color-success); }
  button:not(.complete):hover, a:hover { color: var(--color-primary); text-decoration: underline; }
}
@media (min-width: 800px) {
  article { padding-top: 20px; gap: 3px 15px; }
  .complete { padding: 0 18px; min-height: 42px; }
  h3 { font-size: 18px; }
  p, button, a { font-size: 14px; }
}
@media (max-width: 380px) {
  article { grid-template-columns: 32px minmax(0,1fr) auto auto; gap: 2px 6px; }
  .symbol { width: 32px; height: 36px; border-radius: 11px; }
  .options { gap: 0 10px; }
  .complete { padding: 0 9px; }
}
</style>
