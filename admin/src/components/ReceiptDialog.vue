<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { receiveStock } from '@/api/catalog'
import { validReceipt } from '@/utils/stockPlan'

const props = defineProps({ lines: { type: Array, required: true } })
const emit = defineEmits(['saved', 'close', 'remove', 'stale', 'refresh'])
const sheet = ref(null)
const busy = ref(false)
const error = ref('')
const warning = ref(null)
const note = ref('')
const counts = ref(new Map())
const verified = ref(false)
const rows = computed(() => props.lines.map(row => ({ ...row, quantity: counts.value.get(row.id) ?? '' })))
const total = computed(() => rows.value.reduce((sum, row) => sum + (validReceipt(row) ? row.quantity : 0), 0))
const valid = computed(() => rows.value.length && rows.value.every(row => !row.stale && validReceipt(row))
  && Number.isSafeInteger(total.value))

function fill() {
  for (const row of props.lines) if (!counts.value.get(row.id)) counts.value.set(row.id, row.quantity)
  verified.value = false
}
function close() {
  if (!busy.value) emit('close')
}

async function submit() {
  if (busy.value || !valid.value || !verified.value) return
  busy.value = true
  error.value = ''
  try {
    const lines = rows.value.map(({ id, revision, quantity }) => ({ id, revision, quantity }))
    const data = await receiveStock(lines, note.value.trim())
    emit('saved', data)
  } catch (err) {
    verified.value = false
    if (err.status === 400) {
      error.value = err.message
    } else {
      const conflict = err.status === 409 && err.data?.id
      emit('stale', conflict || null)
      error.value = conflict ? err.message + '。请移出标记项，再从列表添加。'
        : '暂未确认入库结果，请返回列表，检查每款商品的流水后再操作。'
      emit('refresh')
    }
    await nextTick()
    warning.value?.focus()
  } finally {
    busy.value = false
  }
}
onMounted(() => sheet.value.showModal())
onBeforeUnmount(() => sheet.value?.close())
</script>

<template>
  <dialog ref="sheet" aria-labelledby="receipt-title" @cancel.prevent="close">
    <form @submit.prevent="submit">
      <header>
        <h2 id="receipt-title">核对入库</h2>
        <button type="button" :disabled="busy" autofocus @click="close">返回清单</button>
      </header>
      <div class="body">
        <p>请按实收件数填写。入库会增加可售库存，并向已订阅的顾客发送到货提醒。</p>
        <p v-if="error" ref="warning" role="alert" tabindex="-1">{{ error }}</p>
        <button type="button" :disabled="busy" @click="fill">空白项按计划填入</button>
        <article v-for="(row,i) in rows" :key="row.id" :class="{ stale: row.stale }">
          <div>
            <strong>{{ row.title }}</strong>
            <small>{{ row.id }} · 现存 {{ row.stock }} · 计划 {{ lines[i].quantity }} 件</small>
            <small v-if="row.stale">需重新核对，移出后从列表重新添加</small>
            <small v-else-if="validReceipt(row)">入库后 {{ row.stock + row.quantity }} 件</small>
          </div>
          <label>实收
            <input type="number" :value="row.quantity" :aria-label="row.title + ' 实收件数'" min="1" required
              inputmode="numeric" :disabled="busy || row.stale" @input="counts.set(row.id, $event.target.valueAsNumber); verified = false" />
          </label>
          <button type="button" :disabled="busy" @click="verified = false; emit('remove', row.id)">移出</button>
        </article>
        <label>批次备注（选填）
          <input type="text" v-model="note" maxlength="120" :disabled="busy" placeholder="采购单号或到货批次" />
        </label>
      </div>
      <footer>
        <label><input v-model="verified" type="checkbox" :disabled="busy || !valid" /> 已核对实收数量</label>
        <button class="button-primary" :disabled="busy || !valid || !verified">
          {{ busy ? '入库中…' : valid ? '确认入库 ' + total + ' 件' : '确认入库' }}
        </button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
dialog { border: 0; padding: 0; border-radius: 22px; width: min(620px, calc(100% - 24px)); max-height: 92dvh; color: #213e31; }
dialog::backdrop { background: #15332cc2; }
form { display: grid; grid-template-rows: auto minmax(0,1fr) auto; max-height: 92dvh; }
header, footer, label { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
header, footer { padding: 14px 20px; justify-content: space-between; }
footer { background: #f2f6ee; }
.body { padding: 8px 20px 20px; overflow: auto; }
.body > button { margin-block: 12px; }
button { min-height: 40px; border: 0; border-radius: 12px; padding: 0 12px; background: #e7f0e7; font-weight: 600; }
input { min-height: 40px; border: 1px solid #97af9d; border-radius: 10px; padding: 6px 10px; min-width: 0; }
input[type=text] { flex: 1 1 180px; }
input[type=number] { width: 92px; }
input[type=checkbox] { accent-color: #194b3a; width: 18px; min-height: 18px; }
article { border-top: 1px solid #e1e7dc; display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 10px; padding-block: 13px; align-items: center; overflow-wrap: anywhere; }
small { display: block; font-size: 13px; margin-top: 4px; }
.stale, [role=alert] { background: #fff4eb; color: #8d3329; padding: 12px; }
@media(max-width: 490px) {
  article { grid-template-columns: 1fr auto; }
  article div { grid-column: 1 / -1; }
  header, footer { padding: 12px; }
  .body { padding: 6px 12px 14px; }
}
</style>
