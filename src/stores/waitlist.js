import { defineStore } from 'pinia'
import { getWaitlist, joinWaitlist as joinRequest, leaveWaitlist as leaveRequest } from '@/api/user'

export const useWaitlistStore = defineStore('waitlist', {
  state: () => ({
    list: [],
    bookedSlots: [],
    loading: false,
    loaded: false,
    error: '',
    request: null,
    clockOffset: 0,
    offerMinutes: 30
  }),
  actions: {
    hasBooking(storeId, date, slotId) {
      return this.bookedSlots.some(item => item.store_id === storeId &&
        item.booking_date === date && item.time_slot_id === slotId)
    },
    async fetch() {
      const request = Symbol()
      this.request = request
      this.loading = true
      try {
        const data = await getWaitlist()
        if (this.request !== request) return this.list
        this.clockOffset = Number.isFinite(data.server_time) ? data.server_time - Date.now() : 0
        this.list = data.list || []
        this.bookedSlots = data.booked_slots || []
        this.offerMinutes = data.offer_minutes ?? this.offerMinutes
        this.loaded = true
        this.error = ''
        return this.list
      } catch (error) {
        if (this.request === request) this.error = error instanceof Error ? error.message : '候补信息加载失败'
        return this.list
      } finally {
        if (this.request === request) this.loading = false
      }
    },
    async join(payload) {
      const data = await joinRequest(payload)
      await this.fetch()
      return data.entry
    },
    async leave(id, expectedStatus) {
      const data = await leaveRequest(id, expectedStatus)
      await this.fetch()
      return data.entry
    }
  }
})
