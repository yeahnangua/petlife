<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useCollectionStore } from '@/stores/collection'
import { lookupProducts } from '@/api/collection'
import { adaptProduct } from '@/adapters/catalog'
import EmptyState from '@/components/EmptyState.vue'
import CompareTray from '@/components/CompareTray.vue'
import ProductCard from '@/components/ProductCard.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'

const route = useRoute()
const router = useRouter()
const store = useCollectionStore()
const history = computed(() => route.query.show === 'recent')
const ids = computed(() => history.value ? store.recent : store.favorites)
const items = ref([])
const page = computed({
  get: () => history.value ? 1 : Math.max(1, Math.floor(Number(route.query.page)) || 1),
  set: value => router.replace({ path: '/collection', query: { page: value > 1 ? value : undefined } })
})
const failed = ref(false)
const loading = ref(false)
const confirm = ref(false)
const pageSize = 24
let version = 0
async function load() {
  const token = ++version
  failed.value = false
  const start = (page.value - 1) * pageSize
  const slice = ids.value.slice(start, start + pageSize)
  items.value = items.value.filter(item => slice.includes(item.id))
  loading.value = !!slice.length
  if (!slice.length) return
  try {
    const data = await lookupProducts(slice)
    if (version === token) items.value = data.list.map(adaptProduct)
  } catch {
    if (version === token) failed.value = true
  } finally {
    if (version === token) loading.value = false
  }
}
watch([ids, page, () => store.busy], () => {
  if (route.path !== '/collection' || (!history.value && store.busy)) return
  const lastPage = Math.max(1, Math.ceil(ids.value.length / pageSize))
  if (page.value > lastPage) page.value = lastPage
  else load()
}, { immediate: true })
</script>

<template>
  <section class="library page-pad" data-restore-list="collection" :aria-busy="loading || (!history && store.busy)">
    <div class="library__tabs">
      <router-link to="/collection" :class="{ active: !history }">我的收藏</router-link>
      <router-link to="/collection?show=recent" :class="{ active: history }">最近浏览</router-link>
      <button v-if="history && ids.length" @click="confirm = true">清空记录</button>
    </div>
    <div class="library__hint">
      <template v-if="history">仅在此设备保留最近浏览的 24 件商品</template>
      <template v-else-if="!store.user">收藏保存在本机，登录后可合并到账号
        <router-link :to="{ path: '/login', query: { redirect: '/collection' } }">登录</router-link>
      </template>
      <template v-else-if="store.guest.length">本机还有 {{ store.guest.length }} 件游客收藏
        <button :disabled="store.busy" @click="store.importGuest()">合并到我的账号</button>
      </template>
      <template v-else>账号收藏已开启同步，已下架的商品会自动隐藏</template>
    </div>
    <EmptyState v-if="failed || (!history && store.error)" title="暂时无法加载" action-label="重新加载"
      @action="store.error && !history ? store.reload() : load()" />
    <div v-else-if="items.length" class="product-grid" :aria-busy="loading">
      <ProductCard comparable v-for="product in items" :key="product.id" :product="product" />
    </div>
    <div v-else-if="loading || (!history && store.busy)" class="product-grid" aria-busy="true">
      <SkeletonBlock v-for="i in 4" :key="i" variant="card" />
    </div>
    <EmptyState v-else :icon="history ? 'clock' : 'heart'"
      :title="history ? '还没有浏览记录' : '这里还没有收藏的好物'"
      :description="history ? '看过的在售商品会保存在这里。' : '看到喜欢的商品，点一下爱心就能收藏。'"
      action-label="去逛逛" @action="router.push('/products')" />
    <div v-if="ids.length > pageSize" class="library__pages">
      <button :disabled="page === 1" @click="page--">上一页</button>
      {{ page }} / {{ Math.ceil(ids.length / pageSize) }}
      <button :disabled="page * pageSize >= ids.length" @click="page++">下一页</button>
    </div>
    <ConfirmDialog :open="confirm" title="清空最近浏览？" desc="本机当前身份下的浏览记录将被清除，收藏不受影响。"
      confirm-label="清空" danger @cancel="confirm = false" @confirm="store.clearHistory(); confirm = false" />
    <CompareTray />
  </section>
</template>

<style scoped>
.library { display: grid; gap: 22px; padding-top: 18px; }
.library__tabs, .library__pages { display: flex; gap: 20px; align-items: center; }
.library__tabs a { font-size: clamp(17px, 3vw, 24px); font-weight: 700; padding-bottom: 6px; color: var(--color-text-mute); }
.library__tabs a.active { color: var(--color-text); box-shadow: 0 3px var(--color-coral); }
.library__tabs button { margin-left: auto; color: var(--color-text-soft); font-size: 13px; }
.library__hint { font-size: 14px; color: var(--color-text-soft); }
.library__hint :is(button,a) { margin-left: 8px; color: var(--color-primary); font-weight: 700; text-decoration: underline; }
.library__pages { justify-content: center; }
.library__pages button { padding: 10px; }
</style>
