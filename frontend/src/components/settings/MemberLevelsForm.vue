<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseSkeleton from '@/components/base/BaseSkeleton.vue'
import SkeletonGroup from '@/components/base/SkeletonGroup.vue'
import MemberLevelBadge from '@/components/members/MemberLevelBadge.vue'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { memberService } from '@/services/memberService'
import type { MemberLevel } from '@/types'
import {
  hasMemberLevelChanges,
  type MemberLevelFieldError,
  planMemberLevelUpdates,
  validateMemberLevelDrafts,
} from '@/utils/memberLevels'

const { t, te } = useI18n()
const toast = useToast()

const levels = ref<MemberLevel[]>([])
const drafts = ref<Record<string, string>>({})
const loading = ref(false)
const loadError = ref('')
const saving = ref(false)
const submitted = ref(false)
const formError = ref('')
const formNotice = ref('')

function levelLabel(level: MemberLevel): string {
  const key = `members.levels.${level.name}`
  return te(key) ? t(key) : level.name
}

function syncDrafts(items: MemberLevel[]) {
  const sorted = [...items].sort((a, b) => a.sortOrder - b.sortOrder)
  levels.value = sorted
  drafts.value = Object.fromEntries(sorted.map((item) => [item.id, item.minTotalSpend]))
}

async function loadLevels() {
  loading.value = true
  loadError.value = ''
  try {
    syncDrafts(await memberService.listLevels())
  } catch (error: unknown) {
    const apiError = toApiError(error)
    loadError.value = t(apiError.isNetworkError ? 'errors.network' : 'settings.memberLevels.loadError')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void loadLevels()
})

const validationErrors = computed<Record<string, MemberLevelFieldError>>(() =>
  validateMemberLevelDrafts(levels.value, drafts.value),
)

const hasChanges = computed(() => hasMemberLevelChanges(levels.value, drafts.value))

function formatFieldError(levelId: string): string | null {
  if (!submitted.value) return null
  const err = validationErrors.value[levelId]
  if (!err) return null
  if (err.key === 'settings.memberLevels.orderError') {
    return t(err.key, { previous: levelLabel(err.previous), amount: err.amount })
  }
  return t(err.key)
}

async function submit() {
  submitted.value = true
  formError.value = ''
  formNotice.value = ''

  if (Object.keys(validationErrors.value).length > 0) return

  const updates = planMemberLevelUpdates(levels.value, drafts.value)
  if (updates.length === 0) return

  saving.value = true
  try {
    for (const update of updates) {
      const updated = await memberService.updateLevel(update.id, {
        minTotalSpend: update.minTotalSpend,
      })
      levels.value = levels.value.map((level) => (level.id === updated.id ? updated : level))
      drafts.value[updated.id] = updated.minTotalSpend
    }
    submitted.value = false
    formNotice.value = t('settings.memberLevels.saved')
    toast.success(t('settings.memberLevels.saved'))
  } catch (error: unknown) {
    const apiError = toApiError(error)
    formError.value = t(apiError.isNetworkError ? 'errors.network' : 'settings.memberLevels.saveFailed')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <SkeletonGroup v-if="loading" class="space-y-4">
    <div v-for="n in 3" :key="n" class="flex items-end gap-4">
      <BaseSkeleton class="mb-2 h-7 w-24 shrink-0" />
      <div class="min-w-0 flex-1 space-y-2">
        <BaseSkeleton class="h-4 w-1/2" />
        <BaseSkeleton class="h-11" />
      </div>
    </div>
  </SkeletonGroup>

  <p v-else-if="loadError" role="alert" class="text-sm text-red-600">
    {{ loadError }}
    <button type="button" class="ml-2 font-semibold underline" @click="loadLevels">
      {{ t('common.retry') }}
    </button>
  </p>

  <form v-else class="space-y-4" novalidate @submit.prevent="submit">
    <div
      v-for="level in levels"
      :key="level.id"
      class="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4"
    >
      <div class="sm:w-28 sm:pt-8">
        <MemberLevelBadge :level="level" />
      </div>
      <BaseInput
        v-model="drafts[level.id]"
        class="flex-1"
        :label="t('settings.memberLevels.thresholdLabel', { level: levelLabel(level) })"
        inputmode="decimal"
        :placeholder="t('products.placeholder.price')"
        :error="formatFieldError(level.id)"
        :disabled="saving"
        required
      />
    </div>

    <p v-if="formError" role="alert" class="text-sm text-red-600">{{ formError }}</p>
    <p v-if="formNotice" role="status" class="text-sm text-emerald-700">{{ formNotice }}</p>

    <div class="flex justify-end pt-2">
      <BaseButton type="submit" :loading="saving" :disabled="!hasChanges">
        {{ t('common.save') }}
      </BaseButton>
    </div>
  </form>
</template>
