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
  expect(previewLimits(cellsWithHolds, 4)).toMatchObject({ before: 1, after: 0, booked: 1, held: 1, promoted: 2 })

  const view = mount(WeeklyCapacity, {
    props: { days: [{ date: '2027-01-02', label: '明天', weekday: '周六', slots: [waiting] }] }
  })
  expect(view.text()).toContain('候补 2')
  expect(view.text()).toContain('保留 1')
  await view.get('.day').trigger('click')
  await view.get('input[type=number]').setValue(4)
  expect(view.text()).toContain('候补保留名额')
})

it('allocates new seats in each shift before counting public openings, including restores', () => {
  const full = { ...slot, capacity: 2, remaining: 0, waiting: 2, revision: 6 }
  const selection = [{ date: cells[0].date, slot: full }]
  expect(previewLimits(selection, 3)).toMatchObject({
    promoted: 1, waitingAfter: 1, after: 0,
    changes: [{ target: 3, promoted: 1, waitingAfter: 1, after: 0, previous: { waiting: 2, revision: 6 } }]
  })
  expect(previewLimits(selection, 5)).toMatchObject({ promoted: 2, waitingAfter: 0, after: 1 })
  expect(previewLimits(selection, 0)).toMatchObject({ promoted: 0, waitingAfter: 2, after: 0 })
  expect(previewLimits([...selection, { date: cells[1].date, slot: { ...paused, waiting: 1 } }], null))
    .toMatchObject({ promoted: 2, waitingAfter: 1, after: 2 })
})

it('targets only eligible queues and limits the increase per shift and at the capacity ceiling', async () => {
  const full = { ...slot, capacity: 3, held: 1, remaining: 0, waiting: 4, revision: 7 }
  const days = [{ date: cells[0].date, slots: [full, { ...full, id: 'one', waiting: 1 },
    { ...full, id: 'large', capacity: 9998, used: 9997 }, { ...full, id: 'max', capacity: 9999, used: 9998 },
    { ...paused, waiting: 1 }, { ...full, id: 'past', started: true }, { ...full, id: 'off', enabled: false },
    { ...slot, id: 'empty' }] }]
  const view = mount(WeeklyCapacity, { props: { days } })
  await view.get('.queue-pick').trigger('click')
  expect(view.text()).toContain('已选 3 场')
  const input = view.get('input[type=number]')
  for (const invalid of [0, -1, 1.5, 10000, '']) {
    await input.setValue(invalid)
    expect(view.get('.publish').attributes('disabled')).toBeDefined()
  }
  await input.setValue(2)
  expect(view.findAll('li')).toHaveLength(3)
  expect(view.get('li').text()).toContain('新增保留 2')
  expect(view.get('li').text()).toContain('仍排队 2')
  expect(view.get('li').text()).toContain('公开余量 0')
  await view.get('form').trigger('submit')
  const [review] = view.emitted('review')[0]
  expect(review.max_extra).toBe(2)
  expect(review.capacity).toBeUndefined()
  expect(review.items.map(item => item.slot_id)).toEqual(['s', 'one', 'large'])
  expect(review.desc).toContain('新增保留 4')
  expect(review.desc).toContain('仍排队 5')
})
