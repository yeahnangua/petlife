<script setup>
import CatalogEditor from './CatalogEditor.vue'

import { serviceCategories } from '../../../src/content/catalog'
import { computed, reactive, ref, watch } from 'vue'
import { generateServiceAiDraft } from '@/api/catalog'
import CatalogPhotos from './CatalogPhotos.vue'
import { petTypeOptions, publishStatusOptions } from '@/utils/enumLabels'

const props = defineProps({
  modelValue: Boolean,
  initialValue: {
    type: Object,
    default: null
  },
  submitting: Boolean,
  refreshing: Boolean,
  saveError: String,
  conflict: Boolean
})

const emit = defineEmits(['update:modelValue', 'submit', 'reload'])
const aiGenerating = ref(false)
const aiError = ref('')

const form = reactive({
  title: '',
  category: 'bath',
  subtitle: '',
  pet_type: 'cat',
  price: 0,
  member_price: 0,
  original_price: 0,
  duration_minutes: 60,
  badge: '',
  highlights_text: '',
  summary_text: '',
  notice_text: '',
  cover_url: '',
  status: 'active',
  image_urls: []
})

function listToText(list = []) {
  return list.join('\n')
}

function splitValues(value = '') {
  return value
    .split(/\n|,/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function getPetTypeLabel(value) {
  return petTypeOptions.find((item) => item.value === value)?.label || value
}

let generation = 0

const initial = ref('')
const dirty = computed(() => initial.value !== JSON.stringify(form))
const formError = ref('')

function syncForm(value = null) {
  formError.value = ''
  generation++
  aiGenerating.value = false
  form.category = value?.category ?? 'bath'
  form.title = value?.title ?? ''
  form.subtitle = value?.subtitle ?? ''
  form.pet_type = value?.pet_type ?? 'cat'
  form.price = value?.price ?? 0
  form.member_price = value?.member_price ?? 0
  form.original_price = value?.original_price ?? 0
  form.duration_minutes = value?.duration_minutes ?? 60
  form.badge = value?.badge ?? ''
  form.highlights_text = listToText(value?.highlights)
  form.summary_text = listToText(value?.summary)
  form.notice_text = listToText(value?.notice)
  form.cover_url = value?.cover_url ?? ''
  form.status = value?.status ?? 'active'
  form.image_urls = [...(value?.image_urls || [])]
  aiError.value = ''
  initial.value = JSON.stringify(form)
}

watch([() => props.modelValue, () => props.initialValue], ([open, value]) => {
  generation++
  if (open) syncForm(value)
}, { immediate: true })

function submitForm() {
  formError.value = form.cover_url ? '' : '请设置服务封面。'
  if (formError.value) return
  emit('submit', {
    category: form.category,
    title: form.title.trim(),
    subtitle: form.subtitle.trim(),
    pet_type: form.pet_type,
    price: Number(form.price),
    member_price: Number(form.member_price),
    original_price: Number(form.original_price),
    duration_minutes: Number(form.duration_minutes),
    badge: form.badge.trim(),
    highlights: splitValues(form.highlights_text),
    summary: splitValues(form.summary_text),
    notice: splitValues(form.notice_text),
    cover_url: form.cover_url.trim(),
    status: form.status,
    image_urls: form.image_urls
  })
}

function buildServiceAiContext() {
  return {
    title: form.title.trim(),
    subtitle: form.subtitle.trim(),
    pet_type: form.pet_type,
    pet_type_label: getPetTypeLabel(form.pet_type),
    price: Number(form.price),
    member_price: Number(form.member_price),
    original_price: Number(form.original_price),
    duration_minutes: Number(form.duration_minutes),
    badge: form.badge.trim(),
    highlights: splitValues(form.highlights_text),
    summary: splitValues(form.summary_text),
    notice: splitValues(form.notice_text)
  }
}

async function generateServiceIntro() {
  if (aiGenerating.value) return
  const original = JSON.stringify(form)
  const current = ++generation
  aiGenerating.value = true
  aiError.value = ''

  try {
    const data = await generateServiceAiDraft({
      service: buildServiceAiContext()
    })
    if (current !== generation) return
    if (JSON.stringify(form) !== original) {
      aiError.value = '生成期间资料有修改，已保留手动编辑的内容。'
      return
    }
    const draft = data.draft || {}
    form.highlights_text = Array.isArray(draft.highlights) ? listToText(draft.highlights) : ''
    form.summary_text = Array.isArray(draft.summary) ? listToText(draft.summary) : ''
    form.notice_text = Array.isArray(draft.notice) ? listToText(draft.notice) : ''
  } catch (requestError) {
    if (current !== generation) return
    aiError.value = requestError instanceof Error ? requestError.message : 'AI 服务资料生成失败'
  } finally {
    if (current === generation) aiGenerating.value = false
  }
}
</script>

<template>
  <CatalogEditor v-if="modelValue" kind="服务" :title="initialValue?.id ? '编辑服务' : '新增服务'"
    :dirty="dirty" :busy="submitting || refreshing" :lock-save="aiGenerating" :conflict="conflict"
    :save-error="formError || saveError" @reload="emit('reload')" @close="emit('update:modelValue', false)"
    @save="submitForm" @input="formError = ''">
    <h4>基本信息</h4>
    <label>
      <span>标题</span>
      <input required v-model="form.title" />
    </label>
    <label>
      <span>副标题</span>
      <input required v-model="form.subtitle" />
    </label>
    <label>
      <span>宠物类型</span>
      <select v-model="form.pet_type">
        <option v-for="item in petTypeOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
      </select>
    </label>
    <label>
      <span>状态</span>
      <select v-model="form.status">
        <option v-for="item in publishStatusOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
      </select>
    </label>
    <p v-if="initialValue?.status === 'active' && form.status === 'inactive'" class="catalog-warning dialog-card__full" role="status">
      下架后，该服务的排队和保留名额将立即结束。释放的名额将按顺序递补给其他服务的候补顾客。
    </p>
    <h4>定价（元）与时长</h4>
    <label>
      <span>价格</span>
      <input required v-model="form.price" type="number" min="0" />
    </label>
    <label>
      <span>会员价</span>
      <input required v-model="form.member_price" type="number" min="0" />
    </label>
    <label>
      <span>原价</span>
      <input required v-model="form.original_price" type="number" min="0" />
    </label>
    <label>
      <span>时长（分钟）</span>
      <input required v-model="form.duration_minutes" type="number" min="1" />
    </label>
    <label>
      <span>服务分类</span>
      <select v-model="form.category">
        <option v-for="item in serviceCategories" :key="item.id" :value="item.id">{{ item.label }}</option>
      </select>
    </label>
    <label>
      <span>角标文案</span>
      <input v-model="form.badge" />
    </label>
    <h4>服务介绍</h4>
    <section class="ai-helper dialog-card__full">
      <div>
        <strong>AI 服务资料生成</strong>
        <p>将替换亮点、摘要和注意事项，请核对后再保存。</p>
        <p v-if="aiError" role="alert">{{ aiError }}</p>
      </div>
      <button
        type="button"
        class="button-secondary"
        :disabled="aiGenerating"
        data-test="generate-service-ai"
        @click="generateServiceIntro"
      >
        {{ aiGenerating ? '生成中...' : 'AI 生成服务资料' }}
      </button>
    </section>
    <label class="dialog-card__full">
      <span>亮点</span>
      <textarea v-model="form.highlights_text" rows="3" placeholder="每行一条" data-test="service-highlights" />
    </label>
    <label class="dialog-card__full">
      <span>摘要</span>
      <textarea v-model="form.summary_text" rows="3" placeholder="每行一条" data-test="service-summary" />
    </label>
    <label class="dialog-card__full">
      <span>注意事项</span>
      <textarea v-model="form.notice_text" rows="3" placeholder="每行一条" data-test="service-notice" />
    </label>
    <h4>封面与图集</h4>
    <CatalogPhotos :key="initialValue?.id" v-model:cover="form.cover_url" v-model:images="form.image_urls"
      kind="服务" @update:cover="formError = ''" />
  </CatalogEditor>
</template>
