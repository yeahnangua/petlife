<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()
const offline = ref(!navigator.onLine)
const chunkError = ref(false)
const dismissed = ref(false)
const sync = () => {
  offline.value = !navigator.onLine
  dismissed.value = false
}
function interrupted() {
  chunkError.value = true
  dismissed.value = false
}
function reload() {
  location.reload()
}
let remove
onMounted(() => {
  window.addEventListener('offline', sync)
  window.addEventListener('online', sync)
  window.addEventListener('vite:preloadError', interrupted)
  remove = router.afterEach((_to, _from, failure) => {
    if (!failure) chunkError.value = false
  })
})
onBeforeUnmount(() => {
  remove?.()
  window.removeEventListener('offline', sync)
  window.removeEventListener('online', sync)
  window.removeEventListener('vite:preloadError', interrupted)
})
</script>

<template>
  <aside v-if="!dismissed && (offline || chunkError)" class="network" role="status">
    <span v-if="offline">网络已断开，请联网后再提交。</span>
    <template v-else>
      <span>页面资源加载失败。刷新会清空未保存的内容。</span>
      <button type="button" @click="reload">刷新</button>
    </template>
    <button type="button" aria-label="关闭网络提示" @click="dismissed = true">×</button>
  </aside>
</template>

<style scoped>
.network { position: fixed; z-index: 900; top: calc(env(safe-area-inset-top, 0px) + 10px); left: 50%; transform: translateX(-50%); width: max-content; max-width: calc(100% - 24px); display: flex; align-items: center; gap: 8px; padding: 4px 6px 4px 16px; font-size: 14px; color: white; background: #322722; border-radius: 16px; box-shadow: 0 4px 16px #24171822; text-align: left; }
.network button { flex-shrink: 0; background: transparent; border: none; color: inherit; min-width: 40px; min-height: 42px; font-weight: 600; cursor: pointer; }
.network button:last-child { font-size: 22px; }
</style>
