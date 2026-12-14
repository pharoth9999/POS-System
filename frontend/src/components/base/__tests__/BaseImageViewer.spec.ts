import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import BaseImageViewer from '@/components/base/BaseImageViewer.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import { i18n } from '@/locales'

const viewer = () => document.querySelector('[data-testid="image-viewer"]')

/** Mounts closed, then opens (the modal first, if asked), the way a page opens them. */
async function mountViewer(withModal = false) {
  i18n.global.locale.value = 'en'
  const modalOpen = ref(false)
  const viewerOpen = ref(false)
  const Host = defineComponent({
    setup: () => () => [
      h(BaseModal, {
        title: 'Products',
        open: modalOpen.value,
        'onUpdate:open': (value: boolean) => (modalOpen.value = value),
      }),
      h(BaseImageViewer, {
        open: viewerOpen.value,
        'onUpdate:open': (value: boolean) => (viewerOpen.value = value),
        src: 'https://img.test/full.webp',
        alt: 'Rice cooker',
      }),
    ],
  })
  const wrapper = mount(Host, { global: { plugins: [i18n] }, attachTo: document.body })
  if (withModal) {
    modalOpen.value = true
    await wrapper.vm.$nextTick()
  }
  viewerOpen.value = true
  await wrapper.vm.$nextTick()
  return { wrapper, modalOpen, viewerOpen }
}

describe('BaseImageViewer', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    document.body.style.overflow = ''
  })

  it('shows the full image without a caption and locks page scroll', async () => {
    const { wrapper, viewerOpen } = await mountViewer()

    expect(viewer()?.getAttribute('aria-label')).toBe('Rice cooker')
    expect(viewer()?.querySelector('img')?.getAttribute('src')).toBe('https://img.test/full.webp')
    expect(viewer()?.querySelector('img')?.getAttribute('alt')).toBe('Rice cooker')
    expect(viewer()?.textContent).not.toContain('Rice cooker')
    expect(document.body.style.overflow).toBe('hidden')

    ;(viewer()!.querySelector('button[aria-label="Close"]') as HTMLButtonElement).click()
    await wrapper.vm.$nextTick()
    expect(viewerOpen.value).toBe(false)
    expect(document.body.style.overflow).toBe('')
    wrapper.unmount()
  })

  it('closes on a click on the backdrop, not on the image', async () => {
    const { wrapper, viewerOpen } = await mountViewer()

    viewer()!.querySelector('img')!.click()
    expect(viewerOpen.value).toBe(true)
    ;(viewer() as HTMLElement).click()
    expect(viewerOpen.value).toBe(false)
    wrapper.unmount()
  })

  it('takes Escape before a modal underneath it', async () => {
    const { wrapper, modalOpen, viewerOpen } = await mountViewer(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(viewerOpen.value).toBe(false)
    expect(modalOpen.value).toBe(true)
    wrapper.unmount()
  })
})
