import { computed, ref, watch } from 'vue'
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
  const pending = ref(null)
  const message = ref('')
  const statusFilter = computed({
    get: () => options.find(option => option.value === route.query.status)?.value || '',
    set: status => router.replace({ query: { ...route.query, status: status || undefined } })
  })

  function refresh() {
    message.value = ''
    pending.value = null
    // Store actions keep the error in state for display alongside the retry button.
    return load(statusFilter.value).catch(() => {})
  }

  function selectItem(id) {
    message.value = ''
    return select(id).catch(() => {})
  }

  function confirmStatus(status) {
    const item = current.value
    if (!item || store.submitting) return
    const number = isOrder ? item.order_no : item.booking_no
    const label = status === 'completed' ? '标记完成' : (isOrder ? '取消订单' : '取消预约')
    pending.value = { id: item.id, status, label, number }
  }

  async function applyStatus() {
    const target = pending.value
    pending.value = null
    if (!target || current.value?.id !== target.id || store.submitting) return
    const item = await change(target.id, target.status).catch(() => null)
    if (item) message.value = target.number + ' · ' + item.status_label
  }

  watch(statusFilter, refresh, { immediate: true })
  return { statusFilter, pending, message, refresh, selectItem, confirmStatus, applyStatus }
}
