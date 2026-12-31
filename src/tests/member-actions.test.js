import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/auth'
import { useInboxStore } from '@/stores/inbox'
import MemberActions from '@/components/MemberActions.vue'

let inbox, auth, view
beforeEach(() => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  auth = useAuthStore()
  auth.user = { id: 'member' }
  inbox = useInboxStore()
  inbox.refresh = vi.fn()
  view = mount(MemberActions, {
    global: { stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } }
  })
})
afterEach(() => {
  view.unmount()
  vi.useRealTimers()
})

it('uses the server clock for the shortest hold, removes it at expiry and refreshes once', async () => {
  const seats = { deadline: '2026-12-31 18:01:01', count: 2 }
  inbox.update(0, 0, { server_time: Date.parse('2026-12-31T18:00:00Z'), seats })
  await view.vm.$nextTick()
  expect(view.get('[role=timer]').text()).toBe('01:01')
  expect(view.get('a').attributes('href')).toBe('/waitlist')
  await vi.advanceTimersByTimeAsync(63000)
  expect(view.find('a').exists()).toBe(false)
  expect(inbox.refresh).toHaveBeenCalledTimes(1)
})

it('links one handoff to its case and multiple to the queue, then clears all tasks at logout', async () => {
  inbox.update(0, 0, { returns: { id: 8, count: 1 } })
  await view.vm.$nextTick()
  expect(view.get('a').attributes('href')).toBe('/returns/8')
  inbox.update(0, 0, { returns: { id: 8, count: 2 } })
  await view.vm.$nextTick()
  expect(view.get('a').attributes('href')).toBe('/returns?filter=mine')
  auth.clearSession()
  await view.vm.$nextTick()
  expect(view.find('a').exists()).toBe(false)
  expect(inbox.tasks).toBeNull()
})
