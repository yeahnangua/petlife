import { defineStore } from 'pinia'
import { inboxSummary } from '@/api/inbox'

export const useInboxStore = defineStore('inbox', {
  state: () => ({ unread: 0, careDue: 0, active: null, tasks: null, clockOffset: 0 }),
  actions: {
    update(count, due = this.careDue, tasks = null) {
      this.active = null
      this.unread = count
      this.careDue = due
      this.tasks = tasks
      this.clockOffset = Number.isFinite(tasks?.server_time) ? tasks.server_time - Date.now() : 0
    },
    async refresh() {
      const token = this.active = Symbol()
      try {
        const result = await inboxSummary()
        if (token === this.active) this.update(result.unread, result.care_due, result.tasks)
      } catch {
        // A missing badge must not prevent navigation. The full inbox has retry.
      } finally {
        if (token === this.active) this.active = null
      }
    }
  }
})
