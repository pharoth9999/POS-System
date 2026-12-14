<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'

/** One row of the list. `id` '' is "all categories". */
export interface CategoryPickerOption {
  id: string
  /** Already translated. */
  label: string
  /** Extra text the list search matches, e.g. both names. Defaults to the label. */
  searchText?: string
  /** Shown at the end of the row, e.g. how many products the category has. */
  count?: number
}

/** The chosen category id; '' means all categories. */
const model = defineModel<string>({ default: '' })
const props = defineProps<{
  /** Every row, "all" (id '') first. */
  options: CategoryPickerOption[]
}>()

const { t } = useI18n()
/** Whether the list is open; bind it to pause page shortcuts while choosing. */
const open = defineModel<boolean>('open', { default: false })
const query = ref('')
const panelId = useId()
const panel = useTemplateRef<HTMLElement>('panel')
const trigger = useTemplateRef<HTMLElement>('trigger')

const selected = computed(() =>
  model.value ? props.options.find((option) => option.id === model.value) : undefined,
)
const filtered = computed(() => {
  const term = query.value.trim().toLocaleLowerCase()
  return props.options.filter((option) =>
    (option.searchText ?? option.label).toLocaleLowerCase().includes(term),
  )
})

function choose(id: string) {
  model.value = id
  close(true)
}

async function toggle() {
  if (open.value) {
    close(true)
    return
  }
  query.value = ''
  open.value = true
  await nextTick()
  panel.value?.querySelector('input')?.focus()
}

function close(restoreFocus = false) {
  open.value = false
  if (restoreFocus) trigger.value?.querySelector('button')?.focus()
}

function dismiss(target: EventTarget | null) {
  if (!open.value || !(target instanceof Node)) return
  if (panel.value?.contains(target) || trigger.value?.contains(target)) return
  close()
}

const onOutside = (event: PointerEvent) => dismiss(event.target)
const onFocusOut = (event: FocusEvent) => dismiss(event.relatedTarget)

/** Enter in the list search picks the only match. */
function chooseOnlyMatch(event: KeyboardEvent) {
  const [match] = filtered.value
  if (!event.isComposing && filtered.value.length === 1 && match) {
    event.preventDefault()
    choose(match.id)
  }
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
})
</script>

<template>
  <div class="relative z-10 min-w-0 max-w-full">
    <div ref="trigger" @focusout="onFocusOut">
      <BaseButton
        variant="secondary"
        class="max-w-full gap-2"
        :class="open ? 'ring-2 ring-brand-500' : ''"
        :aria-label="
          selected
            ? t('products.categoryFilter') + ': ' + selected.label
            : t('products.categoryFilter')
        "
        :aria-expanded="open"
        :aria-controls="open ? panelId : undefined"
        data-testid="category-picker"
        @click="toggle"
        @keydown.enter.stop
      >
        <span class="truncate">{{ selected ? selected.label : t('nav.categories') }}</span>
        <BaseIcon
          name="chevron-down"
          class="size-4 shrink-0 text-slate-500 motion-safe:transition-transform"
          :class="open && 'rotate-180'"
          aria-hidden="true"
        />
      </BaseButton>
    </div>
    <Transition
      enter-active-class="motion-safe:transition motion-safe:duration-150"
      leave-active-class="motion-safe:transition motion-safe:duration-100"
      enter-from-class="motion-safe:-translate-y-1 opacity-0"
      leave-to-class="motion-safe:-translate-y-1 opacity-0"
    >
      <section
        v-if="open"
        :id="panelId"
        ref="panel"
        :aria-label="t('nav.categories')"
        class="absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
        @focusout="onFocusOut"
      >
        <div class="border-b border-slate-100 p-3">
          <BaseSearchInput
            v-model="query"
            :label="t('pos.searchCategories')"
            @keydown.enter.stop="chooseOnlyMatch"
          />
        </div>
        <ul
          v-if="filtered.length"
          class="max-h-[min(22rem,50dvh)] space-y-1 overflow-y-auto overscroll-contain p-2"
        >
          <li v-for="option in filtered" :key="option.id">
            <button
              type="button"
              class="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
              :class="
                model === option.id
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-slate-700 hover:bg-slate-100'
              "
              :aria-pressed="model === option.id"
              :data-value="option.id"
              @click="choose(option.id)"
            >
              <span class="min-w-0 truncate">{{ option.label }}</span>
              <span v-if="option.count !== undefined" class="shrink-0 text-xs text-slate-500">{{
                option.count
              }}</span>
            </button>
          </li>
        </ul>
        <p v-else class="px-4 py-6 text-center text-sm text-slate-500" role="status">
          {{ t('pos.noMatchingCategories') }}
        </p>
      </section>
    </Transition>
  </div>
</template>
