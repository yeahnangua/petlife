<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { listMarkdowns, previewMarkdowns, publishMarkdowns } from '@/api/catalog'
import CatalogItemLabel from '@/components/CatalogItemLabel.vue'
import OperationPages from '@/components/OperationPages.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'

const catalog = ref(null)
const search = ref('')
const watched = ref(false)
const loading = ref(false)
const fetchingError = ref('')
const saving = ref(false)
const problem = ref('')
const notice = ref('')
const draft = ref(new Map())
const rows = computed(() => [...draft.value.values()])
const preview = ref(null)
const confirm = ref(false)
const tray = ref(null)
const top = ref(null)
const locked = computed(() => saving.value || !!preview.value)
const invalid = row => row.stale || !/^\d+$/.test(row.field) || +row.field < 1 || +row.field >= row.member_price
let controller
let keyword = ''

async function load(page = 1) {
  controller?.abort()
  const task = controller = new AbortController()
  fetchingError.value = ''
  loading.value = true
  try {
    const result = await listMarkdowns({ q: keyword, page, watched: Number(watched.value) }, task.signal)
    if (task.signal.aborted) return
    if (!result.list.length && page > 1) return load(Math.max(1, result.pagination.totalPages))
    catalog.value = result
    for (const row of result.list) {
      const previous = draft.value.get(row.id)
      if (previous && !previous.stale && previous.revision !== row.revision && !saving.value) {
        previous.stale = true
        preview.value = null
        confirm.value = false
        problem.value = '商品有变动，请移除标记项后重新核对。'
      }
    }
  } catch (error) {
    if (!task.signal.aborted) fetchingError.value = error.message
  } finally {
    if (!task.signal.aborted) loading.value = false
  }
}

function filter() {
  keyword = search.value.trim()
  load()
}
function jump(el) {
  el.focus({ preventScroll: true })
  el.scrollIntoView({ block: 'start' })
}
function add(row) {
  if (locked.value || draft.value.size >= 50 || draft.value.has(row.id)) return
  draft.value.set(row.id, { ...row, field: String(Math.floor(row.member_price * .9)) })
  notice.value = ''
}
function remove(id) {
  draft.value.delete(id)
  problem.value = ''
}
function apply(percent) {
  for (const row of rows.value) row.field = String(Math.floor(row.member_price * percent / 100))
}
async function submit(publish) {
  if (saving.value || !rows.value.length || rows.value.some(invalid) || publish !== !!preview.value) return
  saving.value = true
  problem.value = ''
  confirm.value = false
  const items = rows.value.map(row => ({ id: row.id, revision: row.revision, amount: +row.field }))
  try {
    if (!publish) {
      preview.value = await previewMarkdowns(items)
      await nextTick()
      jump(tray.value)
      return
    }
    const result = await publishMarkdowns(items)
    draft.value.clear()
    preview.value = null
    notice.value = '已调整 ' + result.list.length + ' 款会员价，已发送 ' + result.notifications + ' 条降价提醒。'
    jump(top.value)
    load(catalog.value?.pagination.page)
  } catch (error) {
    problem.value = error.message
    preview.value = null
    const row = draft.value.get(error.data?.id)
    if (row && error.code === 40901) {
      row.stale = true
      load(catalog.value?.pagination.page)
    }
  } finally {
    saving.value = false
  }
}
function warn(event) {
  if (rows.value.length) {
    event.preventDefault()
    event.returnValue = true
  }
}
onBeforeRouteLeave(to => to.name === 'login' || (!saving.value &&
  (!rows.value.length || window.confirm('调价清单尚未发布，离开后将清空。确认离开？'))))
onMounted(() => {
  load()
  window.addEventListener('beforeunload', warn)
})
onBeforeUnmount(() => {
  controller?.abort()
  window.removeEventListener('beforeunload', warn)
})
</script>

<template>
  <section class="markdowns">
    <header ref="top" tabindex="-1">
      <div><h2>批量降价</h2><p>选择有货商品，核对新会员价后统一发布。已提交订单的金额不变。</p></div>
      <button v-if="rows.length" class="tray-link" type="button" @click="jump(tray)">已选 {{ rows.length }} 款 · 去核对</button>
    </header>
    <p v-if="notice" class="catalog-notice" role="status">{{ notice }}</p>
    <div class="workspace">
      <section :aria-busy="loading" aria-label="可降价商品">
        <form @submit.prevent="filter">
          <input v-model="search" type="search" aria-label="搜索可降价商品" placeholder="名称、分类或编号" maxlength="100" />
          <button type="submit">搜索</button>
          <label><input v-model="watched" type="checkbox" @change="filter" /> 只看有人等降价</label>
        </form>
        <p v-if="loading" role="status">正在读取商品…</p>
        <p v-else-if="fetchingError" role="alert">{{ fetchingError }} <button @click="load()">重试</button></p>
        <template v-else-if="catalog">
          <p v-if="!catalog.list.length" class="empty">没有匹配的在售商品，请调整筛选条件。</p>
          <article v-for="row in catalog.list" :key="row.id" class="listing">
            <CatalogItemLabel :item="row" :note="row.category + ' · 库存 ' + row.stock" />
            <div class="amount"><b>¥{{ row.member_price }}</b><small>{{ row.waiting }} 人等降价</small></div>
            <button type="button" :disabled="locked || draft.has(row.id) || rows.length >= 50" @click="add(row)">
              {{ draft.has(row.id) ? '已加入' : '加入调价' }}
            </button>
          </article>
          <OperationPages v-if="catalog.pagination.totalPages > 1" :pages="catalog.pagination"
            @change="page => { load(page); jump(top) }" />
        </template>
      </section>
      <section ref="tray" tabindex="-1" class="draft" aria-label="调价清单">
        <div class="hero">
          <h3>{{ preview ? '发布前核对' : '调价清单' }} <span>{{ rows.length }} / 50</span></h3>
          <p v-if="preview" role="status">预计发送 <b>{{ preview.notifications }}</b> 条站内提醒</p>
          <p v-else>新会员价按原会员价的九折预填，向下取整。可逐件修改。</p>
        </div>
        <p v-if="!rows.length" class="empty">从商品列表加入商品，可跨页选择。发布前可以预览每款商品的提醒数。</p>
        <div v-else class="editor">
          <template v-if="preview">
            <article v-for="row in preview.list" :key="row.id">
              <strong>{{ row.title }}</strong>
              <div class="line"><b>¥{{ row.member_price }} → ¥{{ row.amount }}</b><span>{{ row.notifications }} 条提醒</span></div>
            </article>
            <p>发布后立即生效，实际提醒数按发布时的订阅计算。价格持续有效，直到再次修改。</p>
            <button class="button-primary" :disabled="saving" @click="confirm = true">发布新价格</button>
            <button :disabled="saving" @click="preview = null">返回修改</button>
          </template>
          <template v-else>
            <div class="presets">
              <button v-for="n in [95,90,80]" :key="n" :disabled="saving" @click="apply(n)">全部 {{ n / 10 }} 折</button>
            </div>
            <article v-for="row in rows" :key="row.id">
              <strong>{{ row.title }}</strong>
              <div class="line">
                <label>¥{{ row.member_price }} → ¥
                  <input v-model.trim="row.field" :aria-label="row.title + ' 新会员价'" inputmode="numeric" maxlength="16"
                    :disabled="saving || row.stale" :aria-invalid="!!invalid(row)" />
                </label>
                <button :disabled="saving" @click="remove(row.id)">移除</button>
              </div>
              <small v-if="invalid(row)" class="invalid">{{ row.stale ? '商品已变动，请移除后重新加入' : '请输入低于当前会员价的正整数' }}</small>
            </article>
            <p v-if="problem" role="alert">{{ problem }}</p>
            <button class="button-primary" :disabled="saving || rows.some(invalid)" @click="submit(false)">预览调价影响</button>
          </template>
        </div>
      </section>
    </div>
    <ConfirmDialog :open="confirm" title="立即发布新会员价？"
      :desc="'将修改 ' + rows.length + ' 款商品，符合条件的订阅用户会收到站内提醒。'"
      confirm-label="确认发布" @cancel="confirm = false" @confirm="submit(true)" />
  </section>
</template>

<style scoped>
.markdowns { display: grid; gap: 18px; grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; }
.workspace { display: grid; grid-template-columns: minmax(0, 1.65fr) minmax(310px, 1fr); align-items: start; gap: 22px; }
header, form, h3, .line, .presets, label { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; }
header, h3, .line { justify-content: space-between; }
p, small { color: #52665c; }
small { display: block; font-size: 12px; }
button, input:not([type=checkbox]) { min-height: 40px; border-radius: 12px; border: 1px solid #d6e2d9; padding: 7px 12px; background: white; }
button:not(:disabled):not(.button-primary):hover { background: #e5f2e8; }
form { padding-bottom: 16px; }
form input[type=search] { flex: 1; min-width: 130px; }
input[type=checkbox] { accent-color: #194b3a; width: 18px; height: 18px; }
.listing { display: grid; grid-template-columns: 1fr auto auto; gap: 12px; align-items: center; padding: 14px 0; border-top: 1px solid #e8eee7; }
.amount b { font-size: 18px; font-variant-numeric: tabular-nums; }
.listing button, .tray-link { background: #eaf4eb; color: #23563d; border: 0; font-weight: 600; }
.draft { background: #f4f6ef; border-radius: 20px; overflow: hidden; scroll-margin-top: 16px; }
.hero { padding: 20px; color: white; background: #174837; }
.hero p { color: #deeddf; margin-top: 8px; }
.hero span { font-size: 14px; color: #ffdc8d; }
.empty { padding: 22px; }
.editor { display: grid; gap: 12px; padding: 16px; }
.editor article { padding: 12px; background: white; border-radius: 14px; }
.line { margin-top: 8px; }
.line input { width: 82px; text-align: center; font-size: 16px; font-weight: 700; }
.line button { border: 0; color: #973d2d; padding: 5px; }
.presets button { flex: 1; padding-inline: 5px; font-size: 13px; }
.invalid, [role=alert] { color: #9a301d; }
@media (min-width: 1151px) {
  .draft { position: sticky; top: 20px; max-height: calc(100dvh - 48px); overflow-y: auto; }
}
@media (max-width: 1150px) {
  .workspace { grid-template-columns: minmax(0, 1fr); }
  .tray-link { position: fixed; right: 22px; bottom: 16px; z-index: 3; background: #194b3a; color: white; box-shadow: var(--shadow-lg); }
  .tray-link:not(:disabled):not(.button-primary):hover { background: #21583f; }
  .draft, header { scroll-margin-top: 146px; }
  .draft { margin-bottom: 58px; }
}
@media (max-width: 620px) {
  .listing { grid-template-columns: 1fr auto; }
  .listing .identity { grid-column: 1 / -1; }
  .editor { padding: 10px; }
}
</style>
