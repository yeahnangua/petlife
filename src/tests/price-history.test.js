import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import PriceHistory from '@/components/PriceHistory.vue'

function history(...amounts) {
  return {
    amount: amounts[0],
    list: amounts.map((amount, i) => ({ amount, observed_at: '2026-12-2' + (8 - i) + ' 19:32:00' }))
  }
}

describe('published member price chart', () => {
  it('steps through changes in chronological order and uses the shop clock across midnight', async () => {
    const wrapper = mount(PriceHistory, { props: { history: history(200, 250, 220) } })
    const slider = wrapper.get('input[type=range]')
    expect(slider.element.value).toBe('2')
    expect(slider.attributes('aria-valuetext')).toBe('2026-12-29 03:32:00，会员价 200 元，降 ¥50')
    await slider.setValue('1')
    expect(wrapper.get('.readout strong').text()).toBe('¥250')
    expect(wrapper.get('.readout span').text()).toBe('涨 ¥30')
    expect(wrapper.get('.numbers span').text()).toContain('¥200')
    await slider.setValue('0')
    expect(wrapper.get('.readout span').text()).toBe('首条记录')
    await wrapper.setProps({ history: history(40, 50) })
    expect(slider.element.value).toBe('1')
    expect(wrapper.get('.readout strong').text()).toBe('¥40')
  })

  it('does not invent prior observations for a newly published product', async () => {
    const wrapper = mount(PriceHistory, { props: { history: history(30) } })
    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.text()).toContain('从 2026-12-29 开始记录，暂无调价')
    await wrapper.setProps({ history: history() })
    expect(wrapper.text()).toBe('暂时没有价格记录')
    expect(wrapper.find('svg').exists()).toBe(false)
  })
})
