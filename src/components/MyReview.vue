<script setup>
import { ref, watch } from 'vue'
import { saveReview } from '@/api/user'
import ConfirmDialog from './ConfirmDialog.vue'

const props = defineProps({
  kind: { type: String, required: true },
  source: { type: String, required: true },
  title: { type: String, required: true },
  initial: Object
})
const names = ['请选择评分', '很不满意', '不太满意', '一般', '满意', '很满意']
const labels = { pending: '待审核', published: '已公开', hidden: '未公开' }
const current = ref(props.initial)
const editing = ref(false)
const removing = ref(false)
const saving = ref(false)
const error = ref('')
const stars = ref(0)
const content = ref('')
watch(() => props.initial, value => { current.value = value })

function edit() {
  content.value = current.value?.content || ''
  stars.value = current.value?.stars || 0
  error.value = ''
  editing.value = true
}

async function save(remove = false) {
  if (saving.value) return
  saving.value = true
  removing.value = false
  error.value = ''
  const saved = current.value
  try {
    const { review } = await saveReview(props.kind, props.source, {
      ...(saved ? { id: saved.id, revision: saved.revision } : {}),
      ...(!remove ? { content: content.value, stars: stars.value } : {})
    }, remove)
    current.value = review
    editing.value = false
  } catch (err) {
    error.value = err.message || '评价暂时无法保存，请稍后再试'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="my-review" :aria-label="title + '的评价'">
    <form v-if="editing" @submit.prevent="save()">
      <fieldset>
        <legend>为{{ title }}评分</legend>
        <div class="stars">
          <label v-for="n in 5" :key="n" :class="{ active: n <= stars }">
            <input v-model="stars" :value="n" type="radio" name="stars" :aria-label="n + ' 星'" required />
            <span aria-hidden="true">★</span>
          </label>
          <small>{{ names[stars] }}</small>
        </div>
      </fieldset>
      <textarea v-model="content" aria-label="评价内容" required rows="3" maxlength="300"
        :placeholder="kind === 'product' ? '说说使用感受，帮助其他养宠人选购' : '分享一下这次到店体验'"></textarea>
      <small>审核通过后匿名展示，请勿填写联系方式或地址。修改后需重新审核。{{ content.length }}/300</small>
      <div class="review-actions">
        <button type="button" :disabled="saving" @click="editing = false; error = ''">取消</button>
        <button class="button-primary" type="submit" :disabled="!stars || !content.trim() || saving">
          {{ saving ? '提交中…' : '提交评价' }}
        </button>
      </div>
    </form>
    <template v-else>
      <div v-if="current" class="my-review__content" role="status">
        <strong>我的评价 · {{ current.stars }} 星 · {{ labels[current.status] }}</strong>
        <p>{{ current.content }}</p>
        <p v-if="current.response" class="reply">{{ current.status === 'hidden' ? '审核说明' : '商家回复' }} · {{ current.response }}</p>
      </div>
      <div class="review-actions">
        <button type="button" :disabled="saving" @click="edit">
          {{ current ? '修改评价' : kind === 'product' ? '评价商品' : '评价服务' }}
        </button>
        <button v-if="current" type="button" :disabled="saving" @click="removing = true">删除评价</button>
      </div>
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
    <ConfirmDialog v-if="removing" open danger title="删除这条评价？" desc="评价与商家回复将一起删除，之后可以重新评价。"
      confirm-label="删除评价" @confirm="save(true)" @cancel="removing = false" />
  </section>
</template>

<style scoped>
.my-review { grid-column: 1 / -1; min-width: 0; overflow-wrap: anywhere; font-size: 14px; }
.my-review__content, form { display: grid; gap: 10px; border-radius: 18px; background: var(--color-surface-soft); padding: 14px; }
.my-review__content p { white-space: pre-wrap; }
fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
legend { font-weight: 700; }
.stars, .review-actions { display: flex; align-items: center; flex-wrap: wrap; }
.stars label { position: relative; cursor: pointer; font-size: 27px; color: #887972; text-align: center; width: 40px; line-height: 44px; }
.stars input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.stars label:focus-within { outline: 2px solid var(--color-primary); border-radius: 10px; }
.stars .active { color: var(--color-primary); }
small, .reply { color: var(--color-text-soft); font-size: 13px; line-height: 1.6; }
textarea { font: inherit; color: inherit; padding: 10px; resize: vertical; width: 100%; min-width: 0; border: 1px solid var(--color-border); border-radius: 12px; }
.review-actions { justify-content: flex-end; gap: 12px; }
.review-actions button { font-weight: 600; font-size: 13px; min-height: 38px; padding: 0 10px; }
.review-actions button:not(.button-primary) { color: var(--color-primary); }
[role=alert] { color: var(--color-danger); }
</style>
