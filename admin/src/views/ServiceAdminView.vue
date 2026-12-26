<script setup>
import { serviceCategories } from '../../../src/content/catalog'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import RemoveCatalogItem from '@/components/RemoveCatalogItem.vue'
import { computed, onMounted, ref } from 'vue'
import ServiceFormDialog from '@/components/ServiceFormDialog.vue'
import { useCatalogStore } from '@/stores/catalog'
import { getPublishStatusLabel, publishStatusFilterOptions } from '@/utils/enumLabels'

const catalogStore = useCatalogStore()
const statusFilter = ref('all')

const category = ref('')
const query = ref('')
const reloadOpen = ref(false)
const conflict = ref(false)
const saveError = ref('')
const categoryName = Object.fromEntries(serviceCategories.map(item => [item.id, item.label]))
const filteredServices = computed(() => {
  const term = query.value.trim().toLowerCase()
  return catalogStore.services.filter(item =>
    (statusFilter.value === 'all' || item.status === statusFilter.value) &&
    (!category.value || item.category === category.value) &&
    [item.id, item.title, item.subtitle].some(text => text?.toLowerCase().includes(term)))
})

function edit(item = null) {
  conflict.value = false
  saveError.value = ''
  catalogStore.openDialog('service', item)
}

async function reloadService() {
  reloadOpen.value = false
  const item = catalogStore.dialogs.service.item
  try {
    const services = await catalogStore.fetchServices()
    if (!catalogStore.dialogs.service.open || catalogStore.dialogs.service.item !== item) return
    const latest = services.find(service => service.id === item.id)
    if (!latest) throw new Error('该服务已删除')
    edit(latest)
  } catch (error) {
    saveError.value = error.message
  }
}

async function submitService(payload) {
  const item = catalogStore.dialogs.service.item
  saveError.value = ''
  try {
    await catalogStore.saveService(item ? { ...payload, revision: item.revision } : payload, item?.id)
  } catch (error) {
    conflict.value = error.code === 40901
    saveError.value = error.message
  }
}

onMounted(() => {
  catalogStore.fetchServices().catch(() => {})
})
</script>

<template>
  <section class="admin-list-page">
    <div class="admin-list-page__header">
      <div>
        <p class="admin-list-page__meta">服务管理</p>
        <h2>到店项目 · {{ filteredServices.length }} 项</h2>
      </div>
      <div class="admin-list-page__filters">
        <input v-model="query" type="search" aria-label="搜索服务" placeholder="服务名称、简介或编号" />
        <select v-model="category" aria-label="按分类筛选服务">
          <option value="">全部分类</option>
          <option v-for="item in serviceCategories" :key="item.id" :value="item.id">{{ item.label }}</option>
        </select>
        <select aria-label="服务状态" v-model="statusFilter">
          <option v-for="item in publishStatusFilterOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
        <button type="button" class="button-primary" @click="edit()">新增服务</button>
      </div>
    </div>
    <p v-if="catalogStore.error && !catalogStore.dialogs.service.open" class="admin-list-page__error" role="alert">{{ catalogStore.error }}</p>
    <div v-if="catalogStore.loading.services" class="admin-list-page__state">正在加载服务...</div>
    <div v-else class="admin-table">
      <header class="admin-table__row admin-table__row--head">
        <span>标题</span>
        <span>时长</span>
        <span>会员价</span>
        <span>状态</span>
        <span>操作</span>
      </header>
      <p v-if="!filteredServices.length" role="status" class="admin-list-page__state">没有符合条件的服务</p>
      <article v-for="item in filteredServices" :key="item.id" class="admin-table__row">
        <span data-label="标题">{{ item.title }}<small>{{ categoryName[item.category] }}</small></span>
        <span data-label="时长">{{ item.duration_minutes }} 分钟</span>
        <span data-label="会员价">¥{{ item.member_price }}</span>
        <span data-label="状态">{{ getPublishStatusLabel(item.status) }}</span>
        <div class="admin-table__actions">
          <button type="button" @click="edit(item)">编辑</button>
          <RemoveCatalogItem :item="item" label="删除/下架" :disabled="catalogStore.saving.service"
            :action="catalogStore.removeService" />
        </div>
      </article>
    </div>

    <ServiceFormDialog
      v-model="catalogStore.dialogs.service.open"
      :initial-value="catalogStore.dialogs.service.item"
      :refreshing="catalogStore.loading.services"
      :submitting="catalogStore.saving.service"
      :save-error="saveError" :conflict="conflict" @reload="reloadOpen = true"
      @submit="submitService"
    />
    <ConfirmDialog :open="reloadOpen" title="重新载入服务？" desc="将丢弃本次编辑，载入最新的服务资料。"
      confirm-label="重新载入" @confirm="reloadService" @cancel="reloadOpen = false" />
  </section>
</template>

<style scoped>
.admin-list-page {
  display: grid;
  gap: 20px;
}

.admin-list-page__header,
.admin-list-page__filters,
.admin-table__row,
.admin-table__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.admin-list-page__meta {
  color: #866549;
}

.admin-table small { display: block; color: #52675c; }
.admin-list-page__filters input, .admin-list-page__filters select {
  min-height: 40px;
  padding: 0 12px;
  border: 1px solid #d8cbbd;
  border-radius: 999px;
}

.admin-list-page__state,
.admin-list-page__error {
  padding: 16px;
  border-radius: 16px;
  background: #f6efe6;
}

.admin-list-page__error {
  color: #b15b38;
}

.admin-table {
  display: grid;
  border-radius: 20px;
  overflow: hidden;
}

.admin-table__row {
  padding: 16px 18px;
  background: #fff7ef;
}

.admin-table__row--head {
  background: #eadfd1;
  font-weight: 600;
}

.admin-table__actions button,
.button-primary {
  min-height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: 999px;
}

.button-primary {
  background: #29211b;
  color: #fff;
}
</style>
