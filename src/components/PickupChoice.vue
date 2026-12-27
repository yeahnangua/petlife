<script setup>
import { ref } from 'vue'
import IconSvg from './IconSvg.vue'

defineProps({ stores: { type: Array, required: true }, disabled: Boolean })
const storeId = defineModel('storeId', { type: String })
const name = defineModel('name', { type: String })
const phone = defineModel('phone', { type: String })
const form = ref(null)

defineExpose({ validate: () => form.value.reportValidity() })
</script>

<template>
  <form ref="form" class="choice" @submit.prevent>
    <h2>选择自提门店</h2>
    <p>收到备货完成通知后，凭订单里的自提码到店取货。</p>
    <fieldset :disabled="disabled" aria-label="自提门店">
      <label v-for="store in stores" :key="store.id" class="branch">
        <input v-model="storeId" required type="radio" name="pickup" :value="store.id" />
        <span>
          <strong>{{ store.name }}</strong>
          {{ store.address }}
          <small><IconSvg name="clock" :size="14" />{{ store.business_hours }}</small>
        </span>
      </label>
    </fieldset>
    <div class="contact">
      <label>提货人<input v-model.trim="name" required autocomplete="name" maxlength="50"
        :disabled="disabled" placeholder="姓名" pattern=".*\S.*" /></label>
      <label>联系电话<input v-model.trim="phone" type="tel" required autocomplete="tel" maxlength="24"
        :disabled="disabled" placeholder="手机号或座机" pattern="\+?[0-9 \(\)\-]{7,24}" /></label>
    </div>
  </form>
</template>

<style scoped>
.choice, fieldset, .branch span, .contact label { display: grid; gap: 10px; min-width: 0; }
h2 { font-size: 17px; }
p { font-size: 13px; color: var(--color-text-soft); }
fieldset { border: 0; padding: 0; margin: 4px 0; }
.branch { cursor: pointer; display: grid; grid-template-columns: 20px 1fr; gap: 9px; border: 1px solid var(--color-border); border-radius: 17px; padding: 14px; }
.branch:has(:checked) { background: var(--color-primary-tint); border-color: var(--brand-orange); }
.branch input { appearance: auto; width: 18px; height: 18px; margin: 2px 0; accent-color: var(--color-primary); }
.branch span { gap: 4px; font-size: 13px; color: var(--color-text-soft); overflow-wrap: anywhere; }
.branch strong { color: var(--color-text); font-size: 15px; }
small { display: flex; gap: 5px; align-items: center; font-size: 13px; }
.contact { display: grid; grid-template-columns: 2fr 3fr; gap: 10px; font-size: 14px; font-weight: 600; }
.contact input { font-size: 16px; font-weight: 400; width: 100%; min-width: 0; padding: 11px 9px; border: 1px solid var(--color-border); border-radius: 12px; }
@media (max-width: 360px) { .contact { grid-template-columns: 1fr; } }
</style>
