<script setup>
import { computed } from 'vue'
import IconSvg from '@/components/IconSvg.vue'
import { withStoreWeek } from '../../../src/lib/storeTime.js'

const props = defineProps({ branches: { type: Array, required: true } })
const rows = computed(() => props.branches.map(branch => ({ ...branch, days: withStoreWeek(branch.days) })))
const peak = computed(() => rows.value.reduce((highest, branch) =>
  Math.max(highest, ...branch.days.map(day => day.waiting + day.held)), 1))
</script>

<template>
  <section class="demand" aria-labelledby="demand-title">
    <header>
      <h2 id="demand-title">未来七天候补</h2>
      <span>点日期查看当天安排</span>
    </header>
    <article v-for="branch in rows" :key="branch.id">
      <div class="branch">
        <h3>{{ branch.name }}</h3>
        <p><strong>排队 {{ branch.waiting }}</strong><strong>保留 {{ branch.held }}</strong></p>
      </div>
      <nav :aria-label="branch.name + ' 每日候补'">
        <RouterLink v-for="day in branch.days" :key="day.date"
          :to="{ path: '/schedule', query: { store: branch.id, date: day.date } }"
          :aria-description="day.date + '，排队 ' + day.waiting + '，保留 ' + day.held"
          :title="day.date + ' · 排队 ' + day.waiting + ' · 保留 ' + day.held">
          <span>{{ day.label }}</span>
          <div class="bar" aria-hidden="true">
            <i :style="{ width: day.waiting / peak * 100 + '%' }"></i>
            <i :style="{ width: day.held / peak * 100 + '%' }"></i>
          </div>
          <b>{{ day.waiting }} / {{ day.held }}</b>
        </RouterLink>
      </nav>
      <RouterLink class="week-link" :to="{ path: '/schedule', query: { mode: 'week', store: branch.id } }"
        :aria-description="branch.name">
        {{ branch.expandable ? '可按需加 ' + branch.expandable + ' 位' : '查看七天排班' }}
        <IconSvg name="arrow-right" :size="16" />
      </RouterLink>
    </article>
  </section>
</template>

<style scoped>
.demand { container-type: inline-size; background: white; border: var(--desk-border); border-radius: var(--desk-radius); padding: var(--desk-padding); }
header, p, strong, .week-link { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
header { justify-content: space-between; padding-bottom: 6px; }
h2 { font-size: 18px; }
header span, nav span { color: #53685a; font-size: 13px; }
article { display: grid; grid-template-columns: minmax(160px, 1fr) minmax(350px, 2fr) auto; align-items: center; gap: 16px; padding-top: 12px; }
article + article { border-top: 1px solid #e3eae4; margin-top: 12px; }
h3 { font-size: 15px; overflow-wrap: anywhere; }
p { margin-top: 6px; gap: 14px; }
strong { font-size: 13px; gap: 5px; }
strong::before { content: ''; width: 9px; height: 9px; border-radius: 3px; }
strong:first-child::before, i:first-child { background: #c9702d; }
strong:last-child::before, i:last-child { background: #257057; }
nav { display: grid; gap: 3px; grid-template-columns: repeat(7, minmax(0, 1fr)); }
a { text-decoration: none; border-radius: 12px; }
nav a { display: grid; align-content: start; gap: 6px; padding: 7px 3px; text-align: center; font-variant-numeric: tabular-nums; }
nav b { font-size: 12px; overflow-wrap: anywhere; }
.bar { display: flex; height: 6px; border-radius: 8px; overflow: hidden; background: #e9eeea; }
.week-link { justify-content: center; padding: 10px 14px; color: #164631; background: #e3f1e7; font-weight: 650; }
a:hover { background: #daeae0; }
@container (max-width: 700px) {
  article { grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
  nav { grid-row: 2; grid-column: 1 / -1; }
}
@container (max-width: 390px) {
  article { grid-template-columns: minmax(0, 1fr); }
  nav { gap: 2px; }
  nav a { padding-inline: 0; }
  nav span, nav b { font-size: 11px; }
}
</style>
