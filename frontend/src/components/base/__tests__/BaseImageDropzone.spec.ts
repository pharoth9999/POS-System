import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'

import BaseImageDropzone from '@/components/base/BaseImageDropzone.vue'
import { i18n } from '@/locales'

const mountZone = (props = {}) =>
  mount(BaseImageDropzone, {
    props: { previewUrl: null, hint: 'PNG up to 2 MB', accept: 'image/png', name: 'image', ...props },
    global: { plugins: [i18n] },
  })

describe('BaseImageDropzone', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
  })

  it('shows the empty drop box with a browse button that opens the file picker', async () => {
    const wrapper = mountZone()
    expect(wrapper.text()).toContain('Drop your image here, or browse')
    expect(wrapper.text()).toContain('PNG up to 2 MB')
    expect(wrapper.find('img').exists()).toBe(false)

    const input = wrapper.get<HTMLInputElement>('input[name="image"]')
    let opened = false
    input.element.click = () => {
      opened = true
    }
    await wrapper.get('button').trigger('click')
    expect(opened).toBe(true)
  })

  it('emits the dropped file and highlights while dragging', async () => {
    const wrapper = mountZone()
    const zone = wrapper.get('[data-testid="dropzone"]')
    const file = new File(['x'], 'p.png', { type: 'image/png' })

    await zone.trigger('dragover', { dataTransfer: { files: [] } })
    expect(zone.classes()).toContain('border-brand-500')
    await zone.trigger('drop', { dataTransfer: { files: [file] } })

    expect(wrapper.emitted('pick')).toEqual([[file]])
    expect(zone.classes()).not.toContain('border-brand-500')
  })

  it('shows the preview with Remove, and ignores drops while disabled', async () => {
    const wrapper = mountZone({ previewUrl: 'blob:x', disabled: true })
    expect(wrapper.get('img').attributes('src')).toBe('blob:x')
    expect(wrapper.text()).toContain('Drop a new image here, or browse')
    expect(wrapper.findAll('button').map((b) => b.text())).toContain('Remove image')

    await wrapper
      .get('[data-testid="dropzone"]')
      .trigger('drop', { dataTransfer: { files: [new File(['x'], 'p.png')] } })
    expect(wrapper.emitted('pick')).toBeUndefined()
  })
})
