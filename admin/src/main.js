import { useSessionStore } from './stores/session'
import { SESSION_STORAGE, getSessionMarker } from './api/auth'
import { watchAccount } from '../../src/shared/network/transport'
import './styles/base.css'
import './styles/motion.css'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { createAdminRouter } from './router'

const app = createApp(App)
const pinia = createPinia()
const router = createAdminRouter(pinia)

app.use(pinia)
app.use(router)
app.mount('#app')

watchAccount(SESSION_STORAGE, () => useSessionStore(pinia).marker, getSessionMarker)
