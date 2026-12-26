<script setup>
import BottomSheet from './BottomSheet.vue'
import Stepper from './Stepper.vue'
import PriceText from './PriceText.vue'

const quantity = defineModel('quantity', { type: Number, required: true })
defineProps({
  product: { type: Object, required: true },
  open: Boolean, busy: Boolean, complete: Boolean, soldOut: Boolean,
  selectedSpecs: { type: Object, required: true },
  selectedSpecLabel: String,
  action: String
})
defineEmits(['choose', 'confirm', 'close'])
</script>

<template>
  <BottomSheet :open="open" title="选择规格" @close="!busy && $emit('close')" >
    <div class="sheet-product">
      <img :src="product.images?.[0] || product.cover" :alt="product.title" class="sheet-product__thumb" />
      <div class="sheet-product__info">
        <strong>{{ product.title }}</strong>
        <PriceText :value="product.memberPrice ?? product.price" size="lg" />
        <span v-if="product.stock != null">库存 {{ product.stock }} 件</span>
        <p class="sheet-product__label">{{ selectedSpecLabel || '请选择完整规格' }}</p>
      </div>
    </div>

    <slot />
    <div v-for="group in product.specs" :key="group.group" class="sheet-spec">
      <h4 class="sheet-spec__name">{{ group.group }}</h4>
      <div class="sheet-spec__options">
        <button
          v-for="option in group.options"
          :key="option"
          type="button"
          class="sheet-spec__option"
          :class="{ 'sheet-spec__option--active': selectedSpecs[group.group] === option }"
          :aria-pressed="selectedSpecs[group.group] === option"
          @click="$emit('choose', group.group, option)"
        >
          {{ option }}
        </button>
      </div>
    </div>

    <div class="sheet-quantity">
      <h4 class="sheet-spec__name">购买数量</h4>
      <Stepper v-model="quantity" :max="product.stock ?? 99" />
    </div>

    <button
      type="button"
      class="button-primary sheet-confirm"
      :disabled="!complete || soldOut || busy"
      @click="$emit('confirm')"
    >
      {{ busy ? '请稍候…' : soldOut ? '已售罄' : action === 'buy' ? '立即购买' : action === 'add' ? '加入购物车' : action === 'edit' ? '保存更改' : '确定' }}
    </button>
  </BottomSheet>
</template>

<style scoped>
.sheet-quantity { display: flex; align-items: center; justify-content: space-between; margin-top: var(--space-4); }
.sheet-quantity .sheet-spec__name { margin: 0; }
/* ---------- 规格弹层 ---------- */
.sheet-product {
  display: flex;
  gap: var(--space-3);
  padding-bottom: var(--space-4);
  border-bottom: 1px solid var(--color-divider);
}

.sheet-product__thumb {
  width: 76px;
  height: 76px;
  border-radius: var(--radius-md);
  object-fit: cover;
  background: var(--color-surface-warm);
}

.sheet-product__info {
  display: grid;
  align-content: center;
  gap: 4px;
}

.sheet-product__label {
  color: var(--color-text-mute);
  font-size: var(--text-sm);
}

.sheet-spec {
  padding: var(--space-4) 0;
}

.sheet-spec__name {
  margin-bottom: var(--space-3);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  color: var(--color-text-soft);
}

.sheet-spec__options {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.sheet-spec__option {
  min-height: 38px;
  padding: 0 var(--space-4);
  border: 1.5px solid var(--color-border-soft);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-text-soft);
  font-size: var(--text-sm);
  transition: all var(--dur-base) var(--ease-out);
}

.sheet-spec__option--active {
  border-color: var(--color-primary-deep);
  background: var(--color-primary-deep);
  color: var(--color-text-invert);
  font-weight: var(--weight-semibold);
}

.sheet-confirm {
  width: 100%;
  margin-top: var(--space-3);
}
</style>
