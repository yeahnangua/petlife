import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useAuthStore } from './auth'
import { getFavorites, saveFavorites, deleteFavorite } from '@/api/collection'
import { readList, writeList } from '@/lib/localList'
import { useToast } from '@/composables/useToast'

const guestKey = 'petlife:guest:favorites'

export const useCollectionStore = defineStore('collection', () => {
  const auth = useAuthStore()
  const { toast } = useToast()
  const user = computed(() => auth.user?.id || '')
  const historyKey = computed(() => 'petlife:recent:' + (user.value || 'guest'))
  const guest = ref(readList(guestKey, 100))
  const favorites = ref([])
  const recent = ref([])
  const busy = ref(false)
  const error = ref('')
  let epoch = 0

  async function sync(operation) {
    if (busy.value) return false
    const token = ++epoch
    busy.value = true
    error.value = ''
    try {
      const { ids } = await operation()
      if (epoch !== token) return false
      favorites.value = ids
      return true
    } catch (e) {
      if (epoch !== token) return false
      error.value = e.message === 'product not found' ? '商品已下架' : '收藏同步失败，请重试'
      toast(error.value)
      return false
    } finally {
      if (epoch === token) busy.value = false
    }
  }

  function reload() {
    if (user.value) return sync(getFavorites)
  }

  watch(user, id => {
    epoch++
    error.value = ''
    busy.value = false
    favorites.value = id ? [] : guest.value
    recent.value = readList(historyKey.value, 24)
    reload()
  }, { immediate: true, flush: 'sync' })

  async function toggle(id) {
    const remove = favorites.value.includes(id)
    if (user.value) {
      const ok = await sync(() => remove ? deleteFavorite(id) : saveFavorites([id]))
      if (!ok) return
    } else {
      if (!remove && guest.value.length >= 100) return toast('本机收藏已满，请登录同步或移除商品')
      guest.value = remove ? guest.value.filter(item => item !== id) : [id, ...guest.value]
      favorites.value = guest.value
      if (!writeList(guestKey, guest.value)) return toast('浏览器未开放存储，本次更改仅在当前页面有效')
    }
    toast(remove ? '已取消收藏' : user.value ? '已加入收藏' : '已收藏到本机')
  }

  async function importGuest() {
    if (!user.value || !guest.value.length) return
    if (await sync(() => saveFavorites(guest.value))) {
      guest.value = []
      writeList(guestKey, [])
      toast('已合并本机仍在售的商品')
    }
  }

  function remember(id) {
    if (!id) return
    recent.value = [id, ...recent.value.filter(item => item !== id)].slice(0, 24)
    writeList(historyKey.value, recent.value)
  }

  function clearHistory() {
    recent.value = []
    if (!writeList(historyKey.value, [])) toast('浏览器未能清除本机记录')
  }

  return { user, guest, favorites, recent, busy, error, toggle, reload, importGuest, remember, clearHistory }
})
