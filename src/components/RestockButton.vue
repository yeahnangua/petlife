<script setup>
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { getWatch, setWatch } from '@/api/inbox'
import IconSvg from './IconSvg.vue'

const props = defineProps({ id: { type: String, required: true } })
const emit = defineEmits(['reload'])
const auth = useAuthStore()
const toast = useToast()
const router = useRouter()
const route = useRoute()
const watching = ref(false)
const pending = ref(false)
const failed = ref(false)
let ticket = 0

async function sync(change = false) {
  const current = ++ticket
  failed.value = false
  watching.value = change && watching.value
  if (!auth.isAuthenticated) {
    pending.value = false
    if (change) router.push({ path: '/login', query: { redirect: route.fullPath } })
    return
  }
  pending.value = true
  try {
    const result = await (change ? setWatch(props.id, !watching.value) : getWatch(props.id))
    if (ticket !== current) return
    watching.value = result.watching
    if (change) toast.success(result.watching ? '下次到货时会在消息中心提醒你' : '已取消到货提醒')
  } catch (error) {
    if (ticket !== current) return
    failed.value = true
    toast.error(error.message)
    if ([404, 409].includes(error.status)) emit('reload')
  } finally {
    if (ticket === current) pending.value = false
  }
}

watch(() => [auth.user?.id, props.id], (_, __, invalidate) => {
  invalidate(() => ticket++)
  sync()
}, { immediate: true })
</script>

<template>
  <button type="button" class="button-primary restock" :disabled="pending" @click="sync(!failed)">
    <IconSvg name="bell" :size="18" />
    {{ pending ? '请稍候…' : failed ? '重试到货提醒' : watching ? '取消到货提醒' : '到货提醒我' }}
  </button>
</template>

<style scoped>
.restock { flex: 1; min-height: 46px; gap: 8px; }
</style>
