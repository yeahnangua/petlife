<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AddressEditor from '@/components/AddressEditor.vue'
import EmptyState from '@/components/EmptyState.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { getAddresses } from '@/api/user'
import { adaptAddress } from '@/adapters/profile'

const route = useRoute()
const router = useRouter()
const loading = ref(true)
const error = ref('')
const address = ref({})
const first = ref(false)

async function loadAddress() {
  loading.value = true
  error.value = ''
  try {
    const { list } = await getAddresses()
    first.value = !list.length
    if (route.params.id) {
      const item = list.find(item => item.id === route.params.id)
      if (item) address.value = adaptAddress(item)
      else error.value = '地址不存在或已被删除'
    }
  } catch (reason) {
    error.value = reason.message || '地址加载失败'
  } finally {
    loading.value = false
  }
}

onMounted(loadAddress)
</script>

<template>
  <div class="page-pad">
    <SkeletonBlock v-if="loading" variant="text" :lines="5" />
    <EmptyState v-else-if="error" title="暂时无法编辑地址" :description="error"
      action-label="重新加载" @action="loadAddress" />
    <div v-else class="address-form surface-card">
      <AddressEditor :address="address" :first="first" @reload="loadAddress"
        @cancel="router.back()" @saved="router.replace('/addresses')" />
    </div>
  </div>
</template>

<style scoped>
.address-form { margin-block: var(--space-4); padding: var(--space-5); border-radius: var(--radius-xl); }
</style>
