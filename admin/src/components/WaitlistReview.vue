<script setup>
import { computed, onBeforeUnmount, shallowRef } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'

const pending = shallowRef(null)
const impact = computed(() => pending.value?.impact)
const single = computed(() => impact.value?.sessions?.length === 1 ? impact.value.sessions[0] : null)
let disposed = false

function ask(title, impact) {
  if (disposed || pending.value) return false
  return new Promise(resolve => {
    pending.value = { title, impact, resolve }
  })
}

function decide(confirmed) {
  pending.value?.resolve(confirmed)
  pending.value = null
}

function sessionChanges(session) {
  const changes = []
  if (session.ending) changes.push('结束 ' + session.ending + ' 条')
  if (session.shortened) changes.push('缩短保留期 ' + session.shortened + ' 席')
  if (session.promoted) changes.push('递补 ' + session.promoted + ' 席')
  return changes.join(' · ')
}

function afterPromotion(after) {
  return '递补后排队 ' + after.waiting + ' 条，公开余量 ' + after.remaining + ' 席'
}

onBeforeUnmount(() => {
  disposed = true
  decide(false)
})
defineExpose({ ask })
</script>

<template>
  <ConfirmDialog v-if="pending" open :title="pending.title" confirm-label="确认变更"
    :danger="impact.ending > 0 || impact.shortened > 0"
    @cancel="decide(false)" @confirm="decide(true)">
    <p class="change">
      <template v-if="!impact.change.startsWith(impact.item + ' → ')">{{ impact.item }} · </template>{{ impact.change }}
    </p>
    <p v-if="single">{{ single.store_name }} · {{ single.booking_date }} {{ single.start_time }}</p>
    <dl v-if="impact.customers" class="counts">
      <div><dt>{{ impact.kind === 'service' ? '该服务排队' : '排队中' }}</dt><dd>{{ impact.waiting }} 条</dd></div>
      <div><dt>{{ impact.kind === 'service' ? '该服务已保留' : '已保留' }}</dt><dd>{{ impact.held }} 席</dd></div>
    </dl>
    <p v-if="impact.ending" class="warning">将结束 {{ impact.ending }} 条候补，顾客需要重新登记。</p>
    <p v-if="impact.shortened" class="warning">有 {{ impact.shortened }} 个名额的保留期限会提前至新开场时间。</p>
    <p v-if="impact.promoted" class="promoted">
      {{ impact.kind === 'service' ? '同场其他服务将递补' : '将按排队顺序递补' }} {{ impact.promoted }} 席
    </p>
    <p v-if="single?.after">{{ afterPromotion(single.after) }}</p>
    <details v-if="impact.sessions?.length > 1">
      <summary>查看 {{ impact.sessions.length }} 场明细</summary>
      <ul>
        <li v-for="session in impact.sessions" :key="session.store_id + '/' + session.booking_date + '/' + session.time_slot_id">
          <strong>{{ session.store_name }}</strong>
          <p>{{ session.booking_date }} {{ session.start_time }}</p>
          <p>排队 {{ session.waiting }} 条 · 已保留 {{ session.held }} 席</p>
          <p class="change">{{ sessionChanges(session) }}</p>
          <p v-if="session.after">{{ afterPromotion(session.after) }}</p>
        </li>
      </ul>
    </details>
    <p v-if="impact.customers" class="delivery">确认后将向 {{ impact.customers }} 位顾客发送站内消息。</p>
    <p v-else class="delivery">本次变更已无需通知顾客，确认后将保存设置。</p>
  </ConfirmDialog>
</template>

<style scoped>
.change { font-weight: 600; color: var(--color-text); }
.change:empty { display: none; }
.counts { display: grid; grid-template-columns: 1fr 1fr; margin: 16px 0; padding: 12px 0; border-radius: 14px; background: #eef5eb; color: #30543f; }
.counts div + div { border-left: 1px solid #cadcc9; }
.counts dd { margin: 0; font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
.warning { color: #973d26; font-weight: 600; margin-bottom: 8px; }
.promoted { color: #23523d; font-weight: 700; }
.delivery { margin-top: 8px; }
details { margin-top: 8px; text-align: left; border-block: 1px solid #d8e3d7; }
summary { cursor: pointer; color: #23523d; font-weight: 600; padding: 11px 2px; }
ul { margin: 0; padding: 0; list-style: none; font-variant-numeric: tabular-nums; }
li { padding: 10px 2px; border-top: 1px solid #e1e9df; }
strong { color: var(--color-text); }
</style>
