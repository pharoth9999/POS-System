<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import ChangePasswordForm from '@/components/auth/ChangePasswordForm.vue'
import MemberLevelsForm from '@/components/settings/MemberLevelsForm.vue'

const { t } = useI18n()
</script>

<template>
  <div class="w-full space-y-6">
    <div>
      <h1 class="text-2xl font-bold tracking-tight text-slate-900">{{ t('nav.settings') }}</h1>
      <p class="mt-1 text-sm text-slate-500">{{ t('settings.accountDescription') }}</p>
    </div>

    <div class="grid w-full grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div class="mb-5 border-b border-slate-100 pb-4">
          <h2 class="text-lg font-semibold text-slate-900">{{ t('auth.passwordDialogTitle') }}</h2>
          <p class="mt-1 text-sm text-slate-500">{{ t('settings.passwordDescription') }}</p>
        </div>
        <ChangePasswordForm />
      </section>

      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div class="mb-5 border-b border-slate-100 pb-4">
          <h2 class="text-lg font-semibold text-slate-900">{{ t('settings.memberLevels.title') }}</h2>
          <p class="mt-1 text-sm text-slate-500">{{ t('settings.memberLevels.description') }}</p>
        </div>
        <MemberLevelsForm />
      </section>
    </div>
  </div>
</template>
