/**
 * "On Demand" — the on-demand workout catalog (`GET /api/catalog`): every
 * curated workout, grouped by collection, then category. A workout may belong
 * to no collection; those come last, under "More Workouts".
 */
<script setup lang="ts">
import type { CatalogWorkout, ActiveStandaloneSession } from '~/types/standalone'

definePageMeta({
  layout: 'app',
  header: { title: 'On Demand', style: 'inline' },
})

const { data: workouts, status } = await useFetch<CatalogWorkout[]>(
  '/api/catalog',
  { server: false },
)

const { data: active } = await useFetch<{ sessions: ActiveStandaloneSession[] }>(
  '/api/standalone-workout-sessions/active',
  { server: false },
)

/** Workout id → in-progress session, so rows can show a Resume state. */
const activeByWorkout = computed(() => {
  const map = new Map<string, ActiveStandaloneSession>()
  for (const session of active.value?.sessions ?? []) {
    map.set(session.standaloneWorkoutId, session)
  }
  return map
})

interface CategoryGroup { name: string, items: CatalogWorkout[] }
interface CollectionGroup { key: string, title: string, categories: CategoryGroup[] }

// The endpoint orders by collection (collection-less last), then category and
// order, so grouping in first-seen order preserves it.
//
// Interval workouts (Core Strength) are hidden until the web has an interval
// timer: the session page here is a rep-and-weight logger, which can't run one.
const collections = computed<CollectionGroup[]>(() => {
  const groups = new Map<string, CollectionGroup>()
  for (const workout of workouts.value ?? []) {
    if (workout.intervalTimeSeconds !== null) continue
    const key = workout.collection?.slug ?? ''
    let group = groups.get(key)
    if (!group) {
      group = { key, title: workout.collection?.name ?? 'More Workouts', categories: [] }
      groups.set(key, group)
    }
    let category = group.categories.find((c) => c.name === workout.category)
    if (!category) {
      category = { name: workout.category, items: [] }
      group.categories.push(category)
    }
    category.items.push(workout)
  }
  return [...groups.values()]
})
</script>

<template>
  <div class="space-y-6">
    <p class="text-subheadline text-label-secondary">
      Quick 30–45 minute workouts you can do anywhere, with no program required.
    </p>

    <AppSkeleton v-if="status === 'pending' || status === 'idle'" :height="72" :count="5" />

    <!-- A failed request must not read as "there are none" -->
    <div v-else-if="status === 'error'" class="flex flex-col items-center gap-3 py-16 text-center">
      <UIcon name="i-lucide-triangle-alert" class="size-8 text-label-tertiary" />
      <p class="text-headline">Couldn't load workouts</p>
      <p class="text-subheadline text-label-secondary">Something went wrong. Please try again.</p>
    </div>

    <div v-else-if="collections.length === 0" class="flex flex-col items-center gap-3 py-16 text-center">
      <UIcon name="i-lucide-dumbbell" class="size-8 text-label-tertiary" />
      <p class="text-headline">No workouts available</p>
    </div>

    <section v-for="collection in collections" :key="collection.key" class="space-y-4">
      <h2 class="px-1 text-title3">{{ collection.title }}</h2>

      <div v-for="category in collection.categories" :key="category.name" class="space-y-2">
        <p class="px-1 text-caption font-semibold uppercase text-label-secondary">{{ category.name }}</p>
        <div class="divide-y divide-separator overflow-hidden rounded-card bg-surface">
          <NuxtLink
            v-for="workout in category.items"
            :key="workout.id"
            :to="`/standalone-workouts/${workout.id}`"
            class="flex items-center gap-3 px-4 py-3"
          >
            <span class="min-w-0 flex-1">
              <span class="flex items-center gap-2">
                <span class="truncate text-headline">{{ workout.name }}</span>
                <AppStatusBadge v-if="activeByWorkout.has(workout.id)" label="In progress" color="green" />
              </span>
              <span v-if="workout.description" class="mt-0.5 line-clamp-2 block text-subheadline text-label-secondary">
                {{ workout.description }}
              </span>
              <span class="mt-0.5 block text-caption tnum text-label-tertiary">
                {{ workout._count.groups }} {{ workout._count.groups === 1 ? 'group' : 'groups' }}
              </span>
            </span>
            <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-label-tertiary" />
          </NuxtLink>
        </div>
      </div>
    </section>
  </div>
</template>
