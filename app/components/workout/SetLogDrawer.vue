/**
 * Bottom sheet drawer for logging a workout set with large, thumb-friendly inputs.
 * Replaces the cramped inline editing form to prevent iOS auto-zoom and improve mobile UX.
 */
<script setup lang="ts">

import type { ExerciseSetDetail } from '~/types/program'
import type { CompletedSetRecord } from '~/types/workout'

const props = defineProps<{
  set: ExerciseSetDetail & { setNumber: number | null }
  completedSet: CompletedSetRecord | null
  open: boolean
  loading: boolean
  canDelete?: boolean
  isSwapped?: boolean
  /** A bodyweight exercise: ask for reps only. */
  bodyweight?: boolean
}>()

const emit = defineEmits<{
  log: [reps: number | null, weight: number | null]
  close: []
  delete: []
}>()

const editWeight = ref<number | null>(null)
const editReps = ref<number | null>(null)
const weightInputRef = ref<HTMLInputElement | null>(null)
const repsInputRef = ref<HTMLInputElement | null>(null)

const drawerTitle = computed(() => (props.set.setNumber != null ? `Set ${props.set.setNumber}` : 'Extra Set'))
const drawerDescription = computed(() => {
  const what = props.bodyweight ? 'reps' : 'weight and reps'
  return props.set.setNumber != null ? `Enter ${what} for set ${props.set.setNumber}` : `Enter ${what} for extra set`
})

// Sync drawer open state with prop, emit close when dismissed
const isOpen = computed({
  get: () => props.open,
  set: (v: boolean) => {
    if (!v) emit('close')
  },
})

// Reset form values when drawer opens (immediate: true handles the v-if mount-with-open=true case)
watch(() => props.open, async (opened) => {
  if (opened) {
    if (props.set.setNumber != null) {
      // Template set: use completed values; for swapped exercises skip the prescribed fallback
      editWeight.value = props.completedSet?.weight ?? (props.isSwapped ? null : props.set.weight)
      editReps.value = props.completedSet?.reps ?? (props.isSwapped ? null : props.set.reps)
    } else {
      // Extra set: use completed values if editing, else start blank
      editWeight.value = props.completedSet?.weight ?? null
      editReps.value = props.completedSet?.reps ?? null
    }
    await nextTick()
    ;(props.bodyweight ? repsInputRef : weightInputRef).value?.focus()
  }
}, { immediate: true })

function handleLog(): void {
  // Bodyweight hides the field; pass back any weight logged before, rather
  // than wiping a value the user can't see.
  const weight = props.bodyweight
    ? (props.completedSet?.weight ?? null)
    : (Number.isFinite(editWeight.value) ? editWeight.value : null)
  const reps = Number.isFinite(editReps.value) ? editReps.value : null
  emit('log', reps, weight)
}

function formatTarget(): string {
  if (props.set.setNumber == null || props.isSwapped) return ''
  const parts: string[] = []
  if (props.set.weight != null) parts.push(`${props.set.weight} lbs`)
  if (props.set.reps != null) parts.push(`${props.set.reps} reps`)
  if (parts.length === 0) return ''
  let target = parts.join(' \u00d7 ')
  if (props.set.effortTarget) target += ` at ${props.set.effortTarget}`
  return target
}
</script>

<template>
  <UDrawer v-model:open="isOpen" direction="bottom" :title="drawerTitle" :description="drawerDescription">
    <template #content>
      <div class="mx-auto w-full max-w-lg px-5 pb-8 pt-4">
        <!-- Header -->
        <div class="mb-4 flex items-center justify-between">
          <h3 class="text-lg font-semibold text-label">{{ drawerTitle }}</h3>
          <button
            class="rounded-full p-1.5 text-label-secondary transition-colors hover:bg-label-secondary/10 hover:text-label"
            aria-label="Close"
            @click="emit('close')"
          >
            <UIcon name="i-lucide-x" class="size-5" />
          </button>
        </div>

        <!-- Target context -->
        <p v-if="formatTarget()" class="mb-5 text-sm text-label-secondary">
          Target: {{ formatTarget() }}
        </p>

        <!-- Inputs -->
        <div class="mb-5 flex gap-4">
          <div v-if="!bodyweight" class="flex-1">
            <label for="drawer-weight" class="mb-1.5 block text-sm font-medium text-label">
              Weight (lbs)
            </label>
            <input
              id="drawer-weight"
              ref="weightInputRef"
              v-model.number="editWeight"
              type="number"
              inputmode="decimal"
              step="any"
              placeholder="0"
              class="w-full rounded-tile bg-fill px-4 py-3 text-lg text-label outline-none ring-1 ring-separator transition-shadow focus:ring-2 focus:ring-tint"
            >
          </div>
          <div class="flex-1">
            <label for="drawer-reps" class="mb-1.5 block text-sm font-medium text-label">
              Reps
            </label>
            <input
              id="drawer-reps"
              ref="repsInputRef"
              v-model.number="editReps"
              type="number"
              inputmode="numeric"
              :placeholder="!isSwapped && set.reps != null ? String(set.reps) : '0'"
              class="w-full rounded-tile bg-fill px-4 py-3 text-lg text-label outline-none ring-1 ring-separator transition-shadow focus:ring-2 focus:ring-tint"
            >
          </div>
        </div>

        <!-- Submit -->
        <UButton
          color="primary"
          size="lg"
          block
          class="py-5 text-base"
          :loading="loading"
          @click="handleLog"
        >
          Log Set
        </UButton>

        <!-- Delete (only for already-completed sets) -->
        <UButton
          v-if="canDelete"
          color="error"
          variant="ghost"
          size="sm"
          block
          class="mt-2"
          @click="emit('delete')"
        >
          Delete Set
        </UButton>
      </div>
    </template>
  </UDrawer>
</template>
