<script setup>
import { computed, ref } from 'vue'
import { dayLabel, dayOffset, kinds, repeatLabel } from '@/lib/care'
import { newCheckoutId } from '@/lib/checkout'
import { careCalendar } from '@/lib/bookingCalendar'
import BottomSheet from './BottomSheet.vue'
import IconSvg from './IconSvg.vue'

const props = defineProps({
  item: { type: Object, required: true },
  today: { type: String, required: true },
  pets: { type: Array, required: true },
  busy: Boolean,
  error: String,
  conflict: Boolean
})
const emit = defineEmits(['close', 'save', 'refresh', 'remove'])
const draft = ref({
  id: props.item.id, revision: props.item.revision, request_id: newCheckoutId(),
  title: props.item.title || '', kind: props.item.kind || 'other', due_on: props.item.due_on,
  pet_id: props.item.pet_id, every_days: props.item.every_days || 0,
  order_item_id: props.item.order_item_id || null
})
const options = [0, 1, 7, 30]
const custom = ref(!options.includes(draft.value.every_days))
const pet = computed(() => props.pets.find(p => p.id === draft.value.pet_id))
const minDate = computed(() => props.item.due_on < props.today ? props.item.due_on : props.today)
const exported = computed(() => props.item.id && careCalendar(props.item, pet.value?.name))
const valid = computed(() => draft.value.title.trim() && draft.value.due_on && pet.value &&
  Number.isInteger(draft.value.every_days) && draft.value.every_days >= (custom.value ? 1 : 0) && draft.value.every_days <= 365)
function choose(kind) {
  const d = draft.value
  if (!d.title || d.title === kinds[d.kind].suggestion) d.title = kinds[kind].suggestion
  d.kind = kind
}
</script>

<template>
  <BottomSheet :open="true" :title="item.id ? '编辑计划' : '新建计划'" @close="!busy && emit('close')">
    <form class="editor" @submit.prevent="valid && !busy && !conflict && emit('save', draft)">
      <fieldset :disabled="busy || conflict">
        <legend>计划类型</legend>
        <div class="kinds">
          <button v-for="(value, kind) in kinds" :key="kind" type="button" :aria-pressed="draft.kind === kind" @click="choose(kind)">
            <IconSvg :name="value.icon" :size="22" />{{ value.label }}
          </button>
        </div>
        <label>计划名称<input v-model="draft.title" required placeholder="想给毛孩子安排什么？" maxlength="60" /></label>
        <div v-if="draft.kind === 'restock' && draft.order_item_id" class="source">
          <IconSvg name="box" :size="18" />
          <span>{{ item.product }}<small>{{ item.spec }}</small></span>
          <button type="button" @click="draft.order_item_id = null">解除关联</button>
        </div>
        <div class="pair">
          <label>宠物
            <select v-model="draft.pet_id" :disabled="!!item.id" required>
              <option v-for="p in pets" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select>
          </label>
          <label>计划日期<input v-model="draft.due_on" type="date" :min="minDate" :max="dayOffset(today, 3653)" required /></label>
        </div>
      </fieldset>
      <fieldset :disabled="busy || conflict">
        <legend>重复频率</legend>
        <div class="frequency">
          <button v-for="n in options" :key="n" type="button" :aria-pressed="!custom && draft.every_days === n"
            @click="custom = false; draft.every_days = n">{{ repeatLabel(n) }}</button>
          <button type="button" :aria-pressed="custom" @click="custom = true; draft.every_days ||= 14">自定义</button>
        </div>
        <label v-if="custom">间隔天数<input v-model.number="draft.every_days" type="number" inputmode="numeric" min="1" max="365" step="1" required /></label>
        <p v-if="draft.every_days > 0">每次完成后，按实际完成日往后排 {{ draft.every_days }} 天。</p>
        <p v-else>只安排一次，完成后将保留在当天的记录中。</p>
      </fieldset>
      <p v-if="error" role="alert" class="problem">{{ error }}</p>
      <button v-if="conflict" type="button" class="button-primary" @click="emit('refresh')">刷新日历</button>
      <button v-else class="button-primary" :disabled="!valid || busy">{{ busy ? '保存中…' : '保存计划' }}</button>
      <footer v-if="item.id && !conflict">
        <a :download="'PetLife-' + item.due_on + '.ics'" :href="'data:text/calendar;charset=utf-8,' + encodeURIComponent(exported)">
          <IconSvg name="calendar" :size="17" />导出{{ dayLabel(item.due_on) }}日程
        </a>
        <button type="button" :disabled="busy" @click="emit('remove', item)">删除计划</button>
      </footer>
    </form>
  </BottomSheet>
</template>

<style scoped>
.editor, fieldset, label { display: grid; gap: 14px; min-width: 0; grid-template-columns: minmax(0,1fr); }
.editor { padding: 3px; }
fieldset { margin: 0; border: none; padding: 0; }
legend, label { font-size: 14px; font-weight: 650; gap: 6px; }
legend { margin-bottom: 7px; padding: 0; }
input, select { width: 100%; min-width: 0; min-height: 45px; border: 1px solid var(--color-border); padding: 0 10px; background: white; border-radius: 12px; color: var(--color-text); font-size: 16px; font-weight: 500; }
input[type=date] { appearance: none; }
select { appearance: auto; }
.pair { display: grid; grid-template-columns: minmax(0,1fr) minmax(155px,1.15fr); gap: 10px; }
.kinds, .frequency { display: grid; grid-template-columns: repeat(5, minmax(0,1fr)); gap: 5px; }
fieldset button { font-size: 13px; border-radius: 12px; min-height: 40px; background: var(--color-bg-deep); display: grid; justify-items: center; align-content: center; gap: 5px; }
.kinds button { min-height: 68px; }
fieldset button[aria-pressed=true] { background: #ffe4ca; color: #893313; box-shadow: inset 0 0 0 1px #cc5e27; font-weight: 680; }
p, .source { font-size: 13px; color: var(--color-text-soft); line-height: 1.6; }
.source { padding: 4px 10px; background: var(--color-bg-deep); border-radius: 12px; }
.source span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.source small { display: block; font-size: 12px; }
footer, a, .source { display: flex; align-items: center; gap: 6px; }
footer { justify-content: space-between; }
footer a, footer button { min-height: 40px; font-weight: 600; font-size: 13px; }
footer button, .problem, .source button { color: var(--color-danger); }
@media (max-width: 380px) {
  .frequency button { font-size: 12px; }
  .pair { grid-template-columns: minmax(0, 1fr); }
}
</style>
