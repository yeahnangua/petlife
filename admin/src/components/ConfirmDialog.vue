<script setup>
import { onBeforeUnmount, ref, useId, watch } from 'vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, required: true },
  desc: { type: String, default: '' },
  confirmLabel: { type: String, default: '确认' },
  danger: { type: Boolean, default: false }
})
defineEmits(['confirm', 'cancel'])

const dialog = ref(null)
const descriptionId = useId()
onBeforeUnmount(() => {
  if (dialog.value?.open) dialog.value.close()
})
watch([dialog, () => props.open], ([element, open]) => {
  if (!element) return
  if (open && !element.open) element.showModal()
  if (!open && element.open) element.close()
}, { flush: 'post' })
</script>

<template>
  <dialog ref="dialog" class="confirm__card" role="alertdialog" :aria-label="title"
    :aria-describedby="desc || $slots.default ? descriptionId : undefined"
    @cancel.prevent="$emit('cancel')" @click.self="$emit('cancel')">
    <div class="confirm__body">
      <h3 class="confirm__title font-display">{{ title }}</h3>
      <div v-if="desc || $slots.default" :id="descriptionId" class="confirm__desc">
        <slot>{{ desc }}</slot>
      </div>
      <div class="confirm__actions">
        <button type="button" class="confirm__cancel" autofocus @click="$emit('cancel')">返回</button>
        <button type="button" class="confirm__ok" :class="{ 'confirm__ok--danger': danger }"
          @click="$emit('confirm')">{{ confirmLabel }}</button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.confirm__card {
  border: 0;
  margin: auto;
  padding: 0;
  width: min(calc(100% - 40px), 360px);
  border-radius: 22px;
  background: white;
  color: var(--color-text);
  box-shadow: var(--shadow-lg);
  text-align: center;
}
.confirm__card::backdrop { background: rgba(22, 30, 23, .46); }
.confirm__body { padding: 24px; }
.confirm__title { font-size: 19px; font-weight: 600; }
.confirm__desc { margin-top: 10px; font-size: 14px; color: var(--color-text-soft); line-height: 1.6; overflow-wrap: anywhere; }
.confirm__actions { display: flex; gap: 12px; margin-top: 22px; }
.confirm__actions button { flex: 1; min-height: 44px; border-radius: 24px; font-weight: 600; }
.confirm__cancel { border: 1px solid var(--color-border); background: white; color: inherit; }
.confirm__ok { border: 0; background: var(--color-primary-deep); color: white; }
.confirm__ok--danger { background: #ab4934; }
</style>
