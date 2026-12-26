<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { sendAiConsultMessage } from '@/api/public'
import IconSvg from '@/components/IconSvg.vue'
import PriceText from '@/components/PriceText.vue'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import { gsap, useGsapMotion } from '@/composables/useGsapMotion'
import {
  clearAiConsultHistory,
  loadAiConsultHistory,
  saveAiConsultHistory
} from '@/lib/aiConsultHistory'
import { catalogImage } from '@/lib/catalogImage'
import { useAuthStore } from '@/stores/auth'
import { useCatalogStore } from '@/stores/catalog'

const route = useRoute()
const router = useRouter()
const catalogStore = useCatalogStore()
const auth = useAuthStore()
const catalogOnly = ref(false)
const scope = computed(() => {
  const user = auth.user?.id
  return user || catalogOnly.value ? JSON.stringify([user || '', catalogOnly.value]) : ''
})
let alive = true

const inputText = ref('')
const messages = ref([])
const sending = ref(false)
const motionRoot = ref(null)
const productId = computed(() => {
  const value = route.query.productId
  return Array.isArray(value) ? value[0] || '' : value || ''
})
const product = computed(() => {
  if (!productId.value) return null
  return catalogStore.currentProduct?.id === productId.value ? catalogStore.currentProduct : null
})
const hasProductContext = computed(() => Boolean(product.value))
const productHint = computed(() => product.value?.subtitle || product.value?.suitable || '已带入当前商品信息')

const genericQuestions = ['给猫咪选主粮', '挑选清洁用品', '怎么搭配新手礼包']
const productQuestions = ['适合我家宠物吗', '成分有什么特点', '怎么搭配购买']
const quickQuestions = computed(() => (hasProductContext.value ? productQuestions : genericQuestions))
const FAKE_STREAM_CHAR_DELAY_MS = 24
const RECOMMENDATION_REVEAL_DELAY_MS = 500
const scheduledTimers = new Set()

useGsapMotion(
  motionRoot,
  ({ gsap }) => {
    gsap.timeline({ defaults: { ease: 'power3.out' } })
      .from('.consult__assistant', { autoAlpha: 0, y: 22, scale: 0.96, filter: 'blur(7px)', duration: 0.58 })
      .from('.consult__avatar', { rotation: -12, scale: 0.72, duration: 0.48, ease: 'back.out(1.8)' }, '-=0.25')
      .from('.consult__product, .consult__quick', { autoAlpha: 0, y: 18, duration: 0.44, stagger: 0.08 }, '-=0.18')
      .from('.consult__chip', { autoAlpha: 0, y: 14, scale: 0.88, duration: 0.34, stagger: 0.045, ease: 'back.out(1.7)' }, '-=0.2')
      .from('.consult__messages > .consult__message', { autoAlpha: 0, y: 20, duration: 0.42 }, '-=0.1')
      .from('.consult__composer', { autoAlpha: 0, y: 24, scale: 0.96, duration: 0.42 }, '-=0.2')

    gsap.to('.consult__avatar', {
      y: -4,
      duration: 1.8,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut'
    })
  },
  [product]
)

function scheduleTimer(callback, delay) {
  const timer = setTimeout(() => {
    scheduledTimers.delete(timer)
    callback()
  }, delay)
  scheduledTimers.add(timer)
  return timer
}

function clearScheduledTimers() {
  scheduledTimers.forEach((timer) => clearTimeout(timer))
  scheduledTimers.clear()
}

onBeforeUnmount(() => {
  alive = false
  clearScheduledTimers()
})

function scrollMessages() {
  nextTick(() => {
    const messagesEl = motionRoot.value?.querySelector('.consult__messages')
    if (messagesEl) {
      messagesEl.scrollTop = messagesEl.scrollHeight
    }
  })
}

function restoreMessages(id = productId.value) {
  clearScheduledTimers()
  sending.value = false
  inputText.value = ''
  messages.value = loadAiConsultHistory(id, undefined, scope.value).messages
  scrollMessages()
}

function persistMessages() {
  saveAiConsultHistory({
    productId: productId.value,
    messages: messages.value
  }, undefined, scope.value)
}

function resetChat() {
  clearScheduledTimers()
  clearAiConsultHistory(productId.value, undefined, scope.value)
  messages.value = []
  sending.value = false
  scrollMessages()
}

function openRecommendation(product) {
  if (!product?.id) return
  router.push({ name: 'product-detail', params: { id: product.id } })
}

function messageHistoryPayload() {
  return messages.value
    .map((message) => ({
      role: message.role,
      content: message.content
    }))
    .filter((message) => message.content)
}

function isActiveMessage(message) {
  return alive && messages.value.includes(message)
}

function finishAssistantResponse(message, recommendations = []) {
  if (!isActiveMessage(message)) return

  if (recommendations.length > 0) {
    scheduleTimer(() => {
      if (!isActiveMessage(message)) return
      message.recommendations = recommendations
      sending.value = false
      persistMessages()
      scrollMessages()
      nextTick(animateLatestRecommendation)
    }, RECOMMENDATION_REVEAL_DELAY_MS)
    return
  }

  sending.value = false
  persistMessages()
  scrollMessages()
}

function streamAssistantReply(message, reply, recommendations = [], mode = 'ai') {
  if (!isActiveMessage(message)) return
  message.mode = mode
  const text = typeof reply === 'string' ? reply : ''
  message.isWaiting = false
  message.content = ''
  message.recommendations = []

  if (!text || mode === 'catalog' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    message.content = text
    message.recommendations = recommendations
    sending.value = false
    persistMessages()
    scrollMessages()
    return
  }

  // Bound type-on time even for very long replies, and keep emoji intact.
  const characters = Array.from(text)
  const chunk = Math.ceil(characters.length / 40)
  let index = 0
  const appendNextCharacter = () => {
    if (!isActiveMessage(message)) return

    index += chunk
    message.content = characters.slice(0, index).join('')
    scrollMessages()

    if (index < characters.length) {
      scheduleTimer(appendNextCharacter, FAKE_STREAM_CHAR_DELAY_MS)
      return
    }

    finishAssistantResponse(message, recommendations)
  }

  scheduleTimer(appendNextCharacter, FAKE_STREAM_CHAR_DELAY_MS)
}

watch([productId, scope], ([id]) => restoreMessages(id), { immediate: true })
watch(productId, id => {
  if (id) catalogStore.fetchProductDetail(id)
}, { immediate: true })

async function sendMessage(text = inputText.value) {
  const content = text.trim()

  if (!content || sending.value) return

  messages.value.push({ id: `user-${Date.now()}-${messages.value.length}`, role: 'user', content, recommendations: [] })
  messages.value.push({
    id: `ai-${Date.now()}-${messages.value.length}`,
    role: 'assistant',
    content: '',
    recommendations: [],
    isWaiting: true
  })
  const assistantMessage = messages.value.at(-1)
  inputText.value = ''
  sending.value = true
  persistMessages()
  scrollMessages()
  animateLatestMessage()

  try {
    const response = await sendAiConsultMessage({
      message: content,
      ...(catalogOnly.value ? { catalogOnly: true } : {}),
      messages: messageHistoryPayload(),
      productId: productId.value || undefined
    })

    streamAssistantReply(assistantMessage, response.reply, response.recommendations || [], response.mode)
  } catch {
    streamAssistantReply(
      assistantMessage,
      catalogOnly.value ? '暂时无法连接店铺目录，请稍后再试。' : 'AI 服务暂时不可用，请稍后再试。也可以切换到仅查商品目录。',
      [], catalogOnly.value ? 'catalog' : 'ai'
    )
  }
}

function animateLatestMessage() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || import.meta.env.MODE === 'test') {
    return
  }

  const message = motionRoot.value?.querySelector('.consult__messages .consult__message:last-child')
  if (!message) return
  gsap.fromTo(message, { autoAlpha: 0, y: 16, scale: 0.98 }, {
    autoAlpha: 1,
    y: 0,
    scale: 1,
    duration: 0.28,
    ease: 'power2.out',
    overwrite: true
  })
}

function animateLatestRecommendation() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || import.meta.env.MODE === 'test') {
    return
  }

  gsap.from(motionRoot.value?.querySelectorAll('.consult__message:last-child .consult__recommendation-card') || [], {
    autoAlpha: 0,
    y: 18,
    scale: 0.92,
    duration: 0.36,
    stagger: 0.07,
    ease: 'back.out(1.7)',
    overwrite: true
  })
}
</script>

<template>
  <div ref="motionRoot" class="consult">
    <div class="consult__body page-pad">
      <section class="consult__messages" aria-live="polite">
        <section class="consult__hero">
          <div class="consult__assistant">
            <span class="consult__avatar">
              <IconSvg name="chat" :size="24" :stroke="1.9" />
            </span>
            <div>
              <p class="consult__status">PetLife · 选购助手</p>
              <h1 class="consult__title font-display">{{ catalogOnly ? '商品目录查询' : 'AI 售前咨询' }}</h1>
              <p class="consult__copy">{{ catalogOnly ? '按店内现货和会员价筛选，问题仅发送给本店服务。' : '可按品类和预算提问。AI 不可用时将改查商品目录。' }}</p>
            </div>
          </div>
        </section>

        <label class="consult__mode">
          <input v-model="catalogOnly" type="checkbox" />仅查商品目录
          <small>两种模式的聊天记录分开保存</small>
        </label>

        <section v-if="catalogStore.loading.productDetail && productId" class="consult__product-loading">
          <SkeletonBlock variant="card" />
        </section>

        <section v-else-if="product" class="consult__product surface-card" data-test="consult-product-card">
          <img :src="product.cover" :alt="product.title" class="consult__product-cover" />
          <div class="consult__product-info">
            <span class="consult__product-label">正在咨询</span>
            <h2>{{ product.title }}</h2>
            <p>{{ productHint }}</p>
            <PriceText :value="product.memberPrice ?? product.price" size="md" />
          </div>
        </section>

        <section class="consult__quick">
          <div class="consult__quick-head">
            <p class="consult__section-label">快捷问题</p>
            <button
              v-if="messages.length"
              type="button"
              class="consult__reset"
              data-test="consult-reset"
              @click="resetChat"
            >
              重置聊天
            </button>
          </div>
          <div class="consult__chips">
            <button
              v-for="(question, index) in quickQuestions"
              :key="question"
              type="button"
              class="consult__chip"
              :data-test="`quick-question-${index}`"
              :disabled="sending"
              @click="sendMessage(question)"
            >
              {{ question }}
            </button>
          </div>
        </section>

        <article class="consult__message consult__message--assistant">
          <span class="consult__message-avatar">
            <IconSvg name="service" :size="16" :stroke="1.9" />
          </span>
          <p>
            {{
              hasProductContext
                ? `我看到你正在了解「${product.title}」。可以直接问适用、成分、规格或搭配。`
                : '欢迎咨询。你可以先告诉我宠物类型、年龄和预算。'
            }}
          </p>
        </article>

        <article
          v-for="message in messages"
          :key="message.id"
          class="consult__message"
          :class="`consult__message--${message.role}`"
        >
          <span v-if="message.role === 'assistant'" class="consult__message-avatar">
            <IconSvg name="service" :size="16" :stroke="1.9" />
          </span>
          <div class="consult__message-content">
            <p
              v-if="message.isWaiting"
              class="consult__typing"
              data-test="consult-waiting-dots"
              aria-label="正在等待回复"
            >
              <span>•</span>
              <span>•</span>
              <span>•</span>
            </p>
            <p v-else>{{ message.content }}</p>
            <small v-if="message.mode === 'catalog'" class="consult__source">来自店铺商品目录</small>
            <div
              v-if="message.role === 'assistant' && message.recommendations?.length"
              class="consult__recommendations"
            >
              <button
                v-for="item in message.recommendations"
                :key="item.id"
                type="button"
                class="consult__recommendation-card"
                data-test="consult-recommendation-card"
                @click="openRecommendation(item)"
              >
                <img :src="catalogImage(item.cover)" :alt="item.title" />
                <span class="consult__recommendation-body">
                  <strong>{{ item.title }}</strong>
                  <span class="consult__recommendation-meta">
                    <PriceText :value="item.memberPrice ?? item.price" size="sm" />
                    <em>{{ item.tagline || '推荐' }}</em>
                  </span>
                </span>
              </button>
            </div>
          </div>
        </article>
      </section>
    </div>

    <form class="consult__composer" @submit.prevent="sendMessage()">
      <input
        v-model="inputText"
        data-test="consult-input" maxlength="1200"
        type="text"
        placeholder="输入你的问题"
        aria-label="输入咨询问题"
      />
      <button type="submit" aria-label="发送消息" data-test="consult-send" :disabled="!inputText.trim() || sending">
        <IconSvg name="arrow-right" :size="18" :stroke="2.4" />
      </button>
    </form>
  </div>
</template>

<style scoped>
.consult {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  height: 100%;
  overflow: hidden;
}

.consult__mode {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  font-weight: 600;
  font-size: var(--text-sm);
  cursor: pointer;
}
.consult__mode input { width: 18px; height: 18px; accent-color: var(--color-primary-deep); }
.consult__mode small, .consult__source { color: var(--color-text-mute); font-weight: 400; font-size: 12px; }
.consult__message-content p { white-space: pre-line; overflow-wrap: anywhere; }
.consult__hero {
  padding-top: 0;
}

.consult__assistant {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-5);
  border-radius: var(--radius-xl);
  background:
    linear-gradient(135deg, rgba(46, 74, 56, 0.96), rgba(106, 133, 114, 0.82)),
    var(--color-primary-deep);
  color: var(--color-text-invert);
  box-shadow: var(--shadow-brand);
}

.consult__avatar {
  display: grid;
  place-items: center;
  flex: 0 0 52px;
  width: 52px;
  height: 52px;
  border-radius: 20px;
  background: rgba(255, 255, 255, 0.14);
}

.consult__status {
  color: #fff;
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
}

.consult__title {
  margin-top: 2px;
  font-size: var(--text-2xl);
  font-weight: var(--weight-semibold);
}

.consult__copy {
  margin-top: 4px;
  color: #fff;
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);
}

.consult__body {
  display: grid;
  min-height: 0;
  padding-top: var(--space-4);
}

.consult__product {
  display: flex;
  gap: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--radius-xl);
}

.consult__product-cover {
  flex: 0 0 76px;
  width: 76px;
  height: 76px;
  border-radius: var(--radius-md);
  object-fit: cover;
  background: var(--color-surface-warm);
}

.consult__product-info {
  display: grid;
  align-content: center;
  gap: 3px;
  min-width: 0;
}

.consult__product-label,
.consult__section-label {
  color: var(--color-primary);
  font-size: var(--text-2xs);
  font-weight: var(--weight-bold);
  letter-spacing: var(--tracking-wider);
}

.consult__product-info h2 {
  color: var(--color-text);
  font-size: var(--text-md);
  font-weight: var(--weight-bold);
  line-height: var(--leading-snug);
}

.consult__product-info p {
  color: var(--color-text-mute);
  font-size: var(--text-xs);
  line-height: var(--leading-relaxed);
}

.consult__quick {
  display: grid;
  gap: var(--space-2);
}

.consult__quick-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.consult__reset {
  min-height: 28px;
  padding: 0 var(--space-3);
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-text-mute);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
}

.consult__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.consult__chip {
  min-height: 34px;
  padding: 0 var(--space-3);
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-text-soft);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  box-shadow: var(--shadow-xs);
}

.consult__chip:disabled {
  opacity: 0.55;
}

.consult__messages {
  display: grid;
  gap: var(--space-3);
  align-content: start;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: var(--space-2);
  overscroll-behavior: contain;
  -ms-overflow-style: none;
  scrollbar-width: none;
}

.consult__messages::-webkit-scrollbar {
  display: none;
}

.consult__message {
  display: flex;
  align-items: flex-end;
  gap: var(--space-2);
}

.consult__message-content {
  display: grid;
  gap: var(--space-2);
  max-width: min(78%, 300px);
}

.consult__message > p {
  max-width: min(78%, 300px);
}

.consult__message p {
  padding: var(--space-3) var(--space-4);
  font-size: var(--text-md);
  line-height: var(--leading-relaxed);
}

.consult__typing {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-width: 54px;
}

.consult__typing span {
  display: inline-block;
  animation: consultTypingWave 0.9s ease-in-out infinite;
}

.consult__typing span:nth-child(2) {
  animation-delay: 0.12s;
}

.consult__typing span:nth-child(3) {
  animation-delay: 0.24s;
}

@keyframes consultTypingWave {
  0%,
  70%,
  100% {
    transform: translateY(0);
    opacity: 0.45;
  }

  35% {
    transform: translateY(-5px);
    opacity: 1;
  }
}

.consult__message--assistant {
  justify-content: flex-start;
}

.consult__message--assistant p {
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-lg) var(--radius-lg) var(--radius-lg) 6px;
  background: var(--color-surface);
  color: var(--color-text-soft);
}

.consult__message--user {
  justify-content: flex-end;
}

.consult__message--user .consult__message-content {
  justify-items: end;
}

.consult__message--user p {
  border-radius: var(--radius-lg) var(--radius-lg) 6px var(--radius-lg);
  background: var(--color-primary-deep);
  color: var(--color-text-invert);
}

.consult__message-avatar {
  display: grid;
  place-items: center;
  flex: 0 0 28px;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-full);
  background: var(--color-primary-tint);
  color: var(--color-primary);
}

.consult__recommendations {
  display: grid;
  gap: var(--space-2);
  justify-items: start;
}

.consult__recommendation-card {
  display: grid;
  width: min(100%, 310px);
  grid-template-columns: 76px minmax(0, 1fr);
  align-items: center;
  overflow: hidden;
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  text-align: left;
  box-shadow: var(--shadow-sm);
}

.consult__recommendation-card img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  background: var(--color-surface-warm);
}

.consult__recommendation-body {
  min-width: 0;
  display: grid;
  gap: 5px;
  padding: var(--space-2) var(--space-3);
}

.consult__recommendation-body strong {
  overflow: hidden;
  color: var(--color-text);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.consult__recommendation-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.consult__recommendation-meta em {
  color: var(--color-primary);
  font-size: var(--text-2xs);
  font-style: normal;
  font-weight: var(--weight-bold);
  white-space: nowrap;
}

.consult__composer {
  z-index: var(--z-sticky);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: var(--space-3) var(--page-padding) calc(var(--safe-bottom) + var(--space-3));
  padding: var(--space-2);
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-surface) 94%, transparent);
  box-shadow: var(--shadow-float);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}

.consult__composer input {
  flex: 1;
  min-width: 0;
  height: 42px;
  padding: 0 var(--space-4);
  border-radius: var(--radius-full);
  background: var(--color-surface-warm);
  color: var(--color-text);
  font-size: var(--text-sm);
}

.consult__composer input::placeholder {
  color: var(--color-text-tint);
}

.consult__composer button {
  display: grid;
  place-items: center;
  flex: 0 0 42px;
  width: 42px;
  height: 42px;
  border-radius: var(--radius-full);
  background: var(--color-coral);
  color: #fff;
  transition: transform var(--dur-fast) var(--ease-spring), opacity var(--dur-base) var(--ease-out);
}

.consult__composer button:active:not(:disabled) {
  transform: scale(0.92);
}

.consult__composer button:disabled {
  opacity: 0.45;
}
</style>
