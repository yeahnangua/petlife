<script setup>
import { computed } from 'vue'
import { useCatalogStore } from '@/stores/catalog'
import EmptyState from './EmptyState.vue'
import IconSvg from './IconSvg.vue'

const props = defineProps({ activeId: String })
const emit = defineEmits(['update', 'reset'])
const store = useCatalogStore()
const invalid = computed(() => props.activeId && !store.categoryName)
const actions = {
  category: ['清除分类', { category: '' }],
  price: ['不限价格', { minPrice: '', maxPrice: '' }],
  stock: ['包含暂时缺货的商品', { available: '' }],
  drops: ['不限近期降价', { drops: '' }],
  keyword: ['清除关键词', { q: '' }]
}
const options = computed(() => store.productAlternatives.flatMap(({ kind, count, keyword }) => {
  const choice = kind === 'split' && keyword ? ['分开搜「' + keyword + '」', { q: keyword }] : actions[kind]
  return Array.isArray(choice) && count > 0 ? [{ kind, count, label: choice[0], changes: choice[1] }] : []
}))
</script>

<template>
  <section v-if="options.length" class="recovery">
    <div class="intro">
      <div class="symbol"><IconSvg name="search" :size="27" /></div>
      <div>
        <h3 role="status">{{ invalid ? '这个分类已失效' : '没有完全匹配的商品' }}</h3>
        <p>试试只改一个条件，其他选择都会保留。</p>
      </div>
    </div>
    <div class="choices">
      <button v-for="action in options" :key="action.kind" type="button" @click="emit('update', action.changes)">
        <strong>{{ action.label }}</strong>
        <span>{{ action.count }} 件 <IconSvg name="arrow-right" :size="16" /></span>
      </button>
    </div>
  </section>
  <EmptyState v-else icon="box"
    :title="invalid ? '这个分类已失效' : '暂时没有符合筛选的商品'"
    description="换个分类或者宠物类型试试看。" :action-label="activeId ? '清除分类' : '清空筛选'"
    @action="activeId ? emit('update', { category: '' }) : emit('reset')" />
</template>

<style scoped>
.recovery { display: grid; justify-self: center; width: min(100%, 640px); padding: clamp(18px, 4vw, 34px);
  margin-block: 16px; gap: 22px; background: #fff1e4; border-radius: 26px; }
.intro, .choices button, .choices span { display: flex; align-items: center; gap: 12px; }
.symbol { background: #ffdbbf; color: #8c3617; width: 52px; height: 52px; flex: none; border-radius: 50%;
  display: grid; place-items: center; }
h3 { font-size: clamp(17px, 3vw, 22px); }
p { font-size: 14px; margin-top: 3px; color: var(--color-text-soft); }
.choices { display: grid; gap: 8px; }
.choices button { border: 1px solid transparent; background: white; border-radius: 15px; padding: 15px 18px;
  text-align: left; font-size: 15px; justify-content: space-between; }
.choices button:hover { border-color: var(--color-primary); }
.choices span { white-space: nowrap; color: var(--color-primary); font-size: 14px; gap: 6px; font-weight: 650; }
@media (max-width: 400px) {
  .symbol { display: none; }
  .choices button { font-size: 14px; padding: 14px 11px; }
}
</style>
