<script setup>
import StatusTag from '@/components/StatusTag.vue'
import RemoveCatalogItem from '@/components/RemoveCatalogItem.vue'
import WaitlistReview from '@/components/WaitlistReview.vue'
import { computed, onMounted, ref, watch } from 'vue'
import StoreFormDialog from '@/components/StoreFormDialog.vue'
import { useCatalogStore } from '@/stores/catalog'
import { publishStatusFilterOptions } from '@/utils/enumLabels'

const catalogStore = useCatalogStore()
const review = ref(null)
const statusFilter = ref('all')
const conflict = ref(false)
const reloading = ref(false)
watch(() => catalogStore.dialogs.store.open, () => {
  catalogStore.error = ''
  conflict.value = false
})
async function reloadStore() {
  const id = catalogStore.dialogs.store.item.id
  reloading.value = true
  try {
    const list = await catalogStore.fetchStores()
    const latest = list.find(item => item.id === id)
    if (latest) {
      catalogStore.openDialog('store', latest)
      conflict.value = false
    } else {
      catalogStore.error = '门店已被删除，请关闭编辑窗口'
    }
  } catch {
    // The editor displays the store's retryable error.
  } finally {
    reloading.value = false
  }
}

const filteredStores = computed(() => {
  if (statusFilter.value === 'all') {
    return catalogStore.stores
  }

  return catalogStore.stores.filter((item) => item.status === statusFilter.value)
})

async function loadPage() {
  await catalogStore.fetchStores()
}

async function submitStore(payload) {
  const id = catalogStore.dialogs.store.item?.id ?? null
  await catalogStore.saveStore(payload, id, review.value.ask).catch(err => { conflict.value = err.code === 40912 })
}

onMounted(() => {
  loadPage().catch(() => {})
})
</script>

<template>
  <section class="admin-list-page">
    <div class="admin-list-page__header">
      <h2>门店列表<span v-if="!catalogStore.loading.stores && !catalogStore.error" class="catalog-count"> · {{ filteredStores.length }} 家</span></h2>
      <div class="admin-list-page__filters">
        <select aria-label="门店状态" v-model="statusFilter">
          <option v-for="item in publishStatusFilterOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
        <button type="button" class="button-secondary" :disabled="catalogStore.loading.stores || catalogStore.saving.store"
          @click="loadPage().catch(() => {})">刷新</button>
      </div>
      <button type="button" class="button-primary" @click="catalogStore.openDialog('store')">新增门店</button>
    </div>
    <p v-if="catalogStore.error && !catalogStore.dialogs.store.open" class="admin-list-page__error" role="alert">{{ catalogStore.error }}</p>
    <div v-if="catalogStore.loading.stores" class="admin-list-page__state">正在加载门店...</div>
    <div v-else class="admin-table">
      <header class="admin-table__row admin-table__row--head">
        <span>门店</span>
        <span>电话</span>
        <span>营业时间</span>
        <span>状态</span>
        <span>操作</span>
      </header>
      <article v-for="item in filteredStores" :key="item.id" class="admin-table__row">
        <span data-label="门店">{{ item.name }}</span>
        <span data-label="电话">{{ item.phone }}</span>
        <span data-label="营业时间">{{ item.business_hours }}</span>
        <span data-label="状态"><StatusTag :status="item.status" />
          <small v-if="item.status === 'active'" class="pickup">{{ item.pickup_enabled ? '可自提' : '未开自提' }}</small>
        </span>
        <div class="admin-table__actions">
          <button type="button" @click="catalogStore.openDialog('store', item)">编辑</button>
          <RemoveCatalogItem :item="item" label="删除/下架" :disabled="catalogStore.saving.store"
            description="有预约、候补或自提记录时将下架门店，结束该店的排队和保留名额。无记录时将永久删除。"
            :action="(id, revision) => catalogStore.removeStore(id, revision, review.ask)" />
        </div>
      </article>
    </div>

    <WaitlistReview ref="review" />
    <StoreFormDialog
      v-model="catalogStore.dialogs.store.open"
      :initial-value="catalogStore.dialogs.store.item"
      :submitting="catalogStore.saving.store || reloading"
      :save-error="catalogStore.error" :conflict="conflict" @reload="reloadStore"
      @submit="submitStore"
    />
  </section>
</template>

<style scoped>
.pickup { display: block; font-size: 12px; color: var(--desk-muted); }
</style>
