import { buildStoreDates, withStoreWeek } from '@/lib/storeTime'
import { checkoutError, newCheckoutId } from '@/lib/checkout'
import { defineStore } from 'pinia'
import { createBooking as createBookingRequest, cancelBooking as cancelBookingRequest, getBookingDetail } from '@/api/user'
import { getStoreSlots } from '@/api/public'
import { adaptStoreSlot } from '@/adapters/catalog'
import { adaptBooking } from '@/adapters/order'
import { activeOffer, canBookSlot } from '@/lib/waitlist'
import { useWaitlistStore } from './waitlist'

function currentOffer(state) {
  return activeOffer(useWaitlistStore().list, state.storeId, state.date, state.slotId)
}

export const useBookingStore = defineStore('booking', {
  state: () => ({
    requestId: '',
    serviceId: null,
    serviceTitle: '',
    serviceCover: '',
    servicePrice: 0,
    serviceDuration: 0,
    storeOptions: [],
    timeSlots: [],
    dateOptions: buildStoreDates(),
    petId: null,
    date: buildStoreDates()[0]?.date ?? null,
    slotId: null,
    storeId: null,
    note: '',
    phone: '',
    petType: 'all',
    slotsRequest: 0,
    selectedCouponId: '',
    loading: false,
    submitting: false,
    error: '',
    currentBooking: null,
    currentBookingDetail: null
  }),
  getters: {
    isReady(state) {
      if (state.loading || !state.serviceId || !state.petId || !state.date || !state.storeId || !state.phone.trim()) {
        return false
      }
      const slot = state.timeSlots.find((item) => item.id === state.slotId)
      return canBookSlot(slot, currentOffer(state))
    },
    selectedOffer(state) {
      return currentOffer(state)
    },
    currentService(state) {
      if (!state.serviceId) {
        return null
      }

      return {
        id: state.serviceId,
        title: state.serviceTitle,
        cover: state.serviceCover,
        duration: state.serviceDuration,
        memberPrice: state.servicePrice,
        price: state.servicePrice,
        storeOptions: state.storeOptions,
        timeSlots: state.timeSlots
      }
    }
  },
  actions: {
    prepareFromService(service, selection = {}) {
      const dateOptions = selection.dateOptions || service.dateOptions || buildStoreDates()

      this.requestId = selection.requestId || newCheckoutId()
      this.slotsRequest++
      this.loading = false
      this.petId = selection.petId ?? null
      this.petType = service.petType || 'all'
      this.serviceId = service.id
      this.serviceTitle = service.title
      this.serviceCover = service.cover
      this.servicePrice = service.memberPrice ?? service.price ?? 0
      this.serviceDuration = service.duration ?? 0
      this.storeOptions = service.storeOptions || []
      this.timeSlots = service.timeSlots || []
      this.dateOptions = dateOptions
      this.storeId = selection.storeId ?? service.storeOptions?.[0]?.id ?? null
      this.date = selection.date ?? dateOptions[0]?.date ?? null
      this.slotId = selection.slotId ?? service.timeSlots?.find((item) => item.available)?.id ?? null
      this.note = selection.note ?? ''
      this.selectedCouponId = selection.selectedCouponId ?? ''
      this.error = ''
    },
    setPet(id) {
      this.petId = id
    },
    async setDate(date) {
      if (this.date !== date) this.slotId = null
      this.date = date
      await this.fetchSlots({ autoSelect: false })
    },
    setSlot(slotId) {
      this.error = ''
      this.slotId = slotId
    },
    async setStore(storeId) {
      if (this.storeId !== storeId) {
        this.slotId = null
        this.dateOptions = this.dateOptions.map(({ date, label, weekday }) => ({ date, label, weekday }))
      }
      this.storeId = storeId
      await this.fetchSlots({ autoSelect: false })
    },
    hydrate(payload) {
      this.serviceId = payload.serviceId ?? this.serviceId
      this.serviceTitle = payload.serviceTitle ?? this.serviceTitle
      this.serviceCover = payload.serviceCover ?? this.serviceCover
      this.servicePrice = payload.servicePrice ?? this.servicePrice
      this.serviceDuration = payload.serviceDuration ?? this.serviceDuration
      this.storeOptions = payload.storeOptions ?? this.storeOptions
      this.timeSlots = payload.timeSlots ?? this.timeSlots
      this.dateOptions = payload.dateOptions ?? this.dateOptions
      this.petId = payload.petId ?? this.petId
      this.date = payload.date ?? this.date
      this.slotId = payload.slotId ?? this.slotId
      this.storeId = payload.storeId ?? this.storeId
      this.note = payload.note ?? this.note
      this.phone = payload.phone ?? this.phone
      this.selectedCouponId = payload.selectedCouponId ?? this.selectedCouponId
    },
    async fetchSlots({ autoSelect = true } = {}) {
      const request = ++this.slotsRequest
      this.loading = false
      if (!this.serviceId || !this.storeId || !this.date) {
        this.timeSlots = []
        this.slotId = null
        return []
      }

      this.loading = true
      this.error = ''
      const previous = this.timeSlots.find(slot => slot.id === this.slotId)
      const waitlist = useWaitlistStore()
      const selectable = slot => canBookSlot(slot, activeOffer(waitlist.list, this.storeId, this.date, slot.id))

      try {
        const data = await getStoreSlots(this.storeId, {
          date: this.date,
          serviceId: this.serviceId,
          week: 1
        })
        if (request !== this.slotsRequest) return []
        if (data.week?.length) {
          this.dateOptions = withStoreWeek(data.week)
          if (!this.dateOptions.some(day => day.date === this.date)) {
            this.slotId = null
            this.timeSlots = []
            this.date = null
            this.error = '原日期已过期，请重新选择日期和时段'
            return []
          }
        }
        this.timeSlots = (data.list || []).map(adaptStoreSlot)

        const current = this.timeSlots.find(item => item.id === this.slotId && selectable(item))
        if (current && previous?.start && previous.start !== current.start) {
          this.slotId = null
          this.error = '原门店、日期或时段已变化，请重新选择到店时间'
        } else if (!current) {
          if (this.slotId) {
            this.slotId = null
            this.error = '原时段已不可约，请重新选择'
          } else if (autoSelect) {
            this.slotId = this.timeSlots.find(selectable)?.id ?? null
          }
        }

        return this.timeSlots
      } catch (requestError) {
        if (request !== this.slotsRequest) return []
        this.error = requestError instanceof Error ? requestError.message : '预约时段加载失败'
        this.timeSlots = []
        this.slotId = null
        return []
      } finally {
        if (request === this.slotsRequest) this.loading = false
      }
    },
    async submitBooking(confirmation, leaveWaitlistId) {
      if (this.submitting) return
      this.requestId ||= newCheckoutId()
      this.submitting = true
      this.error = ''
      const offer = currentOffer(this)

      try {
        const data = await createBookingRequest({
          request_id: this.requestId,
          confirmation,
          pet_id: this.petId,
          service_id: this.serviceId,
          store_id: this.storeId,
          time_slot_id: this.slotId,
          booking_date: this.date,
          contact_phone: this.phone,
          ...(this.selectedCouponId ? { coupon_id: this.selectedCouponId } : {}),
          ...(offer ? { waitlist_id: offer.id } : {}),
          ...(leaveWaitlistId ? { leave_waitlist_id: leaveWaitlistId } : {}),
          note: this.note
        })
        this.currentBooking = adaptBooking(data.booking)
        this.currentBookingDetail = data.booking
        return this.currentBooking
      } catch (requestError) {
        if (requestError?.message === 'time slot is full') {
          await Promise.all([this.fetchSlots(), useWaitlistStore().fetch()])
          this.slotId = null
          this.error = '该时段刚刚约满，请重新选择时段'
        } else if (requestError?.message === 'time slot has started') {
          await Promise.all([this.fetchSlots(), useWaitlistStore().fetch()])
          this.slotId = null
          this.error = '该时段已经开始，请重新选择时段'
        } else {
          this.error = checkoutError(requestError)
        }
        throw requestError
      } finally {
        this.submitting = false
      }
    },
    async joinWaitlist(slotId) {
      const slot = this.timeSlots.find(item => item.id === slotId)
      return useWaitlistStore().join({
        store_id: this.storeId,
        booking_date: this.date,
        time_slot_id: slotId,
        ...(slot?.start ? { confirmation: { slot: slot.label, start: slot.start } } : {}),
        ...(this.serviceId ? { service_id: this.serviceId } : {})
      })
    },
    async leaveWaitlist(id) {
      return useWaitlistStore().leave(id, 'waiting')
    },
    async fetchBookingDetail(id) {
      this.loading = true
      this.error = ''

      try {
        const data = await getBookingDetail(id)
        this.currentBooking = adaptBooking(data.booking)
        this.currentBookingDetail = data.booking
        return data.booking
      } catch (requestError) {
        this.error = requestError instanceof Error ? requestError.message : '预约详情加载失败'
        throw requestError
      } finally {
        this.loading = false
      }
    },
    async cancelBooking(id) {
      this.submitting = true
      this.error = ''

      try {
        const detail = this.currentBookingDetail
        if (detail?.id !== id) throw new Error('请先核对预约时间')
        const data = await cancelBookingRequest(id, {
          date: detail.booking_date, slot: detail.time_slot_id, start: detail.start_time
        })
        const booking = adaptBooking(data.booking)
        this.currentBooking = booking
        this.currentBookingDetail = {
          ...this.currentBookingDetail,
          ...data.booking
        }
        return booking
      } catch (requestError) {
        this.error = requestError instanceof Error ? requestError.message : '取消预约失败'
        throw requestError
      } finally {
        this.submitting = false
      }
    }
  }
})
