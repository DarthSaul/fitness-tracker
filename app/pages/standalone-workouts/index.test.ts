/**
 * Tests for app/pages/standalone-workouts/index.vue — the On Demand list.
 *
 * The web has no interval timer yet, so an interval workout (a Core Strength
 * circuit, docs/API_CONTRACT_CORE_STRENGTH.md) is hidden here rather than
 * opened in the rep-and-weight logger, which can't run it.
 */
import { describe, test, expect, vi } from 'vitest'
import { ref, computed } from 'vue'
import { mount } from '@vue/test-utils'
import type { CatalogWorkout } from '~/types/standalone'

vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)
vi.stubGlobal('definePageMeta', vi.fn())

function workout(overrides: Partial<CatalogWorkout>): CatalogWorkout {
  return {
    id: 'w1',
    slug: 'upper-push-1',
    name: 'Upper Push #1',
    description: null,
    category: 'Upper Push',
    order: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    intervalTimeSeconds: null,
    intervalRestSeconds: null,
    _count: { groups: 4 },
    collection: { slug: 'strength-on-the-go', name: 'Strength on the Go' },
    categoryInfo: { slug: 'upper-push', name: 'Upper Push' },
    ...overrides,
  }
}

const catalog = ref<CatalogWorkout[]>([])
vi.stubGlobal('useFetch', vi.fn(async (url: string) => (url === '/api/catalog'
  ? { data: catalog, status: ref('success') }
  : { data: ref({ sessions: [] }), status: ref('success') })))

const stubs = {
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  UIcon: true,
  AppSkeleton: true,
  AppStatusBadge: true,
}

async function mountPage(): Promise<ReturnType<typeof mount>> {
  const Page = (await import('./index.vue')).default
  const wrapper = mount({ components: { Page }, template: '<Suspense><Page /></Suspense>' }, { global: { stubs } })
  await new Promise((resolve) => setTimeout(resolve, 0))
  return wrapper
}

describe('On Demand page', () => {
  test('hides interval workouts, which the web cannot run yet', async () => {
    catalog.value = [
      workout({}),
      workout({
        id: 'w2',
        slug: '5-min-core-floor',
        name: '5-Min Core: Floor',
        category: 'Core',
        intervalTimeSeconds: 45,
        intervalRestSeconds: 15,
        collection: { slug: 'core-strength', name: 'Core Strength' },
      }),
    ]

    const text = (await mountPage()).text()

    expect(text).toContain('Upper Push #1')
    expect(text).not.toContain('5-Min Core: Floor')
    expect(text).not.toContain('Core Strength')
  })

  test('shows the empty state when only interval workouts exist', async () => {
    catalog.value = [workout({ intervalTimeSeconds: 45, intervalRestSeconds: 15 })]

    expect((await mountPage()).text()).toContain('No workouts available')
  })
})
