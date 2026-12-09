<script setup lang="ts">
import { ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseIcon from '@/components/base/BaseIcon.vue'

/**
 * A dashed box to drop an image on, or "browse" for one. With `previewUrl` it shows the image
 * and a Remove button. It only hands over the file (`pick`); the parent checks type and size.
 *   <BaseImageDropzone :preview-url="url" :hint="t('…')" accept="image/png,image/jpeg"
 *     @pick="onFile" @remove="onRemove" />
 */
const props = defineProps<{
  /** The current or chosen image, or null for the empty box. */
  previewUrl: string | null
  /** Already translated, e.g. "Supports PNG, JPG & WEBP up to 2 MB". */
  hint: string
  /** For the file picker, e.g. "image/png,image/jpeg". */
  accept: string
  /** Name of the hidden file input (forms and tests find it by name). */
  name?: string
  disabled?: boolean
  /** Already translated. */
  error?: string
}>()
const emit = defineEmits<{ pick: [file: File]; remove: [] }>()
const { t } = useI18n()

const input = useTemplateRef<HTMLInputElement>('input')
const dragging = ref(false)

function browse() {
  if (!props.disabled) input.value?.click()
}

function onChange(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = '' // choosing the same file again still fires change
  if (file) emit('pick', file)
}

function onDragOver(event: DragEvent) {
  if (props.disabled) return
  event.preventDefault() // allows the drop
  dragging.value = true
}

function onDragLeave(event: DragEvent) {
  // Moving over a child fires dragleave on the box too; only leaving the box counts.
  const next = event.relatedTarget as Node | null
  if (!next || !(event.currentTarget as Node).contains(next)) dragging.value = false
}

function onDrop(event: DragEvent) {
  event.preventDefault()
  dragging.value = false
  const file = event.dataTransfer?.files[0]
  if (file && !props.disabled) emit('pick', file)
}
</script>

<template>
  <div class="space-y-1.5">
    <div
      class="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors"
      :class="[
        dragging ? 'border-brand-500 bg-brand-50' : 'border-slate-300 bg-white',
        error && !dragging && 'border-red-400',
        disabled && 'opacity-60',
      ]"
      data-testid="dropzone"
      @dragenter="onDragOver"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @drop="onDrop"
    >
      <img
        v-if="previewUrl"
        :src="previewUrl"
        :alt="t('upload.preview')"
        class="max-h-40 rounded-xl object-contain"
      />
      <div v-else class="grid size-16 place-items-center rounded-2xl bg-brand-50">
        <BaseIcon name="photo" class="size-8 text-brand-600" />
      </div>

      <p class="font-semibold text-slate-900">
        <i18n-t :keypath="previewUrl ? 'upload.replace' : 'upload.drop'" tag="span">
          <template #browse>
            <button
              type="button"
              class="font-semibold text-brand-600 underline-offset-2 hover:underline"
              :disabled="disabled"
              @click="browse"
            >
              {{ t('upload.browse') }}
            </button>
          </template>
        </i18n-t>
      </p>
      <p class="text-sm text-slate-400">{{ hint }}</p>
      <button
        v-if="previewUrl"
        type="button"
        class="text-sm font-medium text-red-600 hover:underline"
        :disabled="disabled"
        @click="emit('remove')"
      >
        {{ t('upload.remove') }}
      </button>
      <input
        ref="input"
        type="file"
        :name="name"
        :accept="accept"
        class="hidden"
        @change="onChange"
      />
    </div>
    <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
  </div>
</template>
