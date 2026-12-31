<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import BottomSheet from '@/components/BottomSheet.vue'
import EmptyState from '@/components/EmptyState.vue'
import IconSvg from '@/components/IconSvg.vue'
import PriceText from '@/components/PriceText.vue'
import { recognizeVisualSearchImage } from '@/api/public'
import { adaptProduct } from '@/adapters/catalog'
import {
  loadVisualSearchHistory,
  removeVisualSearchRecord,
  saveVisualSearchHistory,
  toggleVisualSearchFavorite,
  upsertVisualSearchHistory
} from '@/lib/visualSearch'
import { catalogImage } from '@/lib/catalogImage'
import { prepareSearchPhoto } from '@/lib/searchPhoto'
import { useAuthStore } from '@/stores/auth'
import { useCatalogStore } from '@/stores/catalog'

const router = useRouter()
const catalogStore = useCatalogStore()

const searchKeyword = ref('')
const visualSearchStatus = ref('idle')
const showActionSheet = ref(false)
const showHistory = ref(false)
const fileInputRef = ref(null)
const previewUrl = ref('')
const labels = ref([])
const recognitionError = ref('')
const missingImages = ref(0)
const matches = ref([])
const history = ref([])
const auth = useAuthStore()
const historyKey = computed(() => 'petlifeVisualSearchHistory' + (auth.user?.id ? ':' + auth.user.id : ''))
const thumbnail = ref('')
const keep = ref(true)
const storageWarning = ref('')
let controller

function stopSearch() {
  controller?.abort()
  controller = null
}

watch(historyKey, () => {
  resetVisualSearch()
  storageWarning.value = ''
  showHistory.value = false
  history.value = loadVisualSearchHistory(undefined, historyKey.value)
})

const statusTitle = computed(() => {
  if (visualSearchStatus.value === 'success') return `找到 ${matches.value.length} 个相似商品`
  if (visualSearchStatus.value === 'empty') return '没有找到相似商品'
  if (visualSearchStatus.value === 'error') return '识别失败，请重试'
  return '查找相似商品'
})

onMounted(() => {
  history.value = loadVisualSearchHistory(undefined, historyKey.value)
})

onBeforeUnmount(stopSearch)

function openVisualActions() {
  showHistory.value = false
  showActionSheet.value = true
}

function chooseCamera() {
  showActionSheet.value = false
  if (fileInputRef.value) {
    fileInputRef.value.setAttribute('capture', 'environment')
    fileInputRef.value.click()
  }
}

function chooseAlbum() {
  showActionSheet.value = false
  if (fileInputRef.value) {
    fileInputRef.value.removeAttribute('capture')
    fileInputRef.value.click()
  }
}

async function useDemoImage() {
  resetVisualSearch()
  controller = new AbortController()
  const { signal } = controller
  showActionSheet.value = false
  visualSearchStatus.value = 'preparing'
  try {
    const { list } = await catalogStore.fetchVisualSearchProducts({ sample: true, signal })
    if (signal.aborted) return
    previewUrl.value = list[0]?.cover || ''
    thumbnail.value = previewUrl.value
    visualSearchStatus.value = previewUrl.value ? 'preview' : 'empty'
  } catch (error) {
    if (signal.aborted) return
    recognitionError.value = error.message || '商品目录加载失败，请稍后重试。'
    visualSearchStatus.value = 'error'
  }
}

function openHistory() {
  showActionSheet.value = false
  showHistory.value = true
}

function persistHistory() {
  storageWarning.value = saveVisualSearchHistory(history.value, undefined, historyKey.value)
    ? '' : '浏览器存储不可用，记录更改仅在本页生效'
}

async function handleFileSelect(event) {
  const file = event.target.files?.[0]
  if (!file) return
  event.target.value = ''
  resetVisualSearch()
  controller = new AbortController()
  const { signal } = controller
  visualSearchStatus.value = 'preparing'
  try {
    const photo = await prepareSearchPhoto(file)
    if (signal.aborted) return
    previewUrl.value = photo.preview
    thumbnail.value = photo.thumbnail
    visualSearchStatus.value = 'preview'
  } catch (err) {
    if (signal.aborted) return
    recognitionError.value = err.message
    visualSearchStatus.value = 'error'
  }
}

async function confirmVisualSearch() {
  if (!previewUrl.value || visualSearchStatus.value !== 'preview') return
  stopSearch()
  controller = new AbortController()
  const { signal } = controller
  visualSearchStatus.value = 'recognizing'
  const payload = /^data:/i.test(previewUrl.value)
    ? { imageDataUrl: previewUrl.value }
    : { sampleCover: previewUrl.value }
  try {
    const result = await recognizeVisualSearchImage(payload, { signal })
    if (signal.aborted) return
    labels.value = result.labels
    missingImages.value = result.missingImages
    matches.value = result.matches.map(match => ({ ...match, product: adaptProduct(match.product) }))
    visualSearchStatus.value = matches.value.length ? 'success' : 'empty'
    if (keep.value && matches.value.length) {
      history.value = upsertVisualSearchHistory(history.value, {
        imageUrl: thumbnail.value,
        labels: labels.value.length ? labels.value : [matches.value[0].product.title],
        matches: matches.value
      })
      persistHistory()
    }
  } catch (error) {
    if (signal.aborted) return
    recognitionError.value = error.message || '图片搜索失败，请稍后重试。'
    visualSearchStatus.value = 'error'
  }
}

function rerunHistory(item) {
  showHistory.value = false
  resetVisualSearch()
  previewUrl.value = catalogImage(item.thumbUrl)
  thumbnail.value = previewUrl.value
  keep.value = false
  visualSearchStatus.value = 'preview'
}

function toggleFavorite(id) {
  history.value = toggleVisualSearchFavorite(history.value, id)
  persistHistory()
}

function deleteHistory(id) {
  history.value = removeVisualSearchRecord(history.value, id)
  persistHistory()
}

function clearHistory() {
  history.value = []
  persistHistory()
}

function resetVisualSearch() {
  stopSearch()
  previewUrl.value = ''
  labels.value = []
  recognitionError.value = ''
  missingImages.value = 0
  thumbnail.value = ''
  keep.value = true
  matches.value = []
  visualSearchStatus.value = 'idle'
}

function goTextSearch() {
  router.push({ path: '/products', query: { q: searchKeyword.value.trim().slice(0, 80) || undefined } })
}

function formatTime(value) {
  const diff = Date.now() - new Date(value).getTime()
  const minutes = Math.max(0, Math.floor(diff / 60000))
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)

  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  if (hours < 24) return `${hours} 小时前`
  if (days < 7) return `${days} 天前`
  return new Date(value).toLocaleDateString('zh-CN')
}
</script>

<template>
  <div class="search page-staged page-pad">
    <section class="search__hero">
      <h2 class="search__title font-display">{{ statusTitle }}</h2>
      <p class="search__copy">用照片搜索店内商品，或输入商品关键词。</p>

      <div class="search__bar">
        <IconSvg name="search" :size="18" :stroke="2" />
        <input v-model="searchKeyword" type="search" aria-label="搜索商品" maxlength="80" placeholder="输入猫粮、玩具、洗护用品" @keyup.enter="goTextSearch" />
        <button v-if="searchKeyword.trim()" type="button" class="search__camera" @click="goTextSearch">搜索</button>
        <button v-else type="button" class="search__camera" aria-label="打开拍照搜商品" @click="openVisualActions">
          <IconSvg name="image" :size="20" :stroke="1.9" />
        </button>
      </div>

      <div class="search__actions">
        <button type="button" class="button-primary" @click="openVisualActions">拍照搜商品</button>
        <button type="button" class="search__ghost" @click="useDemoImage">使用示例图</button>
      </div>
    </section>

    <section v-if="visualSearchStatus === 'idle'" class="search__guide">
      <article>
        <span><IconSvg name="image" :size="20" :stroke="1.8" /></span>
        <strong>清晰主体</strong>
        <p>商品包装、玩具或用品主体尽量占画面中心。</p>
      </article>
      <article>
        <span><IconSvg name="check" :size="20" :stroke="2" /></span>
        <strong>确认再识别</strong>
        <p>预览页可重新选择，避免传错图片。</p>
      </article>
      <article>
        <span><IconSvg name="star" :size="20" :stroke="1.8" /></span>
        <strong>历史可复搜</strong>
        <p>最近记录保存在本地，可收藏或删除。</p>
      </article>
    </section>

    <section v-if="visualSearchStatus === 'preview'" class="search__preview">
      <div class="search__preview-media">
        <img :src="previewUrl" alt="待识别商品图片" />
      </div>
      <div class="search__preview-body">
        <p class="search__hint">确认后将把这张图片与店内全部上架商品的图片、描述和规格一起发送给 DeepSeek 进行匹配。</p>
        <label class="search__choice">
          <input v-model="keep" type="checkbox" /> 在本机保留缩略图和识别记录
        </label>
        <div class="search__preview-actions">
          <button type="button" class="search__ghost" @click="resetVisualSearch">重新选择</button>
          <button type="button" class="button-primary" @click="confirmVisualSearch">确认识别</button>
        </div>
      </div>
    </section>

    <p v-if="storageWarning" role="status">{{ storageWarning }}</p>
    <section v-if="['recognizing', 'preparing'].includes(visualSearchStatus)" class="search__loading" role="status">
      <span class="search__spinner" />
      <strong>{{ visualSearchStatus === 'preparing' ? '正在准备图片' : 'DeepSeek 正在比对店内商品' }}</strong>
      <button type="button" class="search__ghost" @click="resetVisualSearch">取消</button>
    </section>

    <p v-if="missingImages" class="search__hint" role="status">有 {{ missingImages }} 张商品图无法读取，已保留对应商品的文字描述。</p>
    <section v-if="visualSearchStatus === 'success'" class="search__results">
      <header class="search__result-head">
        <img :src="previewUrl" alt="查询图片缩略图" />
        <div>
          <p>DeepSeek 识别 · 匹配度仅供参考</p>
          <div class="search__tags">
            <span v-for="label in labels" :key="label">{{ label }}</span>
          </div>
        </div>
      </header>

      <div class="search__grid">
        <RouterLink v-for="match in matches" :key="match.product.id" class="search__card"
          :to="{ name: 'product-detail', params: { id: match.product.id } }">
          <div class="search__card-media">
            <img :src="match.product.cover" :alt="match.product.title" />
            <span>{{ match.score }}% 匹配</span>
          </div>
          <div class="search__card-body">
            <h3>{{ match.product.title }}</h3>
            <p v-if="match.reason">{{ match.reason }}</p>
            <PriceText :value="match.product.memberPrice" :original="match.product.originalPrice" size="sm" />
          </div>
        </RouterLink>
      </div>
    </section>

    <EmptyState
      v-if="visualSearchStatus === 'empty'"
      icon="image"
      title="未找到相似商品"
      description="换张主体更清晰的图片，或改用文字搜索。"
      action-label="重新选择图片"
      @action="openVisualActions"
    />

    <EmptyState
      v-if="visualSearchStatus === 'error'"
      icon="image"
      title="图片无法识别"
      :description="recognitionError || '请选择 JPG、PNG 或 WebP 图片后重试。'"
      action-label="重新选择图片"
      @action="openVisualActions"
    />

    <BottomSheet :open="showActionSheet" title="选择图片来源" @close="showActionSheet = false">
      <div class="search__sheet-actions">
        <button type="button" @click="chooseCamera">
          <IconSvg name="image" :size="20" :stroke="1.9" />
          <span>拍照搜索</span>
          <small>调用后置摄像头拍摄商品</small>
        </button>
        <button type="button" @click="chooseAlbum">
          <IconSvg name="image" :size="20" :stroke="1.9" />
          <span>从相册选择</span>
          <small>JPG、PNG、WebP，最大 12 MB</small>
        </button>
        <button type="button" @click="openHistory">
          <IconSvg name="history" :size="20" :stroke="1.9" />
          <span>查看图搜历史</span>
          <small>重新搜索、收藏或删除记录</small>
        </button>
      </div>
    </BottomSheet>

    <BottomSheet :open="showHistory" title="图搜历史" @close="showHistory = false">
      <div class="search__history-head">
        <p>图片搜索记录仅保存在本地。</p>
        <button v-if="history.length" type="button" @click="clearHistory">清空</button>
      </div>

      <div v-if="history.length" class="search__history">
        <article v-for="item in history" :key="item.id" class="search__history-item">
          <img :src="item.thumbUrl" alt="历史搜索缩略图" />
          <button type="button" class="search__history-main" @click="rerunHistory(item)">
            <strong>{{ item.labels.join(' · ') }}</strong>
            <span>{{ formatTime(item.searchedAt) }} · 找到 {{ item.resultCount }} 个商品</span>
            <small v-if="item.topProductTitle">首选商品为{{ item.topProductTitle }}</small>
          </button>
          <button type="button" class="search__history-icon" :aria-label="item.favorite ? '取消收藏' : '收藏记录'" @click="toggleFavorite(item.id)">
            <IconSvg name="star" :size="16" :stroke="item.favorite ? 2.6 : 1.7" />
          </button>
          <button type="button" class="search__history-icon" aria-label="删除记录" @click="deleteHistory(item.id)">
            <IconSvg name="close" :size="16" :stroke="2" />
          </button>
        </article>
      </div>

      <EmptyState
        v-else
        icon="image"
        title="暂无图搜历史"
        description="试试拍照搜商品，历史记录会出现在这里。"
        action-label="开始图搜"
        @action="openVisualActions"
      />
    </BottomSheet>

    <input ref="fileInputRef" type="file" accept="image/jpeg,image/png,image/webp" aria-label="选择商品图片" class="search__file" @change="handleFileSelect" />
  </div>
</template>

<style scoped>
.search__choice { display: flex; align-items: center; gap: 10px; text-align: left; font-size: 14px; min-height: 44px; cursor: pointer; }
.search__choice input { width: 18px; height: 18px; flex-shrink: 0; accent-color: var(--color-primary); }
.search__card { cursor: pointer; min-width: 0; overflow-wrap: anywhere; }
.search__loading button { padding: 0 26px; }

.search {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
  padding-top: var(--space-3);
  padding-bottom: var(--space-6);
}

.search__hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
  padding: clamp(16px, 4vw, 40px);
  border-radius: var(--radius-xl);
  background: linear-gradient(135deg, #edf6ee 0%, #fff7e8 100%);
  border: 1px solid rgba(74, 116, 84, 0.13);
  box-shadow: var(--shadow-xs);
}

.search__title {
  font-size: clamp(24px, 3vw, 32px);
  font-weight: var(--weight-semibold);
}

.search__copy {
  margin-top: -6px;
  color: var(--color-text-soft);
  font-size: var(--text-md);
  line-height: var(--leading-relaxed);
}

.search__bar {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) 44px;
  align-items: center;
  gap: var(--space-2);
  min-height: 48px;
  padding: 0 var(--space-2) 0 var(--space-4);
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-full);
  background: var(--color-surface);
}

.search__bar:focus-within { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.search__bar input {
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--color-text);
  font-size: var(--text-md);
}

.search__camera {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: var(--radius-full);
  background: var(--color-primary-deep);
  color: var(--color-text-invert);
  box-shadow: var(--shadow-brand);
}

.search__actions,
.search__preview-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
}

.search__ghost {
  min-height: 42px;
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-text-soft);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.search__guide {
  display: grid;
  gap: var(--space-4);
  padding: var(--space-4);
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.search__guide article {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  gap: 2px var(--space-3);
  align-items: center;
}

.search__guide span {
  grid-row: span 2;
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: var(--radius-full);
  background: var(--color-primary-tint);
  color: var(--color-primary);
}

.search__guide strong {
  font-size: var(--text-md);
}

.search__guide p {
  color: var(--color-text-mute);
  font-size: 13px;
}

.search__preview,
.search__loading,
.search__results {
  overflow: hidden;
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-xl);
  background: var(--color-surface);
  box-shadow: var(--shadow-xs);
}

.search__preview-media {
  aspect-ratio: 1 / 0.78;
  background: var(--color-surface-warm);
}

.search__preview-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.search__preview-body {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-4);
}

.search__hint {
  color: var(--color-text-soft);
  font-size: var(--text-sm);
}

.search__loading {
  display: grid;
  justify-items: center;
  gap: var(--space-3);
  padding: var(--space-10) var(--space-5);
  text-align: center;
}

.search__spinner {
  width: 64px;
  height: 64px;
  border: 4px solid var(--color-primary-tint);
  border-top-color: var(--color-primary);
  border-radius: var(--radius-full);
  animation: search-spin 0.8s linear infinite;
}

@keyframes search-spin {
  to {
    transform: rotate(360deg);
  }
}

.search__result-head {
  display: grid;
  grid-template-columns: 68px minmax(0, 1fr);
  gap: var(--space-3);
  align-items: center;
  padding: var(--space-4);
  border-bottom: 1px solid var(--color-border-soft);
}

.search__result-head img {
  width: 68px;
  height: 68px;
  border-radius: var(--radius-md);
  object-fit: cover;
}

.search__result-head p {
  margin-bottom: var(--space-2);
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.search__tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.search__tags span {
  padding: 4px 9px;
  border-radius: var(--radius-full);
  background: var(--color-primary-tint);
  color: var(--color-primary);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
}

.search__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  padding: var(--space-4);
}

.search__card {
  overflow: hidden;
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.search__card-media {
  position: relative;
  aspect-ratio: 1 / 0.9;
  background: var(--color-surface-warm);
}

.search__card-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.search__card-media span {
  position: absolute;
  left: var(--space-2);
  bottom: var(--space-2);
  padding: 3px 8px;
  border-radius: var(--radius-full);
  background: rgba(35, 33, 28, 0.78);
  color: var(--color-text-invert);
  font-size: var(--text-2xs);
}

.search__card-body {
  display: grid;
  gap: 5px;
  padding: var(--space-3);
}

.search__card-body h3 {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-snug);
}

.search__card-body p {
  color: var(--color-text-mute);
  font-size: var(--text-2xs);
  line-height: var(--leading-snug);
}

.search__sheet-actions {
  display: grid;
  gap: var(--space-2);
}

.search__sheet-actions button {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 2px var(--space-3);
  align-items: center;
  min-height: 62px;
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  background: var(--color-surface-warm);
  text-align: left;
}

.search__sheet-actions svg {
  grid-row: span 2;
  color: var(--color-primary);
}

.search__sheet-actions span {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.search__sheet-actions small {
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.search__history-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.search__history-head p {
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.search__history-head button {
  color: var(--color-danger);
  font-size: var(--text-sm);
}

.search__history {
  display: grid;
  gap: var(--space-2);
}

.search__history-item {
  display: grid;
  grid-template-columns: 54px minmax(0, 1fr) 32px 32px;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2);
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-lg);
}

.search__history-item img {
  width: 54px;
  height: 54px;
  border-radius: var(--radius-md);
  object-fit: cover;
}

.search__history-main {
  display: grid;
  gap: 2px;
  min-width: 0;
  text-align: left;
}

.search__history-main strong,
.search__history-main span,
.search__history-main small {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.search__history-main strong {
  font-size: var(--text-sm);
}

.search__history-main span,
.search__history-main small {
  color: var(--color-text-mute);
  font-size: var(--text-2xs);
}

.search__history-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-full);
  background: var(--color-surface-warm);
  color: var(--color-text-soft);
}

.search__file {
  display: none;
}
@media (min-width: 800px) {
  .search__hero {
    grid-template-columns: minmax(0, min(52%, 530px));
    gap: var(--space-4);
    background: linear-gradient(90deg, #fff2e3 0 42%, transparent 70%), url('/images/studio/pals.webp') center / cover;
  }
  .search__guide { grid-template-columns: repeat(3, minmax(0, 1fr)); padding: var(--space-6); }
  .search__preview { display: grid; grid-template-columns: 38% minmax(0, 1fr); align-items: center; }
  .search__preview-media { aspect-ratio: 4 / 3; max-height: 360px; }
  .search__preview-body { padding: var(--space-6); }
  .search__grid { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: var(--space-4); }
}
@media (prefers-reduced-motion: no-preference) {
  .search__hero { animation: fade-up var(--dur-base) var(--ease-out); }
  .search__guide { animation: fade-up var(--dur-base) var(--ease-out) 80ms backwards; }
  .search__preview, .search__results { animation: fade-up 180ms var(--ease-out); }
}
</style>
