import { defineStore } from 'pinia'
import { inboxSummary } from '@/api/inbox'

export const useInboxStore = defineStore('inbox', {
  state: () => ({ unread: 0, careDue: 0, active: null }),
  actions: {
    update(count, due = this.careDue) {
      this.active = null
      this.unread = count
      this.careDue = due
    },
    async refresh() {
      const token = this.active = Symbol()
      try {
        const result = await inboxSummary()
        if (token === this.active) this.update(result.unread, result.care_due)
      } catch {
        // A missing badge must not prevent navigation. The full inbox has retry.
      } finally {
        if (token === this.active) this.active = null
      }
    }
  }
})
