import { useAuthStore, MOBILE_TOKEN_STORAGE } from './stores/auth'
import { getMobileToken } from './api/mobileSession'
import { watchAccount } from './shared/network/transport'
import { registerServiceWorker } from './shared/network/registerServiceWorker'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { createMobileRouter } from './router'
import './styles/index.css'

const app = createApp(App)
const pinia = createPinia()
const router = createMobileRouter(pinia)

app.use(pinia)
app.use(router)
app.mount('#app')

watchAccount(MOBILE_TOKEN_STORAGE, () => useAuthStore(pinia).token, getMobileToken)
registerServiceWorker()
