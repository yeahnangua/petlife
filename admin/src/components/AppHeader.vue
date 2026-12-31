<script setup>
import IconSvg from './IconSvg.vue'
import { useRoute, useRouter } from 'vue-router'
import { useSessionStore } from '@/stores/session'

const route = useRoute()
const router = useRouter()
const sessionStore = useSessionStore()

const today = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'full', timeZone: 'Asia/Shanghai' }).format(new Date())

function logout() {
  sessionStore.logout()
  router.replace('/login')
}
</script>

<template>
  <header class="app-header">
    <h1 :key="route.name">{{ route.meta.title || '后台管理' }}</h1>
    <span><IconSvg name="calendar" :size="16" />{{ today }}</span>
    <button type="button" data-test="logout" @click="logout"><IconSvg name="logout" :size="17" />退出登录</button>
  </header>
</template>

<style scoped>
.app-header, span, button { display: flex; align-items: center; gap: 8px; }
.app-header { min-height: 44px; flex-wrap: wrap; gap: 8px 20px; }
h1 { margin-right: auto; }
span, button { color: var(--desk-muted); font-size: 13px; }
button { min-height: 36px; padding: 0 12px; background: white; border: var(--desk-border); border-radius: var(--desk-control); }
button:hover { background: var(--desk-tint); color: var(--desk-brand); }
@media (max-width: 600px) {
  span { display: none; }
  button { padding: 0 9px; }
}
</style>
