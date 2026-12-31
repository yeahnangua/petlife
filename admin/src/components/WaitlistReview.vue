<script setup>
import { onBeforeUnmount, shallowRef } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'

const pending = shallowRef(null)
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

onBeforeUnmount(() => {
  disposed = true
  decide(false)
})
defineExpose({ ask })
</script>

<template>
  <ConfirmDialog v-if="pending" open :title="pending.title" confirm-label="确认变更"
    :danger="pending.impact.ending > 0 || pending.impact.shortened > 0"
    @cancel="decide(false)" @confirm="decide(true)">
    <p>{{ pending.impact.item }} · {{ pending.impact.change }}</p>
    <dl class="counts">
      <div><dt>排队中</dt><dd>{{ pending.impact.waiting }} 条</dd></div>
      <div><dt>已保留</dt><dd>{{ pending.impact.held }} 席</dd></div>
    </dl>
    <p v-if="pending.impact.ending" class="warning">将结束 {{ pending.impact.ending }} 条候补，顾客需要重新登记。</p>
    <p v-if="pending.impact.shortened" class="warning">有 {{ pending.impact.shortened }} 个名额的保留期限会提前至新开场时间。</p>
    <p v-if="pending.impact.customers">确认后将向 {{ pending.impact.customers }} 位顾客发送站内消息。</p>
    <p v-else>当前已无候补，确认后仍会应用这次变更。</p>
  </ConfirmDialog>
</template>

<style scoped>
.counts { display: grid; grid-template-columns: 1fr 1fr; margin: 16px 0; padding: 12px 0; border-radius: 14px; background: #eef5eb; color: #30543f; }
.counts div + div { border-left: 1px solid #cadcc9; }
.counts dd { margin: 0; font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
.warning { color: #973d26; font-weight: 600; margin-bottom: 8px; }
</style>
