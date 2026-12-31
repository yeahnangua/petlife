import { it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { previewLimits } from '@/utils/schedule'
import WeeklyCapacity from '@/components/WeeklyCapacity.vue'

const slot = { id: 's', enabled: true, start_time: '12:00', end_time: '13:00', capacity: 4, base: 3, used: 2, remaining: 2 }
const paused = { ...slot, id: 'p', start_time: '16:30', end_time: '17:00', capacity: 0, remaining: 0, used: 0 }
const cells = [{ date: '2027-01-02', slot }, { date: '2027-01-03', slot: paused }]

it('counts changed capacity only, and keeps paused bookings intact', () => {
  expect(previewLimits(cells, 0)).toMatchObject({ before: 2, after: 0, booked: 2 })
  expect(previewLimits(cells, 4)).toMatchObject({ before: 0, after: 4, booked: 0 })
  expect(previewLimits(cells, null)).toMatchObject({ before: 2, after: 4, booked: 2 })
  expect(previewLimits(cells, 1).problem).toContain('已约')
  expect(previewLimits(cells, 2.5).problem).toContain('整数')
})

it('selects only editable cells, previews distinct defaults and clears a replaced schedule', async () => {
  const days = [{ date: '2027-01-02', label: '明天', weekday: '周六', slots: [slot, paused, { ...slot, id: 'past', started: true }] }]
  const view = mount(WeeklyCapacity, { props: { days } })
  await view.get('.day').trigger('click')
  expect(view.text()).toContain('已选 2 场')
  await view.get('select').setValue('restore')
  expect(view.findAll('li')).toHaveLength(2)
  await view.get('form').trigger('submit')
  const event = view.emitted('review')[0][0]
  expect(event.capacity).toBeNull()
  expect(event.items.map(item => item.slot_id)).toEqual(['s', 'p'])
  await view.setProps({ days: [...days] })
  expect(view.get('.publish').attributes('disabled')).toBeDefined()
})

it('keeps seats promised to waitlisted customers when previewing limits', async () => {
  const waiting = { ...slot, id: 'w', capacity: 3, used: 1, held: 1, waiting: 2, remaining: 1 }
  const cellsWithHolds = [{ date: '2027-01-02', slot: waiting }]
  expect(previewLimits(cellsWithHolds, 1).problem).toContain('候补')
  expect(previewLimits(cellsWithHolds, 4)).toMatchObject({ before: 1, after: 2, booked: 1, held: 1 })

  const view = mount(WeeklyCapacity, {
    props: { days: [{ date: '2027-01-02', label: '明天', weekday: '周六', slots: [waiting] }] }
  })
  expect(view.text()).toContain('候补 2')
  expect(view.text()).toContain('保留 1')
  await view.get('.day').trigger('click')
  await view.get('input[type=number]').setValue(4)
  expect(view.text()).toContain('候补保留名额')
})
