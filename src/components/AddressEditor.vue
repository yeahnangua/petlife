<script setup>
import { computed, reactive, ref } from 'vue'
import FormField from './FormField.vue'
import { createAddress, updateAddress } from '@/api/user'
import { adaptAddress } from '@/adapters/profile'

const props = defineProps({
  address: { type: Object, default: () => ({}) },
  first: Boolean,
  confirmLabel: { type: String, default: '保存地址' }
})
const emit = defineEmits(['saved', 'cancel', 'busy', 'reload'])
const saving = ref(false)
const error = ref('')
const outdated = ref(false)
const form = reactive({
  name: '', phone: '', region: '', detail: '', tag: '', isDefault: props.first,
  ...props.address
})
const phone = computed(() => form.phone.trim().replace(/[ ()-]/g, ''))
const phoneError = computed(() => form.phone && !/^\+?\d{7,15}$/.test(phone.value)
  ? '请填写可联系的手机号或座机号' : '')
const canSubmit = computed(() => !outdated.value && !phoneError.value &&
  [form.name, form.phone, form.region, form.detail].every(value => value.trim()))

async function submitForm() {
  if (!canSubmit.value || saving.value) return
  saving.value = true
  emit('busy', true)
  error.value = ''
  try {
    const payload = {
      receiver_name: form.name.trim(),
      receiver_phone: phone.value,
      region: form.region.trim(),
      detail_address: form.detail.trim(),
      tag: form.tag.trim(),
      is_default: form.isDefault
    }
    const result = props.address.id
      ? await updateAddress(props.address.id, { ...payload, revision: props.address.revision })
      : await createAddress(payload)
    emit('saved', adaptAddress(result.item), result.list?.map(adaptAddress))
  } catch (reason) {
    outdated.value = [404, 409].includes(reason.status)
    error.value = reason.message || '地址保存失败，请重试'
  } finally {
    saving.value = false
    emit('busy', false)
  }
}
</script>

<template>
  <form class="aform" @submit.prevent="submitForm">
    <fieldset :disabled="saving">
      <div class="aform__card">
        <FormField label="收货人" required>
          <input v-model="form.name" name="receiver" autocomplete="shipping name" maxlength="50" required placeholder="例如 拾柒" />
        </FormField>

        <FormField label="联系电话" required :error="phoneError">
          <input v-model="form.phone" type="tel" name="phone" autocomplete="shipping tel" maxlength="24" required placeholder="例如 13527882788" />
        </FormField>

        <FormField label="所在地区" required>
          <input v-model="form.region" autocomplete="shipping address-level2" maxlength="100" required placeholder="例如 上海市 静安区 南京西路街道" />
        </FormField>

        <FormField label="详细地址" required>
          <textarea v-model="form.detail" autocomplete="shipping street-address" maxlength="200" required rows="3" placeholder="例如 梅园里小区 12 号 3B 室" />
        </FormField>

        <FormField label="地址标签" hint="方便区分，比如 家 / 公司">
          <input v-model="form.tag" maxlength="16" placeholder="例如 家" />
        </FormField>

        <button
          type="button"
          class="aform__default" role="switch" :aria-checked="form.isDefault"
          :disabled="address.isDefault || first"
          :class="{ 'aform__default--on': form.isDefault }"
          @click="form.isDefault = !form.isDefault"
        >
          <span class="aform__default-info">
            <strong>设为默认地址</strong>
            <small>{{ first ? '首个地址自动设为默认' : address.isDefault ? '如需更换，请在其他地址中设为默认' : '下单时优先使用这个地址' }}</small>
          </span>
          <span class="aform__switch" :class="{ 'aform__switch--on': form.isDefault }">
            <i class="aform__switch-knob" />
          </span>
        </button>

        <p v-if="error" class="aform__error" role="alert">{{ error }}</p>
      </div>
    </fieldset>

    <button v-if="outdated" class="button-secondary" type="button" @click="emit('reload')">
      放弃修改并刷新地址
    </button>
    <div class="aform__actions">
      <button type="button" class="button-secondary aform__cancel" :disabled="saving" @click="emit('cancel')">取消</button>
      <button
        type="submit"
        class="button-primary aform__save"
        :disabled="saving || !canSubmit"
      >
        {{ saving ? '保存中…' : confirmLabel }}
      </button>
    </div>
  </form>
</template>

<style scoped>
fieldset { border: 0; min-width: 0; margin: 0; padding: 0; }
.aform__default:disabled { cursor: default; }
.aform__card {
  display: grid;
  gap: var(--space-5);
  padding: 2px;
  border-radius: var(--radius-xl);
}

.aform__default {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--radius-md);
  background: var(--color-surface-soft);
  border: 1px solid var(--color-border-soft);
  text-align: left;
  transition: border-color var(--dur-base) var(--ease-out);
}

.aform__default--on {
  border-color: var(--color-primary-soft);
  background: var(--color-primary-tint);
}

.aform__default-info {
  display: grid;
  gap: 2px;
}

.aform__default-info strong {
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.aform__default-info small {
  color: var(--color-text-mute);
  font-size: var(--text-xs);
}

.aform__switch {
  position: relative;
  width: 44px;
  height: 26px;
  flex-shrink: 0;
  border-radius: var(--radius-full);
  background: var(--color-border);
  transition: background-color var(--dur-base) var(--ease-out);
}

.aform__switch--on {
  background: var(--color-primary-deep);
}

.aform__switch-knob {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 20px;
  height: 20px;
  border-radius: var(--radius-full);
  background: #fff;
  box-shadow: var(--shadow-sm);
  transition: transform var(--dur-base) var(--ease-spring);
}

.aform__switch--on .aform__switch-knob {
  transform: translateX(18px);
}

.aform__error {
  color: var(--color-danger);
  font-size: var(--text-sm);
}

.aform__actions {
  margin-top: var(--space-4);
  display: grid;
  grid-template-columns: 1fr 1.6fr;
  gap: var(--space-3);
}
</style>
