<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>

<template>
  <!-- "(optional)" after the label of a field that may be left empty. -->
  <span class="font-normal text-slate-500">{{ t('common.optional') }}</span>
</template>
