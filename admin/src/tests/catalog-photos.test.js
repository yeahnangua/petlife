import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import CatalogPhotos from '@/components/CatalogPhotos.vue'
import { uploadImage } from '@/api/upload'

vi.mock('@/api/upload', () => ({ uploadImage: vi.fn(), uploadImageFromUrl: vi.fn() }))

function mountPhotos() {
  return mount({
    components: { CatalogPhotos },
    data: () => ({
      cover: '/images/products/cat-food.svg',
      images: ['/images/products/cat-food.webp', '/a.jpg', '/b.jpg', '/b.jpg']
    }),
    template: '<CatalogPhotos kind="商品" v-model:cover="cover" v-model:images="images" />'
  })
}

describe('CatalogPhotos', () => {
  it('reorders unique photos and swaps the selected image with the original cover', async () => {
    const wrapper = mountPhotos()
    expect(wrapper.findAll('figure')).toHaveLength(3)
    await wrapper.get('[aria-label="上移第 2 张"]').trigger('click')
    expect(wrapper.vm.images).toEqual(['/b.jpg', '/a.jpg'])
    await wrapper.get('[aria-label="第 1 张设为封面"]').trigger('click')
    expect(wrapper.vm.cover).toBe('/b.jpg')
    expect(wrapper.vm.images).toEqual(['/images/products/cat-food.svg', '/a.jpg'])
    await wrapper.get('[src="/a.jpg"]').trigger('error')
    expect(wrapper.get('[aria-label="第 2 张设为封面"]').element.disabled).toBe(true)
    await wrapper.get('[aria-label="删除第 2 张"]').trigger('click')
    expect(wrapper.vm.images).toEqual(['/images/products/cat-food.svg'])
    wrapper.unmount()
  })

  it('keeps successful uploads and identifies the first file to resume after a failure', async () => {
    const wrapper = mountPhotos()
    uploadImage.mockResolvedValueOnce({ file: { url: '/ok.jpg' } }).mockRejectedValueOnce(new Error('连接失败'))
    await wrapper.findAll('.upload-image-field__trigger')[1].trigger('click')
    const input = wrapper.get('input[type=file]')
    Object.defineProperty(input.element, 'files', {
      value: ['a.jpg', 'resume.jpg', 'last.jpg'].map(name => new File(['x'], name, { type: 'image/jpeg' }))
    })
    await input.trigger('change')
    await flushPromises()
    expect(uploadImage).toHaveBeenCalledTimes(2)
    expect(wrapper.vm.images).toEqual(['/a.jpg', '/b.jpg', '/ok.jpg'])
    expect(wrapper.get('dialog [role=alert]').text()).toContain('已添加 1 张。请从第 2 张（resume.jpg）')
    wrapper.unmount()
  })
})
