import { useOperationsStore } from './operations'
import { useCatalogStore } from './catalog'
import { defineStore } from 'pinia'
import { clearSession, getSessionMarker, createSession, revokeSession } from '@/api/auth'

export const useSessionStore = defineStore('admin-session', {
  state: () => ({
    marker: getSessionMarker(),
    message: ''
  }),
  getters: {
    isAuthenticated: state => Boolean(state.marker)
  },
  actions: {
    async login(value) {
      this.message = ''
      this.marker = await createSession(value.trim())
    },
    logout(expired = false) {
      const marker = this.marker
      this.message = expired ? '登录状态已失效，请重新登录。' : ''
      useOperationsStore().$reset()
      useCatalogStore().$reset()
      this.marker = ''
      if (!marker || expired) return
      if (getSessionMarker() === marker) clearSession()
      revokeSession(marker).catch(() => false).then(revoked => {
        if (!revoked && !this.marker) this.message = '已在本机退出，服务器未确认会话注销。请关闭共享设备上的浏览器。'
      })
    }
  }
})
