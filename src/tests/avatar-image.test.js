import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AvatarImage from '@/components/AvatarImage.vue'

describe('AvatarImage', () => {
  it('substitutes only known demo URLs without writing back to the profile', async () => {
    const wrapper = mount(AvatarImage, { props: { src: 'https://i.pravatar.cc/160?img=47', alt: '用户' } })
    expect(wrapper.attributes('src')).toBe('/images/avatars/member.svg')
    expect(wrapper.attributes('alt')).toBe('用户')
    await wrapper.setProps({ src: 'https://i.pravatar.cc/160?img=48' })
    expect(wrapper.attributes('src')).toBe('https://i.pravatar.cc/160?img=48')
  })

  it('uses a species-specific fallback and retries after a new upload', async () => {
    const wrapper = mount(AvatarImage, { props: { src: '/uploads/missing.jpg', kind: 'dog' } })
    await wrapper.trigger('error')
    expect(wrapper.attributes('src')).toBe('/images/avatars/dog.svg')
    await wrapper.setProps({ src: '/uploads/new.jpg' })
    expect(wrapper.attributes('src')).toBe('/uploads/new.jpg')
  })
})
