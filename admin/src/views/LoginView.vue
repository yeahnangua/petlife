<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import IconSvg from '@/components/IconSvg.vue'
import { useSessionStore } from '@/stores/session'

const route = useRoute()
const router = useRouter()
const sessionStore = useSessionStore()
const adminKey = ref('')
const canSubmit = computed(() => adminKey.value.trim().length > 0)

function submitLogin() {
  const savedKey = sessionStore.login(adminKey.value)

  if (!savedKey) {
    return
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
      <p v-if="sessionStore.expired" role="alert">管理员密钥无效或已过期，请重新输入。</p>
      <label class="login-view__field">
        <span>管理员密钥</span>
        <input v-model="adminKey" type="password" autocomplete="current-password" required placeholder="输入管理员密钥" />
      </label>
      <button type="submit" :disabled="!canSubmit">进入后台</button>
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
