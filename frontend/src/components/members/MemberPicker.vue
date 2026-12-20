<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import MemberLevelBadge from '@/components/members/MemberLevelBadge.vue'
import { memberService } from '@/services/memberService'
import type { Member } from '@/types'

/** The chosen member; null = walk-in. */
const model = defineModel<Member | null>({ default: null })
/** Whether the list is open; bind it to pause page shortcuts while choosing. */
const open = defineModel<boolean>('open', { default: false })
defineProps<{ allowCreate?: boolean }>()
const emit = defineEmits<{ create: [] }>()

const { t } = useI18n()
const query = ref('')
const results = ref<Member[]>([])
const loading = ref(false)
const failed = ref(false)
const panelId = useId()
const root = useTemplateRef<HTMLElement>('root')
const trigger = useTemplateRef<HTMLButtonElement>('trigger')
let debounce: ReturnType<typeof setTimeout> | undefined
let request = 0

/** Loads members for the search text; empty text lists the first ones, so the list is never blank. */
async function load(term: string) {
  const mine = ++request
  loading.value = true
  failed.value = false
  try {
    const page = await memberService.list({
      ...(term ? { search: term } : {}),
      page: 1,
      limit: 10,
    })
    if (mine === request) results.value = page.items
  } catch {
    if (mine === request) failed.value = true
  } finally {
    if (mine === request) loading.value = false
  }
}

watch(query, (value) => {
  clearTimeout(debounce)
  debounce = setTimeout(() => void load(value.trim()), 250)
})

async function toggle() {
  if (open.value) {
    close(true)
    return
  }
  query.value = ''
  results.value = []
  open.value = true
  void load('')
  await nextTick()
  root.value?.querySelector<HTMLInputElement>('input[type="search"]')?.focus()
}

function close(restoreFocus = false) {
  open.value = false
  clearTimeout(debounce)
  if (restoreFocus) trigger.value?.focus()
}

function choose(member: Member) {
  model.value = member
  close()
}

function createMember() {
  close(true)
  emit('create')
}

/** Enter in the search picks the only result. */
function chooseOnlyMatch(event: KeyboardEvent) {
  const [match] = results.value
  if (!event.isComposing && results.value.length === 1 && match && !loading.value) {
    event.preventDefault()
    choose(match)
  }
}

function onOutside(event: PointerEvent) {
  if (open.value && event.target instanceof Node && !root.value?.contains(event.target)) close()
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) close(true)
}

onMounted(() => {
  document.addEventListener('pointerdown', onOutside)
  document.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onOutside)
  document.removeEventListener('keydown', onKeydown)
  clearTimeout(debounce)
})
</script>

<template>
  <div ref="root" class="relative z-10">
    <button
      ref="trigger"
      type="button"
      class="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-brand-50 px-3 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-100"
      :class="open && 'ring-2 ring-brand-500'"
      :aria-expanded="open"
      :aria-controls="open ? panelId : undefined"
      data-testid="member-picker"
      @click="toggle"
      @keydown.enter.stop
    >
      + {{ t('pos.findMember') }}
    </button>
    <Transition
      enter-active-class="motion-safe:transition motion-safe:duration-150"
      leave-active-class="motion-safe:transition motion-safe:duration-100"
      enter-from-class="motion-safe:-translate-y-1 opacity-0"
      leave-to-class="motion-safe:-translate-y-1 opacity-0"
    >
      <section
        v-if="open"
        :id="panelId"
        :aria-label="t('pos.memberSearch')"
        class="absolute inset-x-0 top-full mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
      >
        <div class="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <BaseSearchInput
            v-model="query"
            :label="t('pos.memberSearch')"
            :placeholder="t('pos.memberSearchPlaceholder')"
            class="min-w-36 flex-1"
            @keydown.enter.stop="chooseOnlyMatch"
          />
          <BaseButton v-if="allowCreate" variant="secondary" @click="createMember" @keydown.enter.stop>
            <span aria-hidden="true">+</span>{{ t('members.add') }}
          </BaseButton>
        </div>
        <p v-if="failed" class="px-4 py-6 text-center text-sm text-red-700" role="alert">
          {{ t('errors.unexpected') }}
        </p>
        <p
          v-else-if="loading && !results.length"
          class="px-4 py-6 text-center text-sm text-slate-500"
          role="status"
        >
          {{ t('common.loading') }}
        </p>
        <ul
          v-else-if="results.length"
          class="max-h-[min(20rem,45dvh)] space-y-1 overflow-y-auto overscroll-contain p-2"
          :aria-busy="loading"
        >
          <li v-for="member in results" :key="member.id">
            <button
              type="button"
              class="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
              :data-value="member.id"
              @click="choose(member)"
            >
              <span class="min-w-0">
                <span class="block truncate font-medium text-slate-900">{{ member.name }}</span>
                <span class="block truncate text-xs text-slate-500">
                  {{ member.code }}<template v-if="member.phone"> · {{ member.phone }}</template>
                </span>
              </span>
              <MemberLevelBadge :level="member.level" class="shrink-0" />
            </button>
          </li>
        </ul>
        <p v-else class="px-4 py-6 text-center text-sm text-slate-500" role="status">
          {{ t('pos.noMembers') }}
        </p>
      </section>
    </Transition>
  </div>
</template>
