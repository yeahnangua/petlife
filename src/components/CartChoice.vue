<script setup>
import { computed, ref } from 'vue'
import { useCartStore } from '@/stores/cart'
import PurchaseSheet from './PurchaseSheet.vue'

const props = defineProps({ item: { type: Object, required: true } })
const emit = defineEmits(['close'])
const cart = useCartStore()
const { product, quantity: original, specKey } = props.item
const selection = specKey.split('|')
const specs = ref(Object.fromEntries(product.specs.map((group, i) => [
  group.group, group.options.includes(selection[i]) ? selection[i] : ''
])))
const quantity = ref(Math.min(original, product.stock))
const values = computed(() => product.specs.map(group => specs.value[group.group]))
const chosen = computed(() => values.value.every(Boolean))
const merge = computed(() => chosen.value && cart.items.find(row =>
  row.id !== props.item.id && row.productId === product.id && row.specKey === (values.value.join('|') || '默认规格')))
const total = computed(() => quantity.value + (merge.value?.quantity || 0))
const error = ref('')

async function save() {
  if (cart.submitting || !chosen.value || total.value > product.stock) return
  try {
    await cart.changeSpec(props.item, values.value, quantity.value, merge.value)
    emit('close')
  } catch (err) {
    error.value = err.message
  }
}
</script>

<template>
  <PurchaseSheet open :product="product" v-model:quantity="quantity" action="edit" :busy="cart.submitting"
    :selected-specs="specs" :selected-spec-label="chosen ? values.join(' · ') || '默认规格' : ''"
    :complete="chosen && total <= product.stock" @choose="(name, value) => specs[name] = value"
    @confirm="save" @close="emit('close')">
    <p>原规格 {{ item.specLabel }} × {{ original }}{{ original > product.stock ? '，当前可购数量已减少' : '' }}</p>
    <p v-if="merge" role="status">购物车已有 {{ merge.quantity }} 件相同规格，将合并为 {{ total }} 件，{{ merge.selected || item.selected ? '合并后勾选' : '合并后不勾选' }}。</p>
    <p v-if="total > product.stock" role="alert">合计超过库存，请减少数量。</p>
    <p v-if="error" role="alert">{{ error }}</p>
  </PurchaseSheet>
</template>

<style scoped>
p { color: var(--color-text-soft); font-size: 14px; margin-top: 10px; }
[role=status] { color: var(--color-primary-deep); padding: 10px; border-radius: 12px; background: var(--color-primary-tint); }
[role=alert] { color: var(--color-danger); }
</style>
