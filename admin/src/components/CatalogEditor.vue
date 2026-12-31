<script setup>
import { routerKey } from 'vue-router'
import { inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { vModal } from '@/utils/modal'
import ConfirmDialog from './ConfirmDialog.vue'

const props = defineProps({
  title: { type: String, required: true },
  kind: { type: String, required: true },
  dirty: Boolean,
  busy: Boolean,
  lockSave: Boolean,
  saveError: String,
  conflict: Boolean
})
const emit = defineEmits(['close', 'save', 'reload'])
const discard = ref(false)
const fields = ref(null)
const problem = ref('')
const message = ref(null)
watch(() => props.saveError, error => {
  if (error) {
    problem.value = ''
    message.value?.focus()
  }
}, { flush: 'post' })
function requestClose() {
  if (props.busy) return
  if (props.dirty) discard.value = true
  else emit('close')
}
function save() {
  if (props.busy || props.lockSave || props.conflict) return
  const invalid = [...fields.value.querySelectorAll('[required]')].find(input =>
    !input.value.trim() || !input.validity.valid ||
    (input.type === 'number' && !Number.isSafeInteger(Number(input.value))))
  if (invalid) {
    const label = invalid.closest('label')?.querySelector('span')?.textContent || '必填项'
    problem.value = invalid.type === 'number'
      ? `${label}须为不小于 ${invalid.min} 的整数。` : `请填写${label}。`
    invalid.focus()
    return
  }
  problem.value = ''
  emit('save')
}
function guard(event) {
  if (props.dirty || props.busy) {
    event.preventDefault()
    event.returnValue = true
  }
}
const router = inject(routerKey, null)
let allowNavigation
let removeGuard
function decide(confirmed) {
  discard.value = false
  const proceed = allowNavigation
  allowNavigation = null
  if (proceed) proceed(confirmed)
  else if (confirmed) emit('close')
}
onMounted(() => {
  window.addEventListener('beforeunload', guard)
  removeGuard = router?.beforeEach((to, from) => {
    if (to.path === from.path || to.path === '/login') return
    if (props.busy || discard.value) return false
    if (!props.dirty) return
    discard.value = true
    return new Promise(resolve => { allowNavigation = resolve })
  })
})
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', guard)
  removeGuard?.()
  allowNavigation?.(false)
})
</script>

<template>
  <dialog v-modal class="dialog-card" :aria-label="title" @cancel.prevent="requestClose" @click.self="requestClose">
    <section class="editor">
      <header class="dialog-card__header">
        <h3>{{ title }}</h3>
        <small v-if="dirty">未保存</small>
        <button type="button" class="dialog-card__close" :disabled="busy" @click="requestClose">关闭</button>
      </header>
      <fieldset ref="fields" class="fields" :disabled="busy" @input="problem = ''">
        <slot />
      </fieldset>
      <div class="actions">
        <div v-if="problem || saveError" ref="message" class="error" role="alert" tabindex="-1">
          {{ problem || saveError }}
          <button v-if="conflict" type="button" :disabled="busy" @click="$emit('reload')">
            {{ kind === '商品' ? '载入最新商品' : '重新载入' + kind }}
          </button>
        </div>
        <footer class="dialog-card__footer">
          <button type="button" :disabled="busy" @click="requestClose">取消</button>
          <button type="button" class="button-primary" :disabled="busy || lockSave || conflict" @click="save">
            {{ busy ? '处理中…' : '保存' + kind }}
          </button>
        </footer>
      </div>
    </section>
    <ConfirmDialog v-if="discard" :open="discard" :title="'放弃' + kind + '修改？'" desc="关闭后，本次未保存的内容将丢失。"
      danger confirm-label="放弃修改" @cancel="decide(false)" @confirm="decide(true)" />
  </dialog>
</template>

<style scoped>
:global(html:has(.dialog-card[open])) { overflow: hidden; }
.admin-layout__content dialog.dialog-card, dialog.dialog-card {
  --gutter: clamp(14px, 3vw, 26px);
  width: min(860px, 100% - 32px); max-width: none; padding: 0; margin: auto; border: 0;
  border-radius: var(--desk-radius); background: white; color: var(--desk-ink); overflow: hidden;
  max-height: none; box-shadow: 0 16px 80px #0b251f26;
}
dialog::backdrop { background: rgba(12,36,27,.55); }
.editor { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; max-height: calc(100dvh - 48px); }
header, footer { display: flex; gap: 12px; align-items: center; padding: 14px var(--gutter); }
header { border-bottom: 1px solid #dfe6dc; }
h3 { font-size: 19px; }
small { color: #77460c; background: #fff2d9; border-radius: 8px; padding: 3px 8px; }
header button { margin-left: auto; }
.actions { border-top: 1px solid #dfe6dc; max-height: 37dvh; overflow: auto; }
footer { justify-content: end; }
button, .fields :deep(.button-secondary) {
  min-height: 42px; border: 0; padding: 8px 16px; border-radius: var(--desk-control); font-weight: 600;
  color: #23523d; background: #e6eee6;
}
.button-primary { background: var(--desk-brand); color: white; min-width: 120px; }
.fields {
  display: grid; gap: 16px; border: 0; padding: var(--gutter); margin: 0; overflow: auto;
  grid-template-columns: repeat(2, minmax(0,1fr)); min-width: 0; min-height: 0;
  overscroll-behavior: contain; scroll-padding: 20px;
}
.fields :deep(label) { display: grid; gap: 6px; min-width: 0; font-weight: 550; }
.fields :deep(.dialog-card__full), .fields :deep(h4) { grid-column: 1/-1; min-width: 0; }
.fields :deep(h4) { font-size: 16px; margin-top: 8px; }
.fields :deep(h4:first-child) { margin-top: 0; }
.fields :deep(input:not([type=file])), .fields :deep(select), .fields :deep(textarea) {
  min-width: 0; width: 100%; border-radius: var(--desk-control); border: 1px solid #cddbd4; background: white;
  padding: 10px 12px; font-weight: 400; line-height: 1.55;
}
.fields :deep(textarea) { resize: vertical; }
.fields :deep(.ai-helper) { display: flex; align-items: center; gap: 12px; justify-content: space-between;
  flex-wrap: wrap; background: #f0f5ef; border-radius: 14px; padding: 14px; overflow-wrap: anywhere; }
.fields :deep(.ai-helper p) { color: #496350; font-size: 13px; }
.fields :deep(.ai-helper [role=alert]) { color: #913320; }
.fields :deep(.ai-helper button) { background: #d7e8d7; }
.error { overflow-wrap: anywhere; padding: 10px var(--gutter); color: #81311b; background: #fff1ea; }
.error button { background: #ffdfcc; color: inherit; }
@media(max-width: 620px) {
  .admin-layout__content dialog.dialog-card, dialog.dialog-card { width: 100%; border-radius: 0; }
  .editor { height: 100dvh; max-height: none; }
  .fields { grid-template-columns: minmax(0,1fr); font-size: 16px; }
  header, footer { padding-block: 10px; }
  footer { padding-bottom: max(10px, env(safe-area-inset-bottom)); }
  footer button { flex: 1; }
}
</style>
