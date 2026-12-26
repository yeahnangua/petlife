<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import IconSvg from '@/components/IconSvg.vue'
import { getLoginOptions, getWechatOAuthStartUrl } from '@/api/auth'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const error = ref('')
const qrPreviewOpen = ref(false)
const preview = ref(null)
const qrButton = ref(null)
watch(qrPreviewOpen, open => (open ? preview : qrButton).value?.focus(), { flush: 'post' })

const redirectPath = computed(() => {
  const redirect = route.query.redirect
  return typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/'
})

function submitWechatLogin() {
  error.value = ''
  window.location.href = getWechatOAuthStartUrl(redirectPath.value)
}

async function submitDemoWechatLogin() {
  error.value = ''

  try {
    await authStore.loginWithWechat()
    router.replace(redirectPath.value)
  } catch (loginError) {
    error.value = loginError instanceof Error ? loginError.message : '登录失败，请稍后重试'
  }
}

const options = ref(null)
const checking = ref(false)
async function checkOptions() {
  checking.value = true
  error.value = ''
  try {
    options.value = await getLoginOptions()
  } catch {
    error.value = '无法获取登录方式，请检查网络后重试。'
  } finally {
    checking.value = false
  }
}

onMounted(checkOptions)
</script>

<template>
  <div class="login page-pad">
    <div class="login__frame" :inert="qrPreviewOpen">
    <div class="login__art">
      <button class="wordmark" type="button" @click="router.replace('/')"><img src="/favicon.svg" alt="" width="34" height="34" />PetLife</button>
      <img src="/images/studio/welcome.webp" width="860" height="649" alt="" class="login__pets" />
    </div>
    <section class="login__panel">

      <h1 class="login__title font-display">微信登录</h1>
      <p class="login__copy">登录后即可购物、预约到店服务，查看宠物档案和订单。</p>

      <section v-if="options?.wechat && options.demo" class="login__official-account" aria-label="测试公众号二维码">
        <button
          type="button"
          ref="qrButton" class="login__qr-button"
          aria-label="放大测试公众号二维码"
          @click="qrPreviewOpen = true"
        >
          <img
            src="/images/wechat-test-official-account.png"
            alt="测试公众号二维码"
            class="login__qr"
            data-test="wechat-official-account-qr"
          />
        </button>
        <p>关注测试公众号后使用微信一键登录</p>
      </section>

      <p v-if="checking" role="status">正在获取登录方式…</p>
      <button v-else-if="!options" class="login__skip" @click="checkOptions">重新加载</button>
      <p v-else-if="!options.wechat && !options.demo" role="status">暂未开放登录，你仍然可以浏览商品和服务。</p>
      <p v-else-if="options.demo && !options.wechat" class="login__copy">当前提供共享测试账号，请勿填写真实个人资料。</p>
      <div v-if="options" class="login__actions">
        <button
          type="button"
          v-if="options.wechat" class="login__wechat"
          :disabled="authStore.loading"
          data-test="wechat-login"
          @click="submitWechatLogin"
        >
          <IconSvg name="chat" :size="19" :stroke="2" />
          {{ authStore.loading ? '登录中' : '微信一键登录' }}
        </button>

        <button
          type="button"
          v-if="options.demo" class="login__wechat" :class="{ 'login__wechat--test': options.wechat }"
          :disabled="authStore.loading"
          data-test="wechat-demo-login"
          @click="submitDemoWechatLogin"
        >
          <IconSvg name="user" :size="19" :stroke="2" />
          {{ authStore.loading ? '登录中' : '微信登录（测试）' }}
        </button>
      </div>

      <p v-if="error" role="alert" class="login__error">{{ error }}</p>
      <button type="button" class="login__skip" @click="router.replace('/')">先逛逛商城 <IconSvg name="arrow-right" :size="15" /></button>
    </section>
    </div>

    <button
      v-if="qrPreviewOpen"
      type="button"
      ref="preview" class="login__qr-preview"
      aria-label="关闭二维码预览"
      data-test="wechat-qr-preview"
      @click="qrPreviewOpen = false" @keydown.esc="qrPreviewOpen = false"
    >
      <img
        src="/images/wechat-test-official-account.png"
        alt="测试公众号二维码"
        class="login__qr-preview-image"
        data-test="wechat-qr-preview-image"
      />
    </button>
  </div>
</template>

<style scoped>
.login {
  min-height: 100dvh;
  display: grid;
  align-items: center;
  padding-top: var(--space-12);
  padding-bottom: var(--space-12);
}

.login__panel {
  display: grid;
  gap: var(--space-5);
}

.login__frame {
  width: min(100%, 1030px); margin: auto; display: grid; align-items: stretch;
  grid-template-columns: minmax(0, 1.15fr) minmax(390px, 1fr);
  background: white; border-radius: 32px; overflow: hidden; box-shadow: var(--shadow-md);
}
.login__art { background: #ffe0a5; position: relative; }
.login__art .wordmark { position: absolute; z-index: 1; top: 30px; left: 32px; }
.login__pets { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 57% 50%; }
.login__panel { align-content: center; padding: clamp(28px, 5vw, 62px); }
.login__skip { display: flex; align-items: center; justify-content: center; gap: 5px; color: var(--color-primary-deep); min-height: 36px; }
@media (max-width: 780px) {
  .login { padding: max(16px, var(--safe-top)) 16px max(16px, var(--safe-bottom)); }
  .login__frame { max-width: 460px; grid-template-columns: 1fr; border-radius: 24px; }
  .login__art { height: clamp(110px, 19dvh, 168px); }
  .login__art .wordmark { top: 18px; left: 20px; font-size: 22px; }
  .login__art .wordmark img { width: 28px; height: 28px; }
  .login__pets { object-position: center 45%; }
  .login__panel { gap: 12px; padding: 22px; }
  .login .login__title { font-size: 26px; }
  .login .login__copy { font-size: 14px; }
  .login .login__qr { width: 130px; }
  .login .login__official-account { padding: 0; border: 0; }
  .login .login__wechat { min-height: 46px; }
}

.login__title {
  font-size: var(--text-4xl);
  line-height: var(--leading-tight);
}

.login__copy {
  max-width: 320px;
  color: var(--color-text-soft);
  font-size: var(--text-body);
  line-height: var(--leading-relaxed);
}

.login__official-account {
  justify-self: center;
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  width: min(100%, 260px);
  padding: var(--space-3);
  border: 1px solid var(--color-border-soft);
  border-radius: var(--radius-xl);
  background: var(--color-surface);
}

.login__qr {
  width: 188px;
  max-width: 100%;
  height: auto;
  display: block;
  border-radius: var(--radius-md);
}

.login__qr-button {
  display: block;
  border-radius: var(--radius-md);
}

.login__qr-button:focus-visible {
  outline: 3px solid rgba(26, 173, 25, 0.28);
  outline-offset: 3px;
}

.login__official-account p {
  color: var(--color-text-soft);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
  text-align: center;
}

.login__actions {
  display: grid;
  gap: var(--space-3);
}

.login__wechat {
  width: 100%;
  min-height: 52px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  border-radius: var(--radius-full);
  background: #138445;
  color: #fff;
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  box-shadow: 0 10px 24px rgba(26, 173, 25, 0.20);
  transition: transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out);
}

.login__wechat--test {
  border: 1px solid rgba(26, 173, 25, 0.24);
  background: #fff;
  color: #136638;
  box-shadow: 0 8px 20px rgba(26, 173, 25, 0.12);
}

.login__wechat:hover {
  transform: translateY(-1px);
  box-shadow: 0 12px 28px rgba(26, 173, 25, 0.24);
}

.login__wechat--test:hover {
  box-shadow: 0 10px 24px rgba(26, 173, 25, 0.18);
}

.login__wechat:disabled {
  cursor: wait;
  opacity: 0.72;
  transform: none;
}

.login__error {
  color: var(--color-danger);
  font-size: var(--text-sm);
}

.login__qr-preview {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal);
  display: grid;
  place-items: center;
  padding: var(--space-8);
  background: rgba(35, 33, 28, 0.78);
}

.login__qr-preview-image {
  width: min(82vw, 360px);
  height: auto;
  border-radius: var(--radius-lg);
  background: #fff;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.32);
}
</style>
