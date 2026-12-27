<script setup>
import { dayLabel, weekIndex } from '@/lib/care'
import IconSvg from './IconSvg.vue'
defineProps({ today: String, count: Number, late: Number, disabled: Boolean })
defineEmits(['add', 'today'])
</script>

<template>
  <section class="care-banner">
    <button type="button" class="today" title="查看今天的安排" @click="$emit('today')">
      <span><IconSvg name="calendar" :size="15" />{{ dayLabel(today) }} · 星期{{ '一二三四五六日'[weekIndex(today)] }}</span>
      <strong class="font-display">{{ count ? '有 ' + count + ' 件照护待办' : '今天没有待办啦' }}</strong>
      <small v-if="late">含 {{ late }} 件逾期计划</small>
    </button>
    <button type="button" class="button-primary" :disabled="disabled" @click="$emit('add')">
      <IconSvg name="plus" :size="16" :stroke="2.6" />新建计划
    </button>
    <svg viewBox="0 0 300 174" fill="none" aria-hidden="true" class="illustration">
      <ellipse cx="166" cy="159" rx="129" ry="12" fill="#F3AE53" opacity=".5"/>
      <g transform="rotate(8 207 85)">
        <path d="M130 26q0-14 14-14h111q14 0 14 14v107q0 14-14 14H144q-14 0-14-14z" fill="#c75925"/>
        <rect x="124" y="10" width="139" height="132" rx="13" fill="#fffdf6"/>
        <path d="M124 49V24q0-14 14-14h111q14 0 14 14v25z" fill="#F96937"/>
        <path d="M151 5v18m84-18v18" stroke="#462b23" stroke-width="9" stroke-linecap="round"/>
        <path d="M151 63h84m-84 23h84m-84 23h84" stroke="#f2d3b0" stroke-width="12" stroke-linecap="round" stroke-dasharray="1 27"/>
        <circle cx="207" cy="86" r="14" fill="#ff8e43"/>
        <path d="m201 86 4 4 8-9" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <path d="M200 109c28-9 41-2 56 16s23 7 28-2" stroke="#e58638" stroke-width="18" stroke-linecap="round"/>
      <path d="M195 88q40-6 54 32c14 35-13 39-51 39h-82c-23-33 29-67 79-71" fill="#fa9a3c"/>
      <path d="M198 91l3 17m16-13 1 12" stroke="#d76524" stroke-width="7" stroke-linecap="round"/>
      <ellipse cx="188" cy="140" rx="41" ry="19" fill="#fff1db"/>
      <path d="M65 92 61 63q0-10 9-6l31 14q15-3 37 1l28-15q9-4 9 5l-2 31q17 26 1 45-12 16-54 16-89-1-55-62" fill="#ffab50"/>
      <path d="m71 84-2-17 17 9zm94 0 2-17-17 9z" fill="#ec795d"/>
      <path d="m107 74 1 10m11-11v15m11-14-1 10" stroke="#db6929" stroke-width="5" stroke-linecap="round"/>
      <path d="M61 123q34 1 47-8 11-8 22 0 13 9 47 8-4 33-58 33-52 0-58-33" fill="#fff2db"/>
      <g stroke="#492e26" stroke-width="3.5" stroke-linecap="round">
        <path d="M80 108q8 10 16 0m45 0q8 10 16 0m-48 17q6 6 10-1 4 7 10 1m-10-1v-5"/>
        <path d="M70 119l-21-3m19 11-18 4m119-12 21-3m-19 11 18 4" stroke-width="2"/>
      </g>
      <path d="M114 117q0-3 5-3t5 3l-5 5z" fill="#743828"/>
      <path d="M71 138q19-2 21 12 2 11-19 11T52 152q0-12 19-14m93 0q19-2 21 12 2 11-19 11t-21-9q0-12 19-14" fill="#fff7e8"/>
      <path d="M64 153v6m10-6v6m83-6v6m10-6v6" stroke="#da935a" stroke-width="2.4" stroke-linecap="round"/>
      <path d="m30 62 3 10 10 3-10 3-3 10-3-10-10-3 10-3zM94 17l4 11 10 4-10 3-4 11-3-11-11-3 11-4z" fill="white"/>
      <path d="M55 38c-10-16-24-2-13 8l15 9 6-16c4-13-9-15-8-1" fill="#fc653d"/>
    </svg>
  </section>
</template>

<style scoped>
.care-banner { position: relative; isolation: isolate; overflow: hidden; padding: 18px; border-radius: 23px; background: linear-gradient(108deg,#ffeac8,#ffdd92); display: grid; justify-items: start; gap: 12px; }
.today { text-align: left; display: grid; gap: 5px; }
span { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; }
strong { font-size: clamp(20px, 4.5vw, 26px); line-height: 1.3; letter-spacing: -.03em; }
small { font-size: 13px; color: #90310c; }
.button-primary { padding: 0 14px; font-size: 13px; min-height: 39px; gap: 5px; }
.illustration { position: absolute; width: 53%; max-width: 275px; bottom: 5%; right: 0; z-index: -1; }
@media (min-width: 800px) {
  .care-banner { padding: 22px 25px; min-height: 184px; align-content: center; gap: 16px; }
  strong { font-size: clamp(21px,2.2vw,27px); }
  .illustration { width: 56%; bottom: 4%; }
  .button-primary { padding: 0 19px; min-height: 43px; font-size: 14px; }
}
@media (max-width: 370px) {
  .care-banner { padding: 15px; }
  .illustration { width: 50%; right: -2%; }
  strong { font-size: 18px; }
}
</style>
