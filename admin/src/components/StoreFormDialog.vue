<script setup>
import { ref, watch } from 'vue'
import UploadImageField from '@/components/UploadImageField.vue'
import CatalogEditor from './CatalogEditor.vue'
import { publishStatusOptions } from '@/utils/enumLabels'

const props = defineProps({ modelValue: Boolean, initialValue: Object, submitting: Boolean, saveError: String, conflict: Boolean })
const emit = defineEmits(['update:modelValue', 'submit', 'reload'])
const form = ref({})
const baseline = ref('')
const error = ref('')
watch([() => props.modelValue, () => props.initialValue], ([open, value]) => {
  if (!open) return
  form.value = {
    name: value?.name || '', phone: value?.phone || '', address: value?.address || '',
    business_hours: value?.business_hours || '', cover_url: value?.cover_url || '',
    status: value?.status || 'active', pickup_enabled: Boolean(value?.pickup_enabled),
    revision: value?.revision
  }
  baseline.value = JSON.stringify(form.value)
  error.value = ''
}, { immediate: true })

function submit() {
  if (!form.value.cover_url.trim()) {
    error.value = '请添加门店封面'
    return
  }
  error.value = ''
  emit('submit', { ...form.value })
}
</script>

<template>
  <CatalogEditor v-if="modelValue" kind="门店" :title="initialValue?.id ? '编辑门店' : '新增门店'"
    :busy="submitting" :save-error="error || saveError" :conflict="conflict"
    :dirty="JSON.stringify(form) !== baseline" @close="emit('update:modelValue', false)"
    @save="submit" @reload="emit('reload')">
    <label><span>门店名称</span><input v-model.trim="form.name" required /></label>
    <label><span>联系电话</span><input v-model.trim="form.phone" type="tel" required /></label>
    <label class="dialog-card__full"><span>门店地址</span><textarea v-model.trim="form.address" rows="2" required /></label>
    <label><span>营业时间</span><input v-model.trim="form.business_hours" required /></label>
    <label><span>状态</span>
      <select v-model="form.status">
        <option v-for="item in publishStatusOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
      </select>
    </label>
    <p v-if="initialValue?.status === 'active' && form.status === 'inactive'" class="catalog-warning dialog-card__full" role="status">
      下架后，该店所有时段的排队和保留名额将立即结束。
    </p>
    <section class="pickup dialog-card__full">
      <label><input v-model="form.pickup_enabled" type="checkbox" />接受到店自提</label>
      <p>营业中的门店可接收免运费自提订单。商品共用商城库存，备货后通知顾客凭码取货。关闭开关不影响已接订单。</p>
    </section>
    <UploadImageField v-model="form.cover_url" label="门店封面" class="dialog-card__full" @update:model-value="error = ''" />
  </CatalogEditor>
</template>

<style scoped>
.pickup { display: grid; gap: 8px; background: #eef5eb; border-radius: 14px; padding: 16px; }
.pickup label { display: flex; align-items: center; gap: 8px; }
.pickup label input[type=checkbox] { width: 19px; height: 19px; padding: 0; accent-color: #1a4a34; }
.pickup p { font-size: 14px; color: #395641; }
</style>
