/**
 * Displays a single exercise group within a workout session, handling both standard and superset
 * layouts with collapsible set rows, inline notes, and rest-time display.
 */
<script setup lang="ts">
import type { ExerciseGroupDetail } from '~/types/program'
import type { WorkoutExerciseSwap, CompletedSetRecord, EditingContext } from '~/types/workout'

const props = defineProps<{
  group: ExerciseGroupDetail
  completedSets: Map<string, CompletedSetRecord>
  extraCompletedSets: Map<string, CompletedSetRecord>
  exerciseSwaps: WorkoutExerciseSwap[]
  editable: boolean
  recordingSetId: string | null
  completingGroup?: boolean
  disableExtraSets?: boolean
  disableExerciseSwaps?: boolean
  /** An extra set is being created — blocks a second Add Set tap. */
  addingExtraSet?: boolean
}>()

const emit = defineEmits<{
  edit: [context: EditingContext]
  'add-extra-set': [programExerciseId: string]
  swap: [programExerciseId: string]
  'group-complete': []
}>()

const expandedExercises = ref(new Set<string>())
const notesVisibleFor = ref<string | null>(null)

const supersetRootEl = ref<HTMLElement | null>(null)
const standardRootEl = ref<HTMLElement | null>(null)

// Per-user exercise notes state
const trendDrawerOpen = ref(false)
const trendExerciseId = ref<string | null>(null)
const trendExerciseName = ref<string | null>(null)

function openTrend(exerciseId: string, exerciseName: string): void {
  trendExerciseId.value = exerciseId
  trendExerciseName.value = exerciseName
  trendDrawerOpen.value = true
}

const userNotesOpen = ref<string | null>(null)  // ProgramExercise.id currently open
const userNotesContent = ref<Record<string, string>>({})  // exerciseId → text
const userNotesSaving = ref<Record<string, boolean>>({})
const userNotesLoaded = ref(new Set<string>())  // exerciseIds fetched
const userNotesLoading = ref(new Set<string>())

function exerciseNotes(ex: ExerciseGroupDetail['exercises'][number]): string | null {
  const trimmed = ex.sets.map(s => s.notes?.trim()).filter((n): n is string => !!n)
  const unique = [...new Set(trimmed)]
  return unique.length ? unique.join(' / ') : null
}

function toggleNotes(exId: string, event: Event): void {
  event.stopPropagation()
  notesVisibleFor.value = notesVisibleFor.value === exId ? null : exId
}

function toggleExercise(id: string): void {
  if (expandedExercises.value.has(id)) {
    expandedExercises.value.delete(id)
  } else {
    expandedExercises.value.add(id)
  }
}

/** A reps-only exercise (bodyweight or band) logs no weight, so its set table drops the lb column. */
function isBodyweight(ex: ExerciseGroupDetail['exercises'][number]): boolean {
  return !logsWeight(ex.exercise.loadType)
}

function isSetCompleted(exerciseSetId: string): boolean {
  return props.completedSets.has(exerciseSetId)
}

function getCompletedSet(exerciseSetId: string): CompletedSetRecord | null {
  return props.completedSets.get(exerciseSetId) ?? null
}

function isExerciseComplete(ex: ExerciseGroupDetail['exercises'][number]): boolean {
  if (ex.sets.length === 0) return false
  // For swapped exercises only the first 3 sets are shown/logged; check only those
  const setsToCheck = hasSwap(ex.id) ? ex.sets.slice(0, 3) : ex.sets
  return setsToCheck.every(set => props.completedSets.has(set.id))
}

function formatRest(seconds: number | null): string {
  const s = seconds ?? 120
  if (s < 60) return `${s}s`
  const min = s / 60
  return Number.isInteger(min) ? `${min} min` : `${min} min`
}

function getExtraCompletedSets(programExerciseId: string): CompletedSetRecord[] {
  return [...props.extraCompletedSets.values()]
    .filter(cs => cs.programExerciseId === programExerciseId)
}

function hasSwap(programExerciseId: string): boolean {
  return props.exerciseSwaps.some(s => s.programExerciseId === programExerciseId)
}

const isGroupComplete = computed(() =>
  props.group.exercises.length > 0 && props.group.exercises.every(ex => isExerciseComplete(ex))
)

function expandAll(): void {
  if (props.group.type === 'SUPERSET') {
    props.group.exercises.forEach(ex => expandedExercises.value.add(ex.id))
  } else {
    expandedExercises.value.add(props.group.id)
  }
}

function collapseAll(): void {
  if (props.group.type === 'SUPERSET') {
    props.group.exercises.forEach(ex => expandedExercises.value.delete(ex.id))
  } else {
    expandedExercises.value.delete(props.group.id)
  }
}

function scrollIntoView(): void {
  const el = supersetRootEl.value ?? standardRootEl.value
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

defineExpose({ expandAll, collapseAll, scrollIntoView })

onMounted(async () => {
  await Promise.allSettled(
    props.group.exercises.map(async (ex) => {
      if (userNotesLoaded.value.has(ex.exercise.id)) return
      try {
        const data = await $fetch<{ notes: string | null }>(`/api/exercises/${ex.exercise.id}/notes`)
        userNotesContent.value[ex.exercise.id] = data.notes ?? ''
        userNotesLoaded.value.add(ex.exercise.id)
      } catch {
        // silent — icon stays unhighlighted; will retry when user opens notes
      }
    })
  )
})


async function toggleUserNotes(exerciseId: string, programExerciseId: string): Promise<void> {
  if (userNotesOpen.value === programExerciseId) {
    userNotesOpen.value = null
    return
  }
  userNotesOpen.value = programExerciseId
  expandedExercises.value.add(props.group.type === 'SUPERSET' ? programExerciseId : props.group.id)
  if (!userNotesLoaded.value.has(exerciseId)) {
    userNotesLoading.value.add(exerciseId)
    try {
      const data = await $fetch<{ notes: string | null }>(`/api/exercises/${exerciseId}/notes`)
      userNotesContent.value[exerciseId] = data.notes ?? ''
      userNotesLoaded.value.add(exerciseId)
    } catch {
      // leave userNotesContent unchanged; do not mark as loaded
    } finally {
      userNotesLoading.value.delete(exerciseId)
    }
  }
}

const notesDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>()

async function saveUserNotes(exerciseId: string, notes: string): Promise<void> {
  if (!userNotesLoaded.value.has(exerciseId)) return
  userNotesContent.value = { ...userNotesContent.value, [exerciseId]: notes }
  const prev = notesDebounceTimers.get(exerciseId)
  if (prev) clearTimeout(prev)
  notesDebounceTimers.set(exerciseId, setTimeout(async () => {
    notesDebounceTimers.delete(exerciseId)
    userNotesSaving.value = { ...userNotesSaving.value, [exerciseId]: true }
    try {
      await $fetch(`/api/exercises/${exerciseId}/notes`, { method: 'PUT', body: { notes } })
    } finally {
      userNotesSaving.value = { ...userNotesSaving.value, [exerciseId]: false }
    }
  }, 800))
}
</script>

<template>
  <!-- Superset wrapper -->
  <div
    v-if="group.type === 'SUPERSET'"
    ref="supersetRootEl"
    class="relative rounded-card border border-tint/30 p-1.5 pt-2"
  >
    <span class="absolute -left-2 -top-2 flex size-5 items-center justify-center rounded-full border border-tint/50 bg-canvas text-caption2 font-semibold text-tint">SS</span>
    <div class="space-y-1.5">
      <div
        v-for="(ex, exIdx) in group.exercises"
        :key="ex.id"
        class="rounded-tile bg-surface"
      >
        <div
          role="button"
          tabindex="0"
          class="flex w-full items-center gap-3 rounded-tile px-3 py-3 text-left"
          @click="toggleExercise(ex.id)"
          @keydown.enter="toggleExercise(ex.id)"
          @keydown.space.prevent="toggleExercise(ex.id)"
        >
          <div class="min-w-0 flex-1">
            <!-- Row 1: Name + action icons -->
            <div class="flex items-center gap-1.5">
              <p class="min-w-0 truncate font-medium text-label">{{ ex.exercise.name }}</p>
              <!-- Program set notes icon -->
              <span
                v-if="exerciseNotes(ex)"
                role="button"
                tabindex="0"
                aria-label="Toggle notes"
                class="inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-separator text-caption2 text-label-secondary"
                @click="toggleNotes(ex.id, $event)"
                @keydown.enter="toggleNotes(ex.id, $event)"
              >i</span>
              <!-- Personal notes emoji -->
              <button
                type="button"
                :aria-label="userNotesOpen === ex.id ? 'Close personal notes' : 'Open personal notes'"
                class="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-footnote leading-none transition-all"
                :class="userNotesContent[ex.exercise.id] ? 'opacity-100' : 'opacity-50 hover:opacity-100'"
                @click.stop="toggleUserNotes(ex.exercise.id, ex.id)"
              >📝</button>
              <!-- Swap emoji -->
              <button
                v-if="editable && !disableExerciseSwaps"
                type="button"
                :aria-label="hasSwap(ex.id) ? 'Change swapped exercise' : 'Swap exercise'"
                class="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-footnote leading-none transition-all"
                :class="hasSwap(ex.id) ? 'opacity-100' : 'opacity-50 hover:opacity-100'"
                @click.stop="emit('swap', ex.id)"
              >🔁</button>
            </div>
            <!-- Row 2: chips -->
            <div class="mt-1.5 flex items-center gap-1.5">
              <span
                v-if="exIdx === group.exercises.length - 1"
                class="inline-flex shrink-0 items-center gap-1 rounded-chip bg-label-secondary/15 px-2 py-1 text-caption2 text-label-secondary"
              >
                <span>⏱️</span><span>{{ formatRest(group.restSeconds) }}</span>
              </span>
              <span
                role="button"
                class="inline-flex cursor-pointer items-center gap-1 rounded-chip bg-label-secondary/15 px-2 py-1 text-caption2 text-label-secondary transition-colors hover:bg-label-secondary/20 hover:text-label"
                @click.stop="openTrend(ex.exercise.id, ex.exercise.name)"
              >
                <span>📈</span><span>Trend</span>
              </span>
            </div>
          </div>
          <UIcon
            v-if="isExerciseComplete(ex)"
            name="i-lucide-check-circle-2"
            class="size-5 shrink-0 text-ios-green"
          />
          <UIcon
            :name="expandedExercises.has(ex.id) ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
            class="size-6 shrink-0 text-label-secondary"
          />
        </div>

        <!-- Program notes box -->
        <div v-if="notesVisibleFor === ex.id && exerciseNotes(ex)" class="mx-3 mb-2 rounded-chip bg-label-secondary/15 px-3 py-2 text-xs text-label">
          {{ exerciseNotes(ex) }}
        </div>

        <div
          class="grid overflow-hidden transition-all duration-200 ease-in-out"
          :class="expandedExercises.has(ex.id) ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'"
        >
          <div class="min-h-0">
            <div class="border-t border-separator px-3 pb-3 pt-2">
              <!-- Inline personal notes -->
              <div v-if="userNotesOpen === ex.id" class="mx-1 mb-2 mt-1">
                <AppSkeleton v-if="userNotesLoading.has(ex.exercise.id)" :height="64" />
                <template v-else>
                  <textarea
                    :value="userNotesContent[ex.exercise.id] ?? ''"
                    rows="3"
                    placeholder="Your personal notes for this exercise..."
                    class="w-full resize-none rounded-chip bg-label-secondary/15 px-3 py-2 text-base text-label placeholder-label-tertiary outline-none focus:ring-1 focus:ring-tint"
                    @input="saveUserNotes(ex.exercise.id, ($event.target as HTMLTextAreaElement).value)"
                    @blur="saveUserNotes(ex.exercise.id, ($event.target as HTMLTextAreaElement).value)"
                  />
                  <p class="mt-0.5 text-right text-xs text-label-tertiary" :class="{ invisible: !userNotesSaving[ex.exercise.id] }">
                    Saving...
                  </p>
                </template>
              </div>

              <div
                class="grid items-center pb-2 text-caption2 font-semibold uppercase text-label-secondary"
                :class="isBodyweight(ex) ? 'grid-cols-4' : 'grid-cols-5'"
              >
                <span class="text-center font-medium">#</span>
                <span v-if="!isBodyweight(ex)" class="text-center font-medium">lb</span>
                <span class="text-center font-medium">Reps</span>
                <span class="text-center font-medium">Effort</span>
                <span class="text-center font-medium">Done</span>
              </div>
              <div>
                <WorkoutSetRow
                  v-for="set in (hasSwap(ex.id) ? ex.sets.slice(0, 3) : ex.sets)"
                  :key="set.id"
                  :set="set"
                  :completed-set="getCompletedSet(set.id)"
                  :loading="recordingSetId === set.id"
                  :editable="editable"
                  :is-swapped="hasSwap(ex.id)"
                  :bodyweight="isBodyweight(ex)"
                  @edit="emit('edit', { type: 'template', exerciseSetId: set.id })"
                />
                <!-- Extra sets -->
                <WorkoutExtraSetRow
                  v-for="(extraSet, idx) in getExtraCompletedSets(ex.id)"
                  :key="extraSet.id"
                  :set-number="(hasSwap(ex.id) ? 3 : ex.sets.length) + idx + 1"
                  :completed-set="extraSet"
                  :loading="recordingSetId === extraSet.id"
                  :editable="editable"
                  :bodyweight="isBodyweight(ex)"
                  @edit="emit('edit', { type: 'extra', completedSetId: extraSet.id, programExerciseId: ex.id })"
                />
              </div>
              <!-- Add Set button -->
              <button
                v-if="editable && !disableExtraSets"
                type="button"
                class="mt-1 flex w-full items-center justify-center gap-1.5 rounded-chip py-2 text-xs text-label-tertiary transition-colors hover:text-label-secondary disabled:pointer-events-none disabled:opacity-50"
                :disabled="addingExtraSet"
                @click.stop="emit('add-extra-set', ex.id)"
              >
                <UIcon name="i-lucide-plus" class="size-3" />
                Add Set
              </button>
              <!-- Complete Set button -->
              <UButton
                v-if="editable"
                color="primary"
                size="sm"
                block
                class="mt-2"
                :loading="completingGroup"
                :disabled="completingGroup"
                @click.stop="emit('group-complete')"
              >
                Complete Set
              </UButton>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Standard (single exercise) card -->
  <div
    v-else
    ref="standardRootEl"
    class="rounded-tile bg-surface"
  >
    <template v-if="group.exercises[0]">
      <div
        role="button"
        tabindex="0"
        class="flex w-full items-center gap-3 rounded-tile px-3 py-3 text-left"
        @click="toggleExercise(group.id)"
        @keydown.enter="toggleExercise(group.id)"
        @keydown.space.prevent="toggleExercise(group.id)"
      >
        <div class="min-w-0 flex-1">
          <!-- Row 1: Name + action icons -->
          <div class="flex items-center gap-1.5">
            <p class="min-w-0 truncate font-medium text-label">{{ group.exercises[0].exercise.name }}</p>
            <!-- Program set notes icon -->
            <span
              v-if="exerciseNotes(group.exercises[0])"
              role="button"
              tabindex="0"
              aria-label="Toggle notes"
              class="inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-separator text-caption2 text-label-secondary"
              @click="toggleNotes(group.exercises[0].id, $event)"
              @keydown.enter="toggleNotes(group.exercises[0].id, $event)"
            >i</span>
            <!-- Personal notes emoji -->
            <button
              type="button"
              :aria-label="userNotesOpen === group.exercises[0].id ? 'Close personal notes' : 'Open personal notes'"
              class="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-footnote leading-none transition-all"
              :class="userNotesContent[group.exercises[0].exercise.id] ? 'opacity-100' : 'opacity-50 hover:opacity-100'"
              @click.stop="toggleUserNotes(group.exercises[0].exercise.id, group.exercises[0].id)"
            >📝</button>
            <!-- Swap emoji -->
            <button
              v-if="editable && !disableExerciseSwaps"
              type="button"
              :aria-label="hasSwap(group.exercises[0].id) ? 'Change swapped exercise' : 'Swap exercise'"
              class="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-footnote leading-none transition-all"
              :class="hasSwap(group.exercises[0].id) ? 'opacity-100' : 'opacity-50 hover:opacity-100'"
              @click.stop="emit('swap', group.exercises[0].id)"
            >🔁</button>
          </div>
          <!-- Row 2: chips -->
          <div class="mt-1.5 flex items-center gap-1.5">
            <span class="inline-flex shrink-0 items-center gap-1 rounded-chip bg-label-secondary/15 px-2 py-1 text-caption2 text-label-secondary">
              <span>⏱️</span><span>{{ formatRest(group.restSeconds) }}</span>
            </span>
            <span
              role="button"
              class="inline-flex cursor-pointer items-center gap-1 rounded-chip bg-label-secondary/15 px-2 py-1 text-caption2 text-label-secondary transition-colors hover:bg-label-secondary/20 hover:text-label"
              @click.stop="openTrend(group.exercises[0].exercise.id, group.exercises[0].exercise.name)"
            >
              <span>📈</span><span>Trend</span>
            </span>
          </div>
        </div>
        <UIcon
          v-if="isExerciseComplete(group.exercises[0])"
          name="i-lucide-check-circle-2"
          class="size-5 shrink-0 text-ios-green"
        />
        <UIcon
          :name="expandedExercises.has(group.id) ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
          class="size-6 shrink-0 text-label-secondary"
        />
      </div>

      <!-- Program notes box -->
      <div v-if="notesVisibleFor === group.exercises[0].id && exerciseNotes(group.exercises[0])" class="mx-3 mb-2 rounded-chip bg-label-secondary/15 px-3 py-2 text-xs text-label">
        {{ exerciseNotes(group.exercises[0]) }}
      </div>

      <div
        class="grid overflow-hidden transition-all duration-200 ease-in-out"
        :class="expandedExercises.has(group.id) ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'"
      >
        <div class="min-h-0">
          <div class="border-t border-separator px-3 pb-3 pt-2">
            <!-- Inline personal notes -->
            <div v-if="userNotesOpen === group.exercises[0].id" class="mx-1 mb-2 mt-1">
              <AppSkeleton v-if="userNotesLoading.has(group.exercises[0].exercise.id)" :height="64" />
              <template v-else>
                <textarea
                  :value="userNotesContent[group.exercises[0].exercise.id] ?? ''"
                  rows="3"
                  placeholder="Your personal notes for this exercise..."
                  class="w-full resize-none rounded-chip bg-label-secondary/15 px-3 py-2 text-base text-label placeholder-label-tertiary outline-none focus:ring-1 focus:ring-tint"
                  @input="saveUserNotes(group.exercises[0].exercise.id, ($event.target as HTMLTextAreaElement).value)"
                  @blur="saveUserNotes(group.exercises[0].exercise.id, ($event.target as HTMLTextAreaElement).value)"
                />
                <p class="mt-0.5 text-right text-xs text-label-tertiary" :class="{ invisible: !userNotesSaving[group.exercises[0].exercise.id] }">
                  Saving...
                </p>
              </template>
            </div>

            <div
              class="grid items-center pb-2 text-caption2 font-semibold uppercase text-label-secondary"
              :class="isBodyweight(group.exercises[0]) ? 'grid-cols-4' : 'grid-cols-5'"
            >
              <span class="text-center font-medium">#</span>
              <span v-if="!isBodyweight(group.exercises[0])" class="text-center font-medium">lb</span>
              <span class="text-center font-medium">Reps</span>
              <span class="text-center font-medium">Effort</span>
              <span class="text-center font-medium">Done</span>
            </div>
            <div>
              <WorkoutSetRow
                v-for="set in (hasSwap(group.exercises[0].id) ? group.exercises[0].sets.slice(0, 3) : group.exercises[0].sets)"
                :key="set.id"
                :set="set"
                :completed-set="getCompletedSet(set.id)"
                :loading="recordingSetId === set.id"
                :editable="editable"
                :is-swapped="hasSwap(group.exercises[0].id)"
                :bodyweight="isBodyweight(group.exercises[0])"
                @edit="emit('edit', { type: 'template', exerciseSetId: set.id })"
              />
              <!-- Extra sets -->
              <WorkoutExtraSetRow
                v-for="(extraSet, idx) in getExtraCompletedSets(group.exercises[0].id)"
                :key="extraSet.id"
                :set-number="(hasSwap(group.exercises[0].id) ? 3 : group.exercises[0].sets.length) + idx + 1"
                :completed-set="extraSet"
                :loading="recordingSetId === extraSet.id"
                :editable="editable"
                :bodyweight="isBodyweight(group.exercises[0])"
                @edit="emit('edit', { type: 'extra', completedSetId: extraSet.id, programExerciseId: group.exercises[0].id })"
              />
            </div>
            <!-- Add Set button -->
            <button
              v-if="editable && !disableExtraSets"
              type="button"
              class="mt-1 flex w-full items-center justify-center gap-1.5 rounded-chip py-2 text-xs text-label-tertiary transition-colors hover:text-label-secondary disabled:pointer-events-none disabled:opacity-50"
              :disabled="addingExtraSet"
              @click.stop="emit('add-extra-set', group.exercises[0].id)"
            >
              <UIcon name="i-lucide-plus" class="size-3" />
              Add Set
            </button>
            <!-- Complete Set button -->
            <UButton
              v-if="editable"
              color="primary"
              size="sm"
              block
              class="mt-2"
              :loading="completingGroup"
              :disabled="completingGroup"
              @click.stop="emit('group-complete')"
            >
              Complete Set
            </UButton>
          </div>
        </div>
      </div>
    </template>
  </div>

  <Teleport to="body">
    <WorkoutExerciseTrendDrawer
      :open="trendDrawerOpen"
      :exercise-id="trendExerciseId"
      :exercise-name="trendExerciseName"
      @close="trendDrawerOpen = false"
    />
  </Teleport>
</template>
