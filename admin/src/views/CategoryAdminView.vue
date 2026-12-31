<script setup>
import StatusTag from '@/components/StatusTag.vue'
import RemoveCatalogItem from '@/components/RemoveCatalogItem.vue'
import { onMounted } from 'vue'
import CategoryFormDialog from '@/components/CategoryFormDialog.vue'
import { useCatalogStore } from '@/stores/catalog'
import { getEnabledLabel, getPetTypeLabel } from '@/utils/enumLabels'

const catalogStore = useCatalogStore()

async function loadPage() {
  await catalogStore.fetchCategories()
}

async function submitCategory(payload) {
  const id = catalogStore.dialogs.category.item?.id ?? null
  await catalogStore.saveCategory(payload, id).catch(() => {})
}

onMounted(() => {
  loadPage().catch(() => {})
})
</script>

<template>
  <section class="admin-list-page">
    <div class="admin-list-page__header">
      <h2>分类列表<span v-if="!catalogStore.loading.categories && !catalogStore.error" class="catalog-count"> · {{ catalogStore.categories.length }} 个</span></h2>
      <button type="button" class="button-primary" @click="catalogStore.openDialog('category')">新增分类</button>
    </div>
    <p v-if="catalogStore.error" class="admin-list-page__error" role="alert">{{ catalogStore.error }}</p>
    <div v-if="catalogStore.loading.categories" class="admin-list-page__state">正在加载分类...</div>
    <div v-else class="admin-table">
      <header class="admin-table__row admin-table__row--head">
        <span>名称</span>
        <span>分类标识</span>
        <span>宠物类型</span>
        <span>状态</span>
        <span>操作</span>
      </header>
      <article v-for="item in catalogStore.categories" :key="item.id" class="admin-table__row">
        <span data-label="名称">{{ item.name }}</span>
        <span data-label="分类标识">{{ item.slug }}</span>
        <span data-label="宠物类型">{{ getPetTypeLabel(item.pet_type) }}</span>
        <span data-label="状态"><StatusTag :status="item.is_enabled ? 'active' : 'inactive'" :label="getEnabledLabel(item.is_enabled)" /></span>
        <div class="admin-table__actions">
          <button type="button" @click="catalogStore.openDialog('category', item)">编辑</button>
          <RemoveCatalogItem :item="item" label="删除" :disabled="catalogStore.saving.category"
            :action="catalogStore.removeCategory" />
        </div>
      </article>
    </div>

    <CategoryFormDialog
      v-model="catalogStore.dialogs.category.open"
      :initial-value="catalogStore.dialogs.category.item"
      :submitting="catalogStore.saving.category"
      @submit="submitCategory"
    />
  </section>
</template>
