import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { readList, writeList } from '@/lib/localList'
import { useAuthStore } from './auth'
import { useToast } from '@/composables/useToast'

export const maxProducts = 3

export const useComparison = defineStore('comparison', () => {
  const auth = useAuthStore()
  const { toast } = useToast()
  const ids = ref([])
  const key = computed(() => 'petlife:compare:' + (auth.user?.id ? 'user:' + auth.user.id : 'guest'))
  watch(key, value => { ids.value = readList(value, maxProducts) }, { immediate: true, flush: 'sync' })

  function save(next) {
    ids.value = next
    if (!writeList(key.value, next)) toast('无法保存对比清单，本次更改仅在页面内有效')
  }
  function toggle(id) {
    if (ids.value.includes(id)) save(ids.value.filter(item => item !== id))
    else if (ids.value.length < maxProducts) save([...ids.value, id])
    else toast('最多对比 3 件，请先移除一件')
  }
  return { ids, toggle, clear: () => save([]) }
})
