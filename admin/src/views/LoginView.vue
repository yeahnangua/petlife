<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import IconSvg from '@/components/IconSvg.vue'
import { useSessionStore } from '@/stores/session'

const route = useRoute()
const router = useRouter()
const sessionStore = useSessionStore()
const adminKey = ref('')
const busy = ref(false)
const canSubmit = computed(() => !busy.value && adminKey.value.trim().length > 0)

async function submitLogin() {
  if (!canSubmit.value) return
  busy.value = true
  try {
    await sessionStore.login(adminKey.value)
  } catch (err) {
    sessionStore.message = err.message
    return
  } finally {
    adminKey.value = ''
    busy.value = false
  }

  const redirectPath = typeof route.query.redirect === 'string' && /^\/(?!\/)/.test(route.query.redirect)
    ? route.query.redirect : '/'
  const destination = router.resolve(redirectPath)
  router.replace(destination.matched.length && destination.name !== 'login' ? destination.fullPath : '/')
}
</script>

<template>
  <main class="login-view">
    <form class="login-view__card" @submit.prevent="submitLogin">
      <p class="login-view__eyebrow"><IconSvg name="paw" :size="28" />PetLife Admin</p>
      <h1>管理员登录</h1>
      <p v-if="sessionStore.message" role="alert">{{ sessionStore.message }}</p>
      <label class="login-view__field">
        <span>管理员密钥</span>
        <input v-model="adminKey" :disabled="busy" type="password" autocomplete="current-password" required placeholder="输入管理员密钥" />
      </label>
      <button type="submit" :disabled="!canSubmit">{{ busy ? '正在验证…' : '进入后台' }}</button>
      <small>本机不保存管理员密钥。连续 1 小时无操作或登录满 8 小时后，需重新登录。</small>
    </form>
  </main>
</template>

<style scoped>
.login-view {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: clamp(18px, 5vw, 32px);
  background: radial-gradient(ellipse at top left, #fff1cb, transparent 62%), #e4f0e8;
}

.login-view__card {
  width: min(100%, 420px);
  display: grid;
  gap: 16px;
  padding: clamp(18px, 5vw, 32px);
  border-radius: 24px;
  background: white;
  box-shadow: 0 24px 72px #23453314;
}

.login-view__eyebrow {
  color: #194b3a;
  display: flex; align-items: center; gap: 10px; font-size: 20px; font-weight: 700;
  letter-spacing: 0.08em;
}

.login-view__field {
  display: grid;
  gap: 8px;
}

[role=alert] {
  color: #a1422e;
  line-height: 1.6;
}

small { color: #496458; line-height: 1.7; }

.login-view__field input {
  width: 100%;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 14px;
  border: 1px solid #d9ccbe;
}

button {
  min-height: 44px;
  border: 0;
  border-radius: 14px;
  background: #194b3a;
  color: #fff;
}

button:disabled {
  opacity: 0.5;
}
</style>
