<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import BaseIconButton from '@/components/base/BaseIconButton.vue'

/**
 * A list row's pencil (edit) and trash (delete) buttons. Leave out `deletable` for a list without
 * delete (Suppliers). `deleteTitle` explains a disabled delete, e.g. "Used by 3 products".
 * The default slot adds more `<BaseIconButton>`s between the pencil and the trash (Users: reset
 * password, activate / deactivate). Every button shows what it does in a tooltip on hover.
 */
withDefaults(
  defineProps<{
    name: string
    disabled?: boolean
    editDisabled?: boolean
    deletable?: boolean
    deleteDisabled?: boolean
    deleteTitle?: string
  }>(),
  {
    disabled: false,
    editDisabled: false,
    deletable: false,
    deleteDisabled: false,
    deleteTitle: undefined,
  },
)
defineEmits<{ edit: []; delete: [] }>()
const { t } = useI18n()
</script>

<template>
  <div class="flex items-center justify-end gap-1">
    <BaseIconButton
      icon="pencil"
      icon-class="size-4.5"
      :label="t('catalog.edit')"
      :name="name"
      :disabled="disabled || editDisabled"
      @click="$emit('edit')"
    />
    <slot />
    <BaseIconButton
      v-if="deletable"
      icon="trash"
      tone="red"
      :label="t('catalog.delete')"
      :name="name"
      :hint="deleteDisabled ? deleteTitle : undefined"
      :disabled="disabled || deleteDisabled"
      @click="$emit('delete')"
    />
  </div>
</template>
