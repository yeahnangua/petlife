import { defineStore } from 'pinia'
import {
  MOBILE_TOKEN_STORAGE,
  clearMobileToken,
  getMobileToken,
  setMobileToken
} from '@/api/mobileSession'
import {
  getSession,
  loginWithWechat,
  logoutSession
} from '@/api/auth'

import { useInboxStore } from './inbox'
import { useAccountStore } from './account'
import { useBookingStore } from './booking'
import { useCartStore } from './cart'
import { useCouponStore } from './coupons'
import { useProfileStore } from './profile'
import { useWaitlistStore } from './waitlist'

export { MOBILE_TOKEN_STORAGE }

function clearAccountState() {
  for (const store of [useInboxStore, useAccountStore, useBookingStore, useCartStore, useCouponStore, useProfileStore, useWaitlistStore]) {
    store().$reset()
  }
}

export const useAuthStore = defineStore('mobile-auth', {
  state: () => ({
    token: getMobileToken(),
    user: null,
    checked: false,
    loading: false,
    error: ''
  }),
  getters: {
    isAuthenticated: (state) => Boolean(state.token)
  },
  actions: {
    loadFromStorage() {
      const token = getMobileToken()
      if (token !== this.token) {
        clearAccountState()
        this.user = null
        this.checked = false
        this.token = token
      }
      return this.token
    },
    setSession({ token, user, preferred_pet }) {
      if (this.user && this.user.id !== user?.id) clearAccountState()
      this.token = token || ''
      this.user = user ?? null
      useProfileStore().applyPreference(preferred_pet)
      this.checked = true
      setMobileToken(this.token)
    },
    clearSession() {
      this.token = ''
      this.user = null
      this.checked = true
      clearMobileToken()
      clearAccountState()
    },
    async ensureSession() {
      this.loadFromStorage()

      if (!this.token) {
        this.checked = true
        return false
      }

      if (this.checked && this.user) {
        return true
      }

      const token = this.token
      try {
        const data = await getSession()
        if (token !== this.token || token !== getMobileToken()) return false
        if (!data?.user?.id) throw new Error('暂时无法核对登录状态')
        this.user = data.user
        useProfileStore().applyPreference(data.preferred_pet)
        this.checked = true
        this.error = ''
        return true
      } catch (error) {
        if (token !== this.token || token !== getMobileToken()) return false
        if (error.status === 401) this.clearSession()
        else {
          this.checked = false
          this.error = '暂时无法核对登录状态，请检查网络后重试'
        }
        return false
      }
    },
    async loginWithWechat() {
      this.loading = true
      this.error = ''

      try {
        const data = await loginWithWechat()
        this.setSession(data)
        return data
      } catch (error) {
        this.error = error instanceof Error ? error.message : '登录失败'
        throw error
      } finally {
        this.loading = false
      }
    },
    async consumeWechatOAuthToken(token) {
      this.loading = true
      this.error = ''
      if (this.token !== token) clearAccountState()
      this.user = null
      this.checked = false
      this.token = token || ''
      setMobileToken(this.token)

      try {
        if (!await this.ensureSession()) throw new Error(this.error || '登录失败')
        return { user: this.user }
      } finally {
        this.loading = false
      }
    },
    async logout() {
      try {
        if (this.token) {
          await logoutSession()
        }
      } finally {
        if (this.token === getMobileToken()) this.clearSession()
        else this.loadFromStorage()
      }
    }
  }
})
