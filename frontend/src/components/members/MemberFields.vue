<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import BaseInput from '@/components/base/BaseInput.vue'

defineProps<{ disabled?: boolean }>()
const name = defineModel<string>('name', { required: true })
const phone = defineModel<string>('phone', { required: true })
const { t } = useI18n()
</script>

<template>
  <BaseInput
    v-model="name"
    :label="t('members.name')"
    :placeholder="t('members.namePlaceholder')"
    :maxlength="150"
    :disabled="disabled"
    required
  />
  <BaseInput
    v-model="phone"
    :label="t('members.phone')" optional
    :placeholder="t('members.phonePlaceholder')"
    :hint="t('members.phoneOptionalHint')"
    :maxlength="30"
    :disabled="disabled"
  />
</template>
