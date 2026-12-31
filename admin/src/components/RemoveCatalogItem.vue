<script setup>
import { ref } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'

const props = defineProps({
  item: { type: Object, required: true },
  action: { type: Function, required: true },
  label: { type: String, required: true },
  description: String,
  disabled: Boolean
})

const open = ref(false)
async function remove() {
  open.value = false
  if (!props.disabled) await props.action(props.item.id, props.item.revision).catch(() => {}) // Displayed by the catalog store.
}
</script>

<template>
  <button class="destructive" type="button" :disabled="disabled" @click="open = true">{{ label }}</button>
  <ConfirmDialog v-if="open" open danger :title="'确定' + label + '？'"
    :desc="[item.title || item.name || item.label, description].filter(Boolean).join(' · ')" :confirm-label="label" @cancel="open = false" @confirm="remove" />
</template>
