<script setup>
import CatalogEditor from './CatalogEditor.vue'
import { vModal } from '@/utils/modal'
import SpecificationEditor from './SpecificationEditor.vue'
import { readSpecifications } from '@/utils/specifications'
import { computed, reactive, ref, watch } from 'vue'
import { generateProductAiDraft } from '@/api/catalog'
import UploadImageField from '@/components/UploadImageField.vue'
import {
  getPetTypeLabel,
  petTypeOptions,
  publishStatusOptions,
  stockStatusOptions
} from '@/utils/enumLabels'

const props = defineProps({
  modelValue: Boolean,
  initialValue: {
    type: Object,
    default: null
  },
  categories: {
    type: Array,
    default: () => []
  },
  saveError: String,
  conflict: Boolean,
  submitting: Boolean
})

const emit = defineEmits(['update:modelValue', 'submit', 'reload'])
let generation = 0
let specGeneration = 0
const introGenerating = ref(false)
const introAiError = ref('')
const specsAiOpen = ref(false)
const specsAiPrompt = ref('')
const specsAiError = ref('')
const specsAiPreview = ref('')
const specsGenerating = ref(false)

const form = reactive({
  category_id: '',
  title: '',
  subtitle: '',
  pet_type: 'cat',
  price: 0,
  member_price: 0,
  original_price: 0,
  stock: 0,
  stock_status: 'inStock',
  badge: '',
  tags_text: '',
  specs_text: '[]',
  summary_text: '',
  suitable_text: '',
  cover_url: '',
  status: 'active',
  image_urls: []
})

const selectedCategory = computed(() => {
  return props.categories.find((item) => item.id === form.category_id) ?? null
})

const introContextReady = computed(() => {
  return Boolean(
    selectedCategory.value?.name &&
      form.pet_type &&
      form.title.trim() &&
      form.subtitle.trim()
  )
})

const introContextText = computed(() => {
  const categoryName = selectedCategory.value?.name || '未选择分类'
  const petTypeLabel = getPetTypeLabel(form.pet_type) || '未选择宠物类型'
  const title = form.title.trim() || '未填写标题'
  const subtitle = form.subtitle.trim() || '未填写副标题'

  return `${categoryName} / ${petTypeLabel} / ${title} / ${subtitle}`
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

const initial = ref('')
const dirty = computed(() => initial.value !== JSON.stringify(form))
const formError = ref('')

function syncForm(value = null) {
  formError.value = ''
  form.category_id = value?.category_id ?? props.categories[0]?.id ?? ''
  form.title = value?.title ?? ''
  form.subtitle = value?.subtitle ?? ''
  form.pet_type = value?.pet_type ?? 'cat'
  form.price = value?.price ?? 0
  form.member_price = value?.member_price ?? 0
  form.original_price = value?.original_price ?? 0
  form.stock = value?.stock ?? 0
  form.stock_status = value?.stock_status ?? 'inStock'
  form.badge = value?.badge ?? ''
  form.tags_text = (value?.tags || []).join(', ')
  form.specs_text = JSON.stringify(value?.specs || [], null, 2)
  form.summary_text = listToText(value?.summary)
  form.suitable_text = value?.suitable_text ?? ''
  form.cover_url = value?.cover_url ?? ''
  form.status = value?.status ?? 'active'
  form.image_urls = [...(value?.image_urls || [])]
  generation++
  specGeneration++
  introGenerating.value = false
  introAiError.value = ''
  specsAiOpen.value = false
  specsAiPrompt.value = ''
  specsAiError.value = ''
  specsAiPreview.value = ''
  specsGenerating.value = false
  initial.value = JSON.stringify(form)
}

watch([() => props.modelValue, () => props.initialValue], ([open, value]) => {
  generation++
  if (open) syncForm(value)
}, { immediate: true })

watch(() => props.categories[0]?.id, id => {
  if (props.modelValue && id && !form.category_id) {
    form.category_id = id
    initial.value = JSON.stringify({ ...JSON.parse(initial.value), category_id: id })
  }
})

function buildProductAiContext() {
  return {
    category_id: form.category_id,
    category_name: selectedCategory.value?.name || '',
    pet_type: form.pet_type,
    pet_type_label: getPetTypeLabel(form.pet_type) || form.pet_type,
    title: form.title.trim(),
    subtitle: form.subtitle.trim(),
    price: Number(form.price),
    member_price: Number(form.member_price),
    original_price: Number(form.original_price),
    badge: form.badge.trim(),
    tags: splitValues(form.tags_text),
    summary: splitValues(form.summary_text),
    suitable_text: form.suitable_text.trim()
  }
}

async function generateIntro() {
  if (!introContextReady.value || introGenerating.value) {
    return
  }

  const current = ++generation
  const original = JSON.stringify(form)
  introGenerating.value = true
  introAiError.value = ''

  try {
    const data = await generateProductAiDraft({
      mode: 'intro',
      product: buildProductAiContext()
    })
    if (!props.modelValue || current !== generation) return
    if (JSON.stringify(form) !== original) {
      introAiError.value = '生成期间资料有修改，已保留手动编辑的内容。'
      return
    }
    const draft = data.draft || {}
    form.tags_text = Array.isArray(draft.tags) ? draft.tags.join(', ') : ''
    form.summary_text = Array.isArray(draft.summary) ? listToText(draft.summary) : ''
    form.suitable_text = draft.suitable_text || ''
  } catch (requestError) {
    if (current !== generation) return
    introAiError.value = requestError instanceof Error ? requestError.message : 'AI 介绍生成失败'
  } finally {
    if (current === generation) introGenerating.value = false
  }
}

function openSpecsAiDialog() {
  specsAiOpen.value = true
  specsAiError.value = ''
  specsAiPreview.value = ''
}

function closeSpecsAiDialog() {
  specGeneration++
  specsGenerating.value = false
  specsAiOpen.value = false
  specsAiError.value = ''
}

async function generateSpecsJson() {
  const prompt = specsAiPrompt.value.trim()

  if (!prompt) {
    specsAiError.value = '请输入规格描述'
    specsAiPreview.value = ''
    return
  }

  if (specsGenerating.value) {
    return
  }

  const current = ++specGeneration
  specsGenerating.value = true
  specsAiError.value = ''
  specsAiPreview.value = ''

  try {
    const data = await generateProductAiDraft({
      mode: 'specs',
      prompt,
      product: buildProductAiContext()
    })
    if (current !== specGeneration || !props.modelValue || !specsAiOpen.value) return
    const checked = readSpecifications(JSON.stringify(data.draft?.specs))
    if (!checked.normalized?.length) {
      specsAiError.value = checked.error || '未能生成可用规格，请补充描述后重试。'
      return
    }
    specsAiPreview.value = JSON.stringify(checked.normalized, null, 2)
  } catch (requestError) {
    if (current === specGeneration) specsAiError.value = requestError instanceof Error ? requestError.message : 'AI 规格生成失败'
  } finally {
    if (current === specGeneration) specsGenerating.value = false
  }
}

function applySpecs() {
  formError.value = ''
  form.specs_text = specsAiPreview.value
  closeSpecsAiDialog()
}

function submitForm() {
  const { normalized: specs, error } = readSpecifications(form.specs_text)
  formError.value = error || (form.cover_url ? '' : '请设置商品封面。')
  if (formError.value) return
  emit('submit', {
    category_id: form.category_id,
    title: form.title.trim(),
    subtitle: form.subtitle.trim(),
    pet_type: form.pet_type,
    price: Number(form.price),
    member_price: Number(form.member_price),
    original_price: Number(form.original_price),
    stock: Number(form.stock),
    stock_status: form.stock_status,
    badge: form.badge.trim(),
    tags: splitValues(form.tags_text),
    specs,
    summary: splitValues(form.summary_text),
    suitable_text: form.suitable_text.trim(),
    cover_url: form.cover_url.trim(),
    status: form.status,
    image_urls: form.image_urls
  })
}
</script>

<template>
  <CatalogEditor v-if="modelValue" kind="商品" :title="initialValue?.id ? '编辑商品' : '新增商品'"
    :dirty="dirty" :busy="submitting" :lock-save="introGenerating || specsGenerating" :conflict="conflict"
    :save-error="formError || saveError" @reload="emit('reload')" @close="emit('update:modelValue', false)"
    @save="submitForm" @input="formError = ''">
    <h4>基本信息</h4>
    <label>
      <span>分类</span>
      <select required v-model="form.category_id">
        <option v-for="item in categories" :key="item.id" :value="item.id">{{ item.name }}</option>
      </select>
    </label>
    <label>
      <span>宠物类型</span>
      <select v-model="form.pet_type">
        <option v-for="item in petTypeOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
      </select>
    </label>
    <label>
      <span>标题</span>
      <input required v-model="form.title" />
    </label>
    <label>
      <span>副标题</span>
      <input required v-model="form.subtitle" />
    </label>
    <h4>定价（元）与库存</h4>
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
      <span>库存</span>
      <input required v-model="form.stock" type="number" min="0" />
    </label>
    <label>
      <span>库存状态</span>
      <select v-model="form.stock_status" aria-label="库存状态">
        <option v-for="item in stockStatusOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
      </select>
    </label>
    <label>
      <span>上下架状态</span>
      <select v-model="form.status">
        <option v-for="item in publishStatusOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
      </select>
    </label>
    <p v-if="initialValue?.waiting_count" class="dialog-card__full restock-note" role="status">
      {{ initialValue.waiting_count }} 人在等到货。
      {{ form.status === 'active' && form.stock_status === 'inStock' && form.stock > 0
        ? '保存后会自动发送站内提醒。' : '商品已上架、库存大于 0 且状态为有货时，才会发送站内提醒。' }}
    </p>
    <label class="dialog-card__full">
      <span>角标文案</span>
      <input v-model="form.badge" />
    </label>
    <h4>商品介绍</h4>
    <div class="dialog-card__full ai-helper">
      <div>
        <span class="ai-helper__eyebrow">AI 介绍生成</span>
        <p>{{ introContextReady ? introContextText : '请先填写分类、宠物类型、标题、副标题' }}</p>
        <small>会覆盖当前标签、摘要、适用描述</small>
        <p v-if="introAiError" role="alert">{{ introAiError }}</p>
      </div>
      <button
        type="button"
        class="button-secondary ai-helper__button"
        data-test="generate-intro"
        :disabled="!introContextReady || introGenerating"
        @click="generateIntro"
      >
        {{ introGenerating ? '生成中...' : 'AI 生成介绍' }}
      </button>
    </div>
    <label class="dialog-card__full">
      <span>标签</span>
      <textarea data-test="product-tags" v-model="form.tags_text" rows="2" placeholder="逗号或换行分隔" />
    </label>
    <label class="dialog-card__full">
      <span>摘要</span>
      <textarea data-test="product-summary" v-model="form.summary_text" rows="3" placeholder="每行一条" />
    </label>
    <label class="dialog-card__full">
      <span>适用描述</span>
      <textarea required data-test="product-suitable" v-model="form.suitable_text" rows="2" />
    </label>
    <SpecificationEditor v-model="form.specs_text" class="dialog-card__full" @update:model-value="formError = ''">
      <button type="button" class="button-secondary" data-test="open-specs-ai" @click="openSpecsAiDialog">AI 生成规格</button>
    </SpecificationEditor>
    <h4>封面与图集</h4>
    <UploadImageField @update:model-value="formError = ''" v-model="form.cover_url" label="商品封面" class="dialog-card__full" />
    <UploadImageField v-model="form.image_urls" label="商品图集" multiple class="dialog-card__full" />
  </CatalogEditor>

  <dialog v-if="modelValue && specsAiOpen" v-modal class="ai-modal-backdrop" data-test="specs-ai-backdrop"
    aria-label="AI 生成规格" @cancel.prevent="closeSpecsAiDialog" @click.self="closeSpecsAiDialog">
    <section class="ai-modal">
      <h4>AI 生成规格</h4>
      <label>自然语言描述
        <textarea data-test="specs-ai-prompt" v-model="specsAiPrompt" :disabled="specsGenerating" rows="4"
          placeholder="如重量有 1.5kg 和 3kg，口味有鸡肉和三文鱼" @input="specsAiPreview = ''" />
      </label>
      <p v-if="specsAiError" role="alert">{{ specsAiError }}</p>
      <template v-if="specsAiPreview">
        <p>应用后将替换表单中的规格。</p>
        <pre class="ai-modal__preview">{{ specsAiPreview }}</pre>
      </template>
      <footer>
        <button type="button" @click="closeSpecsAiDialog">取消</button>
        <button v-if="specsAiPreview" type="button" data-test="apply-specs" @click="applySpecs">应用规格</button>
        <button v-else type="button" data-test="generate-specs-json" :disabled="specsGenerating" @click="generateSpecsJson">
          {{ specsGenerating ? '生成中…' : '生成预览' }}
        </button>
      </footer>
    </section>
  </dialog>
</template>

<style scoped>
.restock-note { color: #70421a; background: #fff2d9; padding: 12px; border-radius: 12px; }
.ai-modal-backdrop { width: min(520px, 100% - 24px); max-height: calc(100dvh - 32px); padding: 0; border: 0; border-radius: 18px; color: inherit; }
.ai-modal-backdrop::backdrop { background: #152a20ad; }
.ai-modal { display: grid; gap: 14px; padding: 18px; grid-template-columns: minmax(0, 1fr); }
.ai-modal textarea { width: 100%; padding: 10px; border: 1px solid #bccfc2; border-radius: 10px; font-size: 16px; }
[role=alert] { color: #95321c; }
pre { overflow-wrap: anywhere; white-space: pre-wrap; margin: 0; background: #edf6ef; padding: 12px; border-radius: 12px; max-height: 26dvh; overflow: auto; }
footer { display: flex; justify-content: end; gap: 10px; }
button { border: 0; border-radius: 12px; min-height: 42px; padding: 8px 16px; background: #edf4ec; }
button:last-child { color: white; background: #194b3a; }
</style>
