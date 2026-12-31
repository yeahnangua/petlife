<script setup>
import { ref, watch } from 'vue'
import CatalogEditor from './CatalogEditor.vue'

const props = defineProps({
  modelValue: Boolean,
  initialValue: Object,
  submitting: Boolean,
  saveError: String,
  conflict: Boolean
})
const emit = defineEmits(['update:modelValue', 'submit', 'reload'])
const form = ref({})
const baseline = ref('')
const error = ref('')

watch([() => props.modelValue, () => props.initialValue], ([open, slot]) => {
  if (!open) return
  form.value = {
    label: slot?.label ?? '',
    start_time: slot?.start_time ?? '10:00',
    end_time: slot?.end_time ?? '11:00',
    capacity: slot?.capacity ?? 1,
    sort_order: slot?.sort_order ?? 0,
    is_enabled: slot?.is_enabled ?? true,
    revision: slot?.revision
  }
  baseline.value = JSON.stringify(form.value)
  error.value = ''
}, { immediate: true })

function submit() {
  if (form.value.end_time <= form.value.start_time) {
    error.value = '结束时间必须晚于开始时间。'
    return
  }
  error.value = ''
  emit('submit', { ...form.value })
}
</script>

<template>
  <CatalogEditor v-if="modelValue" kind="时段" :title="initialValue?.id ? '编辑时段' : '新增时段'"
    :busy="submitting" :save-error="error || saveError" :conflict="conflict"
    :dirty="JSON.stringify(form) !== baseline" @close="emit('update:modelValue', false)"
    @input="error = ''" @save="submit" @reload="emit('reload')">
    <label><span>时段标签</span><input v-model.trim="form.label" required /></label>
    <label><span>排序</span><input v-model.number="form.sort_order" type="number" min="0" required /></label>
    <label><span>开始时间</span><input v-model="form.start_time" type="time" required /></label>
    <label><span>结束时间</span><input v-model="form.end_time" type="time" required /></label>
    <label><span>默认容量</span><input v-model.number="form.capacity" type="number" min="1" required /></label>
    <label class="enabled"><input v-model="form.is_enabled" type="checkbox" />启用时段</label>
    <div class="impact dialog-card__full" role="status">
      <p v-if="initialValue?.is_enabled && !form.is_enabled" class="catalog-warning">
        停用后，各店该时段的排队和保留名额将立即结束。重新启用时，顾客需要重新登记候补。
      </p>
      <template v-else-if="form.is_enabled">
        <p>默认容量适用于各店。单独调整过名额的场次沿用门店日程。</p>
        <p v-if="form.capacity > initialValue?.capacity">扩容后将按登记顺序为候补顾客保留名额，并立即发送通知。</p>
        <p v-if="form.capacity < initialValue?.capacity">新容量需容纳每场已预约和候补保留的人数。</p>
        <p v-if="initialValue && form.start_time && form.start_time !== initialValue.start_time">
          改时会更新所有门店的候补时间。开场提前可能缩短保留期，已确认的预约沿用原时间。
        </p>
      </template>
    </div>
  </CatalogEditor>
</template>

<style scoped>
.impact { display: grid; gap: 6px; color: #395641; }
.impact:has(> p:not(.catalog-warning)) { background: #eef5eb; padding: 14px; border-radius: 12px; }
label.enabled { display: flex; align-items: center; gap: 10px; align-self: end; min-height: 44px; }
label.enabled input[type=checkbox] { width: 19px; height: 19px; padding: 0; accent-color: #194b3a; }
</style>
