<script setup>
import RemoveCatalogItem from '@/components/RemoveCatalogItem.vue'
import WaitlistReview from '@/components/WaitlistReview.vue'
import { computed, onMounted, ref, watch } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import TimeSlotFormDialog from '@/components/TimeSlotFormDialog.vue'
import { useCatalogStore } from '@/stores/catalog'
import { enabledFilterOptions, getEnabledLabel } from '@/utils/enumLabels'

const catalogStore = useCatalogStore()
const review = ref(null)
const enabledFilter = ref('all')
const editor = computed(() => catalogStore.dialogs.timeSlot)
const conflict = ref(false)
const reloadOpen = ref(false)
const busy = computed(() => catalogStore.loading.timeSlots || catalogStore.saving.timeSlot)

watch(() => editor.value.open, () => {
  conflict.value = false
  catalogStore.error = ''
})

const filteredTimeSlots = computed(() => {
  if (enabledFilter.value === 'all') {
    return catalogStore.timeSlots
  }

  return catalogStore.timeSlots.filter((item) => String(item.is_enabled) === enabledFilter.value)
})

async function loadPage() {
  reloadOpen.value = false
  const id = editor.value.open && editor.value.item?.id
  try {
    const slots = await catalogStore.fetchTimeSlots()
    if (!id) return
    const latest = slots.find(item => item.id === id)
    if (latest) {
      catalogStore.openDialog('timeSlot', latest)
      conflict.value = false
    } else {
      catalogStore.error = '时段已被删除，请关闭编辑窗口。'
    }
  } catch {
    // The list or the editor displays the catalog store's error.
  }
}

async function submitTimeSlot(payload) {
  await catalogStore.saveTimeSlot(payload, editor.value.item?.id, review.value.ask).catch(error => {
    conflict.value = error.code === 40912 || error.status === 404
  })
}

onMounted(loadPage)
</script>

<template>
  <section class="admin-list-page">
    <div class="admin-list-page__header">
      <div>
        <p class="admin-list-page__meta">时段管理</p>
        <h2>预约时段和容量</h2>
      </div>
      <div class="admin-list-page__filters">
        <select aria-label="时段状态" v-model="enabledFilter">
          <option v-for="item in enabledFilterOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
        <button type="button" class="button-secondary" :disabled="busy" @click="loadPage">刷新</button>
        <button type="button" class="button-primary" :disabled="busy" @click="catalogStore.openDialog('timeSlot')">新增时段</button>
      </div>
    </div>
    <p v-if="catalogStore.error && !editor.open" class="admin-list-page__error" role="alert">{{ catalogStore.error }}</p>
    <div v-if="catalogStore.loading.timeSlots" class="admin-list-page__state">正在加载时段...</div>
    <div v-else class="admin-table">
      <header class="admin-table__row admin-table__row--head">
        <span>标签</span>
        <span>时间</span>
        <span>默认容量</span>
        <span>状态</span>
        <span>操作</span>
      </header>
      <article v-for="item in filteredTimeSlots" :key="item.id" class="admin-table__row">
        <span data-label="标签">{{ item.label }}</span>
        <span data-label="时间">{{ item.start_time }} - {{ item.end_time }}</span>
        <span data-label="默认容量">{{ item.capacity }}</span>
        <span data-label="状态">{{ getEnabledLabel(item.is_enabled) }}</span>
        <div class="admin-table__actions">
          <button type="button" :disabled="busy" @click="catalogStore.openDialog('timeSlot', item)">编辑</button>
          <RemoveCatalogItem :item="item" label="删除/停用" :disabled="catalogStore.saving.timeSlot"
            description="有预约或候补记录时将停用该时段，结束各店该时段的排队和保留名额。无记录时将永久删除。"
            :action="(id, revision) => catalogStore.removeTimeSlot(id, revision, review.ask)" />
        </div>
      </article>
    </div>

    <WaitlistReview ref="review" />
    <TimeSlotFormDialog
      v-model="editor.open"
      :initial-value="editor.item"
      :submitting="busy"
      :save-error="catalogStore.error" :conflict="conflict" @reload="reloadOpen = true"
      @submit="submitTimeSlot"
    />
    <ConfirmDialog :open="reloadOpen" title="重新载入时段？" desc="将丢弃未保存的修改，载入最新时段。"
      confirm-label="重新载入" @confirm="loadPage" @cancel="reloadOpen = false" />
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
  color: #913320;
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
.button-secondary,
.button-primary {
  min-height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: 999px;
}

.button-secondary { background: #e6eee6; color: #23523d; }
.button-primary {
  background: #29211b;
  color: #fff;
}
</style>
