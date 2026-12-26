<script setup>
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { getInventory, adjustInventory } from '@/api/catalog'
import { formatStoreTime } from '../../../src/lib/storeTime.js'
import ConfirmDialog from './ConfirmDialog.vue'

const props = defineProps({ id: { type: String, required: true } })
const emit = defineEmits(['close', 'changed'])
const labels = { receive: '补货入库', loss: '报损', count: '实物盘点', initial: '初始库存', edit: '编辑商品', sale: '订单扣减', cancel: '取消回补' }
const dialog = ref()
const product = ref(null)
const rows = ref([])
const more = ref(false)
const busy = ref(false)
const error = ref('')
const refreshRequired = ref(false)
const kind = ref('receive')
const quantity = ref('')
const note = ref('')
const confirmed = ref(false)
const message = ref('')
const balance = computed(() => {
  const n = quantity.value
  if (!product.value || !Number.isSafeInteger(n) || n < (kind.value === 'count' ? 0 : 1)) return null
  return kind.value === 'count' ? n : product.value.stock + (kind.value === 'loss' ? -n : n)
})
const valid = computed(() => balance.value !== null && Number.isSafeInteger(balance.value) && balance.value >= 0 &&
  balance.value !== product.value.stock && (kind.value === 'receive' || !!note.value.trim()))
const held = computed(() => product.value.stock > 0 && product.value.stock_status === 'soldOut')

function reset(data) {
  product.value = data.item
  rows.value = data.list
  more.value = data.more
  refreshRequired.value = false
  quantity.value = ''
  note.value = ''
}

async function load(older = false) {
  if (busy.value) return
  busy.value = true
  error.value = message.value = ''
  try {
    const data = await getInventory(props.id, older ? rows.value.at(-1).id : undefined)
    if (older) {
      rows.value.push(...data.list)
      more.value = data.more
      if (product.value.revision !== data.item.revision) {
        refreshRequired.value = true
        error.value = '库存有新变动，请重新载入后核对。'
      }
    } else {
      if (refreshRequired.value) emit('changed')
      reset(data)
    }
  } catch (err) {
    error.value = err.message
  } finally {
    busy.value = false
  }
}

async function save() {
  if (busy.value || !confirmed.value || !valid.value || refreshRequired.value) return
  confirmed.value = false
  error.value = message.value = ''
  busy.value = true
  try {
    const data = await adjustInventory(props.id, {
      kind: kind.value, quantity: quantity.value, note: note.value, revision: product.value.revision
    })
    reset(data)
    message.value = labels[kind.value] + '已记录，当前库存 ' + data.item.stock + ' 件'
    emit('changed')
  } catch (err) {
    refreshRequired.value = err.status !== 400
    error.value = err.status === 409 || err.status === 400 ? err.message : '暂时无法确认操作结果，请重新载入并核对流水。'
  } finally {
    busy.value = false
  }
}

function close() {
  if (!busy.value) emit('close')
}
onMounted(() => {
  dialog.value.showModal()
  load()
})
onBeforeUnmount(() => dialog.value?.close())
</script>

<template>
  <dialog ref="dialog" class="ledger" aria-labelledby="ledger-title" @cancel.prevent="close">
    <header>
      <h2 id="ledger-title">库存与流水</h2>
      <button type="button" autofocus :disabled="busy" @click="close">关闭</button>
    </header>
    <p v-if="error" role="alert">{{ error }}</p>
    <button v-if="refreshRequired || (!product && error)" type="button" :disabled="busy" @click="load()">重新载入库存</button>
    <p v-if="busy && !product" role="status">正在读取库存…</p>
    <template v-if="product">
      <section class="balance">
        <div><strong>{{ product.title }}</strong><small>{{ product.id }} · {{ product.status !== 'active' ? '已下架' : held ? '暂停销售' : product.stock ? '在售' : '已售罄' }}</small></div>
        <div><b>{{ product.stock }}</b> 件</div>
      </section>
      <p v-if="message" role="status">{{ message }}</p>
      <form @submit.prevent="valid && !busy && !refreshRequired && (confirmed = true)">
        <fieldset :disabled="busy || refreshRequired">
          <label>变动类型
            <select v-model="kind" @change="quantity = ''; message = ''">
              <option v-for="k in ['receive','loss','count']" :key="k" :value="k">{{ labels[k] }}</option>
            </select>
          </label>
          <label>{{ kind === 'count' ? '实盘总件数' : '变动件数' }}
            <input v-model="quantity" type="number" inputmode="numeric" required :min="kind === 'count' ? 0 : 1"
              :max="kind === 'loss' ? product.stock : undefined" placeholder="整数" @input="message = ''" />
          </label>
          <label class="wide">原因{{ kind === 'receive' ? '（选填）' : '（必填）' }}
            <input v-model="note" type="text" maxlength="120" :required="kind !== 'receive'" placeholder="例如批次号、破损原因或盘点说明" />
          </label>
          <small v-if="product.status !== 'active' || held" class="wide">调整库存后仍暂停销售。可在编辑商品时恢复。</small>
          <small v-else-if="product.waiting_count && balance > 0" class="wide">此次到货将通知 {{ product.waiting_count }} 位顾客。</small>
          <div class="wide submit">
            <output aria-live="polite">{{ balance === null ? '待填写件数' : balance < 0 ? '报损超过库存' : balance === product.stock ? '库存未变' : '调整后 ' + balance + ' 件' }}</output>
            <button type="submit" class="button-primary" :disabled="!valid">核对调整</button>
          </div>
        </fieldset>
      </form>
      <h3>库存变动记录</h3>
      <p v-if="!rows.length">暂无记录，从下一次库存变动开始显示。</p>
      <ol>
        <li v-for="row in rows" :key="row.id">
          <div>
            <strong>{{ labels[row.kind] }}</strong>
            <small>{{ formatStoreTime(row.created_at) }}</small>
            <router-link v-if="row.order_no" :to="{ path: '/orders', query: { number: row.order_no } }">{{ row.order_no }}</router-link>
            <p v-if="row.note">{{ row.note }}</p>
          </div>
          <div class="amount"><strong :class="{ negative: row.balance < row.previous }">{{ row.balance > row.previous ? '+' : '' }}{{ row.balance - row.previous }}</strong>
            <small>{{ row.previous }} → {{ row.balance }} 件</small></div>
        </li>
      </ol>
      <button v-if="more" type="button" :disabled="busy" @click="load(true)">查看更早的记录</button>
      <ConfirmDialog :open="confirmed" :title="'确认' + labels[kind] + '？'" :danger="balance < product.stock"
        :desc="product.title + '，从 ' + product.stock + ' 件调整为 ' + balance + ' 件。'" confirm-label="确认调整"
        @cancel="confirmed = false" @confirm="save" />
    </template>
  </dialog>
</template>

<style scoped>
.ledger { width: min(520px, calc(100% - 24px)); max-height: 90dvh; margin: auto; padding: clamp(14px, 4vw, 26px); border: 0; border-radius: 24px; color: #20392f; overflow-wrap: anywhere; overscroll-behavior: contain; }
.ledger::backdrop { background: #142d2466; }
header, .balance, .submit, li { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
header, form, .balance, [role] { margin-bottom: 16px; }
.balance { background: #edf4eb; padding: 14px; border-radius: 16px; }
.balance > div:last-child, .amount { flex-shrink: 0; text-align: right; }
b { font: 700 26px/1.2 system-ui; }
small { display: block; color: #52685d; font-size: 13px; }
fieldset { border: none; padding: 0; margin: 0; min-width: 0; display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 12px; }
.wide { grid-column: 1 / -1; }
input, select { width: 100%; margin-top: 4px; padding: 0 9px; min-height: 42px; border: 1px solid #bdcdc2; border-radius: 10px; background: white; font-size: 16px; }
button { min-height: 42px; border: 0; border-radius: 12px; background: #edf2ec; padding: 0 16px; }
ol { padding: 0; margin: 0; }
li { padding: 12px 0; border-top: 1px solid #e1e9df; }
li:first-child { margin-top: 10px; }
.amount strong, [role=status] { color: #176142; }
.amount .negative, [role=alert] { color: #913d25; }
[role] { margin-top: 10px; }
@media (max-width: 360px) { fieldset { grid-template-columns: minmax(0,1fr); } }
</style>
