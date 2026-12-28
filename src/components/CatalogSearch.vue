<script setup>
import { computed, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getProducts } from '@/api/public'
import { adaptProduct } from '@/adapters/catalog'
import { useAuthStore } from '@/stores/auth'
import { readList, writeList } from '@/lib/localList'
import IconSvg from './IconSvg.vue'

const props = defineProps({ expanded: Boolean, filters: Object })
const query = defineModel({ type: String, default: '' })
const emit = defineEmits(['search'])
const router = useRouter()
const auth = useAuthStore()
const searchKey = computed(() => 'petlife:queries:' + (auth.user?.id || 'guest'))
const history = ref([])
watch(searchKey, key => { history.value = readList(key, 6) }, { immediate: true })
const listId = useId()
const input = ref(null)
const typing = ref(false)
const opened = ref(false)
const results = ref([])
const noMatch = ref(false)
const current = ref(-1)
const options = computed(() => query.value.trim() ? results.value : history.value.map(title => ({ title })))
const visible = computed(() => opened.value && options.value.length > 0)
const active = computed(() => visible.value && current.value >= 0 ? listId + '-' + current.value : undefined)

watch([query, opened, () => props.filters, typing], ([value, open, filters, composing], _, cleanup) => {
  results.value = []
  noMatch.value = false
  current.value = -1
  const keyword = value.trim()
  if (!open || !keyword || composing) return
  const controller = new AbortController()
  const timer = setTimeout(async () => {
    try {
      const data = await getProducts({ ...filters, keyword, suggest: '1', page: 1, pageSize: 5 }, { signal: controller.signal })
      if (controller.signal.aborted) return
      results.value = data.list.map(adaptProduct)
      noMatch.value = !results.value.length
    } catch {
      // A failed suggestion request never prevents a regular full search.
    }
  }, 180)
  cleanup(() => { clearTimeout(timer); controller.abort() })
})

function remember(term) {
  history.value = term ? [term, ...history.value.filter(item => item !== term)].slice(0, 6) : []
  writeList(searchKey.value, history.value)
}

function choose(option) {
  if (typing.value) return
  const term = option?.id ? query.value.trim() : (option?.title || query.value).trim()
  if (term) remember(term)
  opened.value = false
  input.value.blur()
  if (option?.id) router.push({ name: 'product-detail', params: { id: option.id } })
  else {
    query.value = term
    emit('search', term)
  }
}

function keydown(event) {
  if (event.isComposing || typing.value) return
  if (event.key === 'Escape' && opened.value) {
    event.preventDefault()
    opened.value = false
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    opened.value = true
    const n = options.value.length
    if (n) current.value = event.key === 'ArrowDown' ? (current.value + 1) % n : current.value <= 0 ? n - 1 : current.value - 1
    requestAnimationFrame(() => document.getElementById(active.value)?.scrollIntoView({ block: 'nearest' }))
  }
}

function shortcut(event) {
  if (event.key !== '/' || event.altKey || event.ctrlKey || event.metaKey || event.isComposing ||
    event.target.closest?.('input, textarea, select, [contenteditable], [role=dialog]') ||
    document.querySelector('dialog[open], [aria-modal=true]') || !input.value?.offsetWidth) return
  event.preventDefault()
  input.value.focus()
  input.value.select()
}

onMounted(() => document.addEventListener('keydown', shortcut))
onUnmounted(() => document.removeEventListener('keydown', shortcut))
</script>

<template>
  <form class="search-box" :class="{ 'search-box--wide': expanded }" role="search"
    @submit.prevent="choose(visible ? options[current] : undefined)"
    @focusout="!$event.currentTarget.contains($event.relatedTarget) && (opened = false)">
    <button type="submit" class="search-box__icon" aria-label="搜索商品"><IconSvg name="search" :size="20" :stroke="1.95" /></button>
    <input v-model="query" ref="input" type="search" role="combobox" aria-autocomplete="list" autocomplete="off"
      :aria-controls="visible ? listId : undefined" :aria-expanded="visible" :aria-activedescendant="active"
      maxlength="80" enterkeyhint="search" aria-label="搜索商品" aria-keyshortcuts="/"
      :placeholder="expanded ? '搜索商品、品类或标签' : '搜索商品、标签或品类'"
      @keydown="keydown" @input="opened = true" @focus="opened = true" @click="opened = true"
      @compositionstart="typing = true" @compositionend="typing = false" />
    <button type="button" class="search-box__icon camera" title="拍照搜商品" aria-label="拍照搜商品" @click="router.push('/search')">
      <IconSvg name="camera" :size="21" :stroke="1.8" />
    </button>
    <button v-if="expanded" class="button-primary" type="submit">搜索</button>
    <div v-if="opened && noMatch" class="suggest no-match" role="status">
      暂无匹配商品，提交搜索可查看其他选择
    </div>
    <div v-if="visible" class="suggest">
      <header v-if="!query.trim()">最近搜索<button type="button" @mousedown.prevent @click="remember('')">清空</button></header>
      <ul :id="listId" role="listbox" aria-label="搜索建议">
        <li v-for="(item, i) in options" :id="listId + '-' + i" :key="item.id || item.title" role="option"
          :aria-selected="current === i" @mousedown.prevent @click="choose(item)">
          <img v-if="item.cover" :src="item.cover" width="42" height="42" alt="" />
          <IconSvg v-else name="clock" :size="16" />
          <span>{{ item.title }}</span>
          <b v-if="item.id">{{ item.stockStatus === 'soldOut' ? '已售罄' : '¥' + item.memberPrice }}</b>
        </li>
      </ul>
    </div>
  </form>
</template>

<style scoped>
.search-box { display: flex; align-items: center; padding-inline: 4px; background: #f6f2ee; border: 1px solid transparent; border-radius: 30px; position: relative; }
.search-box:focus-within { background: white; border-color: #df7748; box-shadow: 0 0 0 3px #ffefe6; z-index: 55; }
.search-box input { min-width: 0; width: 100%; font-size: 14px; outline: none; padding-inline: 0; height: 40px; }
.search-box__icon { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; flex: none; }
.search-box__icon:hover { color: var(--color-primary); }
.camera { position: relative; }
.camera::before { position: absolute; left: 0; width: 1px; height: 16px; content: ""; background: #dad3cd; }
.search-box--wide { background: #fff; border-color: var(--color-border); padding: 4px; }
.search-box--wide .button-primary { flex: none; min-height: 40px; padding-inline: 19px; }
.suggest { position: absolute; top: calc(100% + 8px); left: 0; width: 100%; background: white; border-radius: 20px; border: 1px solid var(--color-border-soft); box-shadow: 0 14px 32px #3120121c; padding: 6px; font-size: 14px; }
.suggest.no-match { color: var(--color-text-soft); padding: 16px; }
.suggest ul { max-height: min(340px, 43dvh); overflow-y: auto; }
.suggest header, .suggest li { display: flex; align-items: center; gap: 10px; padding: 7px 10px; min-height: 42px; }
.suggest header { justify-content: space-between; font-size: 12px; color: var(--color-text-mute); }
.suggest li { cursor: pointer; border-radius: 13px; }
.suggest li:is(:hover,[aria-selected=true]) { background: var(--color-primary-tint); }
.suggest li span { text-overflow: ellipsis; overflow: hidden; white-space: nowrap; }
.suggest li img { object-fit: cover; border-radius: 9px; }
.suggest li b { color: var(--color-coral); margin-left: auto; flex: none; }
@media (max-width: 640px) { .search-box input { font-size: 16px; } }
</style>
