<script setup>
import { computed, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useInboxStore } from '@/stores/inbox'
import { countdown, offerSecondsLeft } from '@/lib/waitlist'
import IconSvg from './IconSvg.vue'

const auth = useAuthStore()
const inbox = useInboxStore()
const pending = computed(() => auth.user?.id && inbox.tasks?.returns)
const seats = computed(() => auth.user?.id && inbox.tasks?.seats)
const now = ref(Date.now())
const left = computed(() => offerSecondsLeft(seats.value?.deadline, now.value + inbox.clockOffset))
watch(() => seats.value?.deadline, (deadline, previous, cleanup) => {
  if (!deadline) return
  now.value = Date.now()
  const timer = window.setInterval(() => {
    now.value = Date.now()
    if (!left.value) {
      clearInterval(timer)
      if (!document.hidden && !inbox.active) inbox.refresh()
    }
  }, 1000)
  cleanup(() => clearInterval(timer))
}, { immediate: true })
</script>

<template>
  <nav v-if="left || pending" class="tasks" aria-label="需要你处理">
    <RouterLink v-if="left" class="task offer" :class="{ urgent: left <= 300 }" to="/waitlist">
      <i><IconSvg name="clock" :size="22" /></i>
      <span>
        <strong>候补名额已保留</strong>
        <small>{{ seats.count > 1 ? seats.count + ' 个名额，最早到期' : '请在倒计时结束前预约' }}</small>
      </span>
      <b role="timer" aria-label="剩余时间">{{ countdown(left) }}</b>
      <IconSvg name="arrow-right" :size="16" />
    </RouterLink>
    <RouterLink v-if="pending" class="task" :to="pending.count > 1 ? '/returns?filter=mine' : '/returns/' + pending.id">
      <i><IconSvg name="box" :size="22" /></i>
      <span>
        <strong>{{ pending.count }} 笔退货待交回</strong>
        <small>查看商家说明，登记寄回或到店信息</small>
      </span>
      <IconSvg name="arrow-right" :size="16" />
    </RouterLink>
  </nav>
</template>

<style scoped>
.tasks { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 10px; }
.task {
  display: flex; align-items: center; gap: clamp(8px, 1.1vw, 14px); padding: 14px 16px;
  border: 1px solid #bcd9ce; border-radius: 19px; color: #204d41; background: #ecf7ef;
}
.offer { background: #fff4d9; border-color: #efd18b; color: #714311; }
.urgent { background: #fff0e6; border-color: #efb095; color: #902e0e; }
.task:hover { border-color: currentColor; }
.task > svg, i { flex: none; }
i { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: #fff; }
span { display: grid; gap: 3px; flex: 1; min-width: 0; }
strong { font-size: 15px; line-height: 1.4; }
small { font-size: 13px; line-height: 1.5; }
b { font: 800 19px var(--font-display); font-variant-numeric: tabular-nums; }
@media (max-width: 370px) {
  .task { padding: 12px; }
  .offer i { display: none; }
}
</style>
