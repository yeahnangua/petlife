import { mount } from '@vue/test-utils'
import { it, expect } from 'vitest'
import CatalogGallery from '@/components/CatalogGallery.vue'

it('skips failed photos without losing the selected image and resets on navigation', async () => {
  const item = { id: '1', title: '洗护', cover: '/a', images: ['/a', '/b', '/c'] }
  const wrapper = mount(CatalogGallery, { props: { item, label: '服务图片' } })
  const track = wrapper.get('.gallery__track')
  expect(track.findAll('img')).toHaveLength(3)
  await wrapper.get('.gallery__arrows [aria-label="下一张"]').trigger('click')
  await track.get('[src="/a"]').trigger('error')
  expect(track.get('[aria-hidden=false]').attributes('src')).toBe('/b')
  expect(wrapper.get('.gallery__open').text()).toBe('1 / 2')
  await track.get('[src="/b"]').trigger('error')
  expect(wrapper.find('.gallery__arrows').exists()).toBe(false)
  await track.get('[src="/c"]').trigger('error')
  expect(wrapper.text()).toContain('暂无图片')
  await wrapper.setProps({ item: { ...item, id: '2' } })
  expect(wrapper.get('.gallery__open').text()).toBe('1 / 3')
  wrapper.unmount()
})
