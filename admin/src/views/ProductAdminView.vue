<script setup>
import OperationPages from '@/components/OperationPages.vue'
import CatalogItemLabel from '@/components/CatalogItemLabel.vue'
import StatusTag from '@/components/StatusTag.vue'
import { useCatalogPage } from '@/composables/useCatalogPage'
import InventoryDialog from '@/components/InventoryDialog.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import RemoveCatalogItem from '@/components/RemoveCatalogItem.vue'
import { computed, onMounted, ref } from 'vue'
import ProductFormDialog from '@/components/ProductFormDialog.vue'
import { useCatalogStore } from '@/stores/catalog'
import {
  getStockStatusLabel,
  publishStatusFilterOptions
} from '@/utils/enumLabels'

const catalogStore = useCatalogStore()
const { pages, rows, busy, error, notice, query, search, statusFilter, latest, reloading, remove, refresh, goPage, stock } = useCatalogPage('product')
const inventoryId = ref('')
const reloadOpen = ref(false)
const conflict = ref(false)
const saveError = ref('')
const categoryNameById = computed(() => {
  return new Map(catalogStore.categories.map((item) => [item.id, item.name]))
})

function edit(item = null) {
  catalogStore.error = ''
  conflict.value = false
  saveError.value = ''
  catalogStore.openDialog('product', item)
}

async function reloadProduct() {
  reloadOpen.value = false
  const item = catalogStore.dialogs.product.item
  try {
    const current = await latest(item.id)
    if (catalogStore.dialogs.product.open && catalogStore.dialogs.product.item === item) {
      edit(current)
      refresh()
    }
  } catch (error) {
    if (catalogStore.dialogs.product.item === item) saveError.value = error.message
  }
}

async function submitProduct(payload) {
  const item = catalogStore.dialogs.product.item
  saveError.value = ''
  try {
    await catalogStore.saveProduct(item ? { ...payload, revision: item.revision } : payload, item?.id)
    await refresh()
  } catch (error) {
    conflict.value = error.code === 40901
    saveError.value = error.message
  }
}

onMounted(() => {
  catalogStore.fetchCategories().catch(() => {})
})
</script>

<template>
  <section class="admin-list-page">
    <div class="admin-list-page__header">
      <div>
        <p class="admin-list-page__meta">商品管理</p>
        <h2 tabindex="-1">商品与库存<span v-if="pages && !busy && !error" class="catalog-count"> · {{ pages.total }} 件</span></h2>
      </div>
      <div class="admin-list-page__filters">
        <input v-model="query" maxlength="100" @keydown.enter="search" type="search" aria-label="搜索商品" placeholder="搜索名称、分类或编号" />
        <select v-model="stock" aria-label="库存筛选">
          <option value="">全部库存</option>
          <option value="soldOut">在售缺货</option>
          <option value="low">在售低库存</option>
          <option value="waiting">有人等到货</option>
        </select>
        <select v-model="statusFilter" aria-label="商品状态" :disabled="!!stock">
          <option v-for="item in publishStatusFilterOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
        <button type="button" class="button-primary" @click="edit()">新增商品</button>
      </div>
    </div>
    <p v-if="notice" role="status" class="catalog-notice">{{ notice }}</p>
    <p v-if="catalogStore.error && !catalogStore.dialogs.product.open" class="admin-list-page__error" role="alert">{{ catalogStore.error }}</p>
    <p v-if="error" role="alert" class="admin-list-page__error">
      {{ error }} <button type="button" @click="refresh">重新加载</button>
    </p>
    <div v-else-if="busy" role="status" class="admin-list-page__state">正在查询商品…</div>
    <p v-else-if="!rows.length" role="status" class="admin-list-page__state">没有符合条件的商品</p>
    <div v-else class="admin-table">
      <header class="admin-table__row admin-table__row--head">
        <span>标题</span>
        <span>分类</span>
        <span>库存</span>
        <span>状态</span>
        <span>操作</span>
      </header>
      <article v-for="item in rows" :key="item.id" class="admin-table__row">
        <CatalogItemLabel :item="item" :note="'¥' + (item.member_price ?? item.price)" />
        <span data-label="分类">{{ categoryNameById.get(item.category_id) || item.category_slug }}</span>
        <span data-label="库存" :class="{ warning: item.low_stock || !item.stock }">
          <button class="stock-link" type="button" :aria-description="item.title" @click="inventoryId = item.id">
            <b>{{ item.stock }} 件 · {{ item.low_stock ? '低库存' : getStockStatusLabel(item.stock ? item.stock_status : 'soldOut') }}</b>
            <span>调库存 / 查流水</span>
          </button>
          <strong v-if="item.waiting_count"> · {{ item.waiting_count }} 人等到货</strong>
        </span>
        <span data-label="状态"><StatusTag :status="item.status" /></span>
        <div class="admin-table__actions">
          <button type="button" @click="edit(item)">编辑</button>
          <RemoveCatalogItem :item="item" label="删除/下架" :disabled="catalogStore.saving.product"
            description="有关联订单、购物车、收藏、到货提醒或库存调整时只下架。否则会永久删除。" :action="remove" />
        </div>
      </article>
    </div>
    <OperationPages v-if="!busy && !error && pages?.totalPages > 1" :pages="pages" @change="goPage" />

    <InventoryDialog v-if="inventoryId" :id="inventoryId" @close="inventoryId = ''" @changed="refresh" />
    <ProductFormDialog
      v-model="catalogStore.dialogs.product.open"
      :initial-value="catalogStore.dialogs.product.item"
      :categories="catalogStore.categories"
      :submitting="catalogStore.saving.product || reloading"
      :save-error="saveError" :conflict="conflict" @reload="reloadOpen = true"
      @submit="submitProduct"
    />
    <ConfirmDialog :open="reloadOpen" title="重新载入商品？" desc="这会丢弃当前草稿，载入最新资料和库存。"
      confirm-label="重新载入" @confirm="reloadProduct" @cancel="reloadOpen = false" />
  </section>
</template>

<style scoped>
.stock-link { display: grid; min-height: 44px; text-align: left; padding: 0; border: 0; background: none; }
.stock-link span { color: #246148; font-size: 12px; text-decoration: underline; text-underline-offset: 3px; }
.warning { color: #9d431e; font-weight: 650; }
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

.admin-list-page__filters input[type=search],
.admin-list-page__filters select {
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
  color: #843c22;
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
