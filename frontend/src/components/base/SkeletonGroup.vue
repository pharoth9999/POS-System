<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/** Wraps the `BaseSkeleton` blocks of one loading area: screen readers hear "Loading…" once. */
const { t } = useI18n()
</script>

<template>
  <div role="status" data-testid="skeleton">
    <span class="sr-only">{{ t('common.loading') }}</span>
    <slot />
  </div>
</template>
