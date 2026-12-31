import { demandCapacity, freeSeats, MAX_CAPACITY } from '../../../src/shared/slotCapacity.js'

export function isSelectable(slot) {
  return slot.enabled && !slot.started
}

export function canExpand(slot) {
  return demandCapacity(slot, MAX_CAPACITY) > slot.capacity
}

export function snapshot(slot) {
  const { capacity, base, used, held = 0, waiting = 0, revision, start_time, end_time } = slot
  return { capacity, base, used, held, waiting, revision, start_time, end_time }
}

export function previewLimits(cells, capacity, maxExtra) {
  const demand = maxExtra !== undefined
  const input = demand ? maxExtra : capacity
  if ((demand || input !== null) &&
      (!Number.isSafeInteger(input) || input < (demand ? 1 : 0) || input > MAX_CAPACITY)) {
    return { problem: '请输入 1 到 9999 的整数' }
  }
  const plan = { changes: [], before: 0, after: 0, booked: 0, held: 0, promoted: 0, waitingAfter: 0 }
  for (const { slot, date } of cells) {
    const target = demand ? demandCapacity(slot, maxExtra) : capacity ?? slot.base
    if (target === slot.capacity) continue
    const previous = snapshot(slot)
    const { used, held, waiting } = previous
    if (!isSelectable(slot) || (target > 0 && target < used + held)) {
      return { problem: date + ' ' + slot.start_time + ' 无法调整，请核对已约人数、候补保留名额和营业时间' }
    }
    const open = freeSeats(target, used, held)
    const promoted = Math.min(open, waiting)
    const after = open - promoted
    const waitingAfter = waiting - promoted
    plan.changes.push({ date, slot_id: slot.id, previous, target, promoted, waitingAfter, after })
    plan.booked += used
    plan.held += held
    plan.before += slot.remaining
    plan.after += after
    plan.promoted += promoted
    plan.waitingAfter += waitingAfter
  }
  return plan
}

export function describePlan({ booked, held, before, after, promoted, waitingAfter, changes }) {
  const paused = changes.some(row => row.target === 0)
  return '公开余量 ' + before + ' → ' + after + '，新增保留 ' + promoted + ' 位，仍排队 ' + waitingAfter + ' 位。' +
    '保留已有 ' + booked + ' 个预约' + (held ? '和 ' + held + ' 个候补保留名额' : '') + '。' +
    (paused && (held || waitingAfter) ? '暂停期间已保留的名额可在到期前确认，排队顾客需等恢复接单后递补。' : '')
}
