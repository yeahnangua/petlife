<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

defineProps({ standalone: Boolean })
const route = useRoute()
const router = useRouter()
const busy = ref(false)
const failed = ref(false)

async function reconnect() {
  busy.value = true
  const target = route.query.redirect
  try {
    const valid = typeof target === 'string' && /^\/(?![\\/])/.test(target) &&
      !/^\/(?:login|reconnect)(?:[?#/]|$)/i.test(target)
    await router.replace(valid ? target : '/')
    failed.value = route.name === 'reconnect'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <component :is="standalone ? 'main' : 'section'" class="recovery">
    <div>
      <span class="brand">PetLife</span>
      <template v-if="route.name === 'reconnect'">
        <h1>暂时连不上商城</h1>
        <p>连接恢复后，可以继续核对登录状态，回到刚才要看的页面。</p>
        <p v-if="failed" role="alert">仍然无法连接，请稍后再试。</p>
        <button type="button" :disabled="busy" @click="reconnect">{{ busy ? '正在连接…' : '重新连接' }}</button>
        <RouterLink to="/" replace>先逛逛商城</RouterLink>
      </template>
      <template v-else>
        <h1>找不到这个页面</h1>
        <p>链接可能已过期，或页面地址有误。</p>
        <RouterLink to="/" replace>返回首页</RouterLink>
      </template>
    </div>
  </component>
</template>

<style scoped>
.recovery { min-height: 70vh; display: grid; place-items: center; text-align: center; padding: 24px; }
.recovery div { max-width: 340px; display: grid; gap: 14px; }
.brand { font: 800 24px var(--font-display, system-ui); color: var(--color-primary, #286554); }
h1 { font-size: 24px; }
p { color: var(--color-text-soft, #555e66); font-size: 15px; line-height: 1.7; }
button, a { font-size: 16px; padding: 12px 18px; border-radius: 30px; font-weight: 600; }
button, p + a { color: #fff; background: var(--color-primary-deep, #184c3f); }
button + a { color: var(--color-primary-deep, #184c3f); }
</style>
