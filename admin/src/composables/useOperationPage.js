import { computed, onScopeDispose, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useOperationsStore } from '@/stores/operations'
import { bookingStatusFilterOptions, orderStatusFilterOptions } from '@/utils/enumLabels'

export function useOperationPage(kind) {
  const route = useRoute()
  const router = useRouter()
  const store = useOperationsStore()
  const isOrder = kind === 'order'
  const options = isOrder ? orderStatusFilterOptions : bookingStatusFilterOptions
  const load = isOrder ? store.fetchOrders : store.fetchBookings
  const select = isOrder ? store.fetchOrderDetail : store.fetchBookingDetail
  const change = isOrder ? store.changeOrderStatus : store.changeBookingStatus
  const current = computed(() => isOrder ? store.currentOrder : store.currentBooking)
  const query = ref(typeof route.query.number === 'string' ? route.query.number : '')
  const list = isOrder ? 'orders' : 'bookings'
  const searching = ref(false)
  const records = computed(() => searching.value ? [] : store[list])
  const pages = computed(() => searching.value ? null : store.pagination[list])
  const selected = computed(() => current.value && records.value.some(row => row.id === current.value.id))
  let timer
  onScopeDispose(() => clearTimeout(timer))
  const pending = ref(null)
  const message = ref('')
  const statusFilter = computed({
    get: () => options.find(option => option.value === route.query.status)?.value || '',
    set: status => router.replace({ query: { ...route.query, status: status || undefined } })
  })

  const created = computed(() => typeof route.query.created === 'string' ? route.query.created : '')
  const delivery = computed(() => isOrder && ['shipping', 'pickup'].includes(route.query.delivery) ? route.query.delivery : '')

  function refresh() {
    return goPage(pages.value?.page ?? 1)
  }

  function goPage(page) {
    clearTimeout(timer)
    searching.value = false
    message.value = ''
    pending.value = null
    // Store actions keep the error in state for display alongside the retry button.
    const params = { page, q: query.value.trim() }
    if (created.value) params.created = created.value
    if (delivery.value) params.delivery = delivery.value
    return load(statusFilter.value, params).then(rows => {
      if (route.query.number) {
        const match = rows?.find(item => item[isOrder ? 'order_no' : 'booking_no'] === route.query.number)
        if (match && match.id !== current.value?.id) return selectItem(match.id)
      }
    }).catch(() => {})
  }

  function selectItem(id) {
    message.value = ''
    return select(id).catch(() => {})
  }

  function confirmStatus(status, details) {
    const item = current.value
    if (!item || store.submitting) return
    const number = isOrder ? item.order_no : item.booking_no
    const pickup = isOrder && item.pickup
    const shipment = isOrder && !pickup ? details : undefined
    const label = pickup && status === 'readyForPickup' ? '通知顾客取货'
      : pickup && status === 'completed' ? '核销并完成'
      : shipment ? '确认发货' : status === 'completed' ? '标记完成' : (isOrder ? '取消订单' : '取消预约')
    const confirmation = isOrder ? undefined : {
      date: item.booking_date, slot: item.time_slot_id, start: item.start_time
    }
    pending.value = { id: item.id, status, label, number, details, shipment, confirmation, time: item.scheduled_at }
  }

  async function applyStatus() {
    const target = pending.value
    pending.value = null
    if (!target || current.value?.id !== target.id || store.submitting) return
    const extra = target.details || target.confirmation
    const item = await (extra
      ? change(target.id, target.status, extra)
      : change(target.id, target.status)).catch(async error => {
        if (error.status === 409) {
          await refresh()
          message.value = '记录已变化，已重新查询，请核对后再操作'
        }
        return null
      })
    if (item) {
      await refresh()
      message.value = target.number + ' · ' + item.status_label
    }
  }

  watch([statusFilter, created, delivery], () => goPage(1), { immediate: true })
  watch(query, () => {
    clearTimeout(timer)
    pending.value = null
    searching.value = true
    timer = setTimeout(() => goPage(1), 260)
  })
  return { query, records, searching, pages, goPage, selected, statusFilter, pending, message, refresh, selectItem, confirmStatus, applyStatus }
}
