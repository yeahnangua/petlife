import { useOperationsStore } from './operations'
import { useCatalogStore } from './catalog'
import { defineStore } from 'pinia'
import { ADMIN_KEY_STORAGE, clearAdminKey, getAdminKey, setAdminKey } from '@/api/auth'

export { ADMIN_KEY_STORAGE }

export const useSessionStore = defineStore('admin-session', {
  state: () => ({
    adminKey: getAdminKey(),
    expired: false
  }),
  getters: {
    isAuthenticated: (state) => Boolean(state.adminKey)
  },
  actions: {
    login(value) {
      const adminKey = value.trim()
      this.expired = false
      this.adminKey = adminKey
      setAdminKey(adminKey)
      return adminKey
    },
    logout(expired = false) {
      this.expired = expired
      useOperationsStore().$reset()
      useCatalogStore().$reset()
      this.adminKey = ''
      clearAdminKey()
    }
  }
})
