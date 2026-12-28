export function isSelectable(slot) {
  return slot.enabled && !slot.started
}

export function snapshot(slot) {
  const { capacity, base, used, start_time, end_time } = slot
  return { capacity, base, used, start_time, end_time }
}

export function previewLimits(cells, capacity) {
  const valid = capacity === null || (Number.isSafeInteger(capacity) && capacity >= 0 && capacity <= 9999)
  let before = 0, after = 0, booked = 0
  const changes = []
  for (const { slot, date } of cells) {
    const next = capacity ?? slot.base
    if (!isSelectable(slot) || !valid || (next > 0 && next < slot.used)) {
      return { problem: !valid ? '请输入 1 到 9999 的整数' :
        date + ' ' + slot.start_time + ' 无法调整，请核对已约人数和营业时间' }
    }
    if (next === slot.capacity) continue
    booked += slot.used
    before += slot.remaining
    after += Math.max(next - slot.used, 0)
    changes.push({ date, slot_id: slot.id, previous: snapshot(slot) })
  }
  return { changes, booked, before, after }
}
