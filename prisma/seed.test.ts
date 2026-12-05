import { describe, test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { slugify } from '../shared/utils/slug'

const seedSource = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'seed.ts'), 'utf-8')

const FORBIDDEN_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: 'BB prefix (use "Barbell" instead)', pattern: /'BB\s/g },
  { label: 'Chin Up (Weighted) (use "Chin Up" instead)', pattern: /Chin Up \(Weighted\)/g },
  { label: '2-Arm Chest Supported DB Rows (use "DB Chest Supported 2-Arm Rows" instead)', pattern: /'2-Arm Chest Supported DB Rows'/g },
  { label: 'Band or Cable Pushdowns (use "Cable or Band Pushdowns" instead)', pattern: /Band or Cable Pushdowns/g },
  { label: 'Seated DB Shoulder Press (merged into "DB Seated Overhead Press")', pattern: /Seated DB Shoulder Press/g },
]

describe('seed.ts exercise name conventions', () => {
  for (const { label, pattern } of FORBIDDEN_PATTERNS) {
    test(`no legacy name: ${label}`, () => {
      const matches = seedSource.match(pattern)
      expect(matches, `Found forbidden pattern in seed.ts: ${label}`).toBeNull()
    })
  }
})

describe('seed.ts exercise slugs', () => {
  // Slugs are write-once: exercise-media storage paths and deep links are filed
  // under them. Every writer of the Exercise catalog must derive `slug`
  // from `name` on the `create` branch of its upsert and must never touch it on
  // `update`, so a renamed exercise keeps the slug its media is filed under.
  const upsertBlocks = seedSource
    .split('prisma.exercise.upsert(')
    .slice(1)
    .map(block => block.slice(0, block.indexOf('});')))

  test('the four catalog writers are all present (programs, core, catalog-only, standalone)', () => {
    expect(upsertBlocks).toHaveLength(4)
  })

  test('every catalog upsert derives slug from name on create only', () => {
    for (const block of upsertBlocks) {
      const updateStart = block.indexOf('update:')
      const createStart = block.indexOf('create:')
      expect(updateStart, `upsert block has no update branch:\n${block}`).toBeGreaterThan(-1)
      expect(createStart, `upsert block has no create branch:\n${block}`).toBeGreaterThan(updateStart)
      const updateBranch = block.slice(updateStart, createStart)
      const createBranch = block.slice(createStart)
      expect(createBranch, `create branch missing slug derivation:\n${block}`).toMatch(/slug: slugify\(name\)/)
      expect(updateBranch, `update branch must not regenerate slug:\n${block}`).not.toMatch(/slug/)
    }
  })

  test('slugify is imported from the shared helper', () => {
    expect(seedSource).toMatch(/import \{ slugify \} from '\.\.\/shared\/utils\/slug'/)
  })
})

describe('seed.ts standalone collections', () => {
  test('upserts the Strength on the Go collection by its shared slug constant', () => {
    expect(seedSource).toMatch(/import \{ STRENGTH_ON_THE_GO_SLUG\b[^}]*\} from '\.\.\/shared\/utils\/standalone-collections'/)
    expect(seedSource).toMatch(/prisma\.standaloneCollection\.upsert\(\{\s*where: \{ slug: STRENGTH_ON_THE_GO_SLUG \}/)
  })

  test('keys standalone workouts on their write-once slug, never on collection + category + order', () => {
    expect(seedSource).toMatch(/prisma\.standaloneWorkout\.findUnique\(\{\s*where: \{ slug: workout\.slug \}/)
    expect(seedSource).not.toMatch(/collectionId_category_order/)
    expect(seedSource).not.toMatch(/\bcategory_order\b/)
  })

  test('skips an existing workout and never updates one (completed sets cascade from template sets)', () => {
    expect(seedSource).not.toMatch(/prisma\.standaloneWorkout\.(update|upsert)\(/)
  })

  test('creates each workout with its slug, name, optional collection, category and order', () => {
    const createBlock = seedSource.slice(seedSource.indexOf('prisma.standaloneWorkout.create('))
    expect(createBlock.slice(0, 400)).toMatch(
      /slug: workout\.slug,\s*name: workout\.name,\s*collectionId: workout\.collection \? collectionId\(workout\.collection\) : null,\s*category: workout\.category,\s*categoryId: categoryId\(workout\.category\),\s*order: workout\.order,/,
    )
  })

  test('upserts every STANDALONE_CATEGORIES entry by its write-once slug', () => {
    expect(seedSource).toMatch(/import \{ STANDALONE_CATEGORIES \} from '\.\/standalone-categories'/)
    const upsert = seedSource.slice(seedSource.indexOf('for (const category of STANDALONE_CATEGORIES)'))
    expect(upsert.slice(0, 400)).toMatch(
      /prisma\.standaloneCategory\.upsert\(\{\s*where: \{ slug: category\.slug \},\s*update: \{ name: category\.name, order: category\.order \},\s*create: \{ slug: category\.slug, name: category\.name, order: category\.order \},/,
    )
  })

  test('writes categoryId beside the category string (expand phase: released iOS builds read the string)', () => {
    const createBlock = seedSource.slice(seedSource.indexOf('prisma.standaloneWorkout.create('))
    expect(createBlock.slice(0, 500)).toMatch(/category: workout\.category,\s*categoryId: categoryId\(workout\.category\),/)
  })

  test('an unknown category fails the seed rather than leaving categoryId empty', () => {
    expect(seedSource).toMatch(/throw new Error\(`Unknown standalone category "\$\{name\}"/)
  })

  test('the input type keeps category and order required and makes collection optional', () => {
    const type = seedSource.slice(seedSource.indexOf('interface StandaloneWorkoutInput {'))
    const body = type.slice(0, type.indexOf('}'))
    expect(body).toMatch(/\bslug: string;/)
    expect(body).toMatch(/\bname: string;/)
    expect(body).toMatch(/\bcollection\?: string;/)
    expect(body).toMatch(/\bcategory: string;/)
    expect(body).toMatch(/\border: number;/)
  })
})

describe('seed.ts standalone workout names and slugs', () => {
  const entries = [...seedSource.matchAll(
    /\{\s*slug: '([^']+)',\s*name: '([^']+)',\s*collection: STRENGTH_ON_THE_GO_SLUG,\s*category: '([^']+)',\s*order: (\d+),/g,
  )].map(([, slug, name, category, order]) => ({ slug: slug!, name: name!, category: category!, order: Number(order) }))

  test('all 24 existing workouts are named and slugged, and none is added', () => {
    expect(entries).toHaveLength(24)
    expect(seedSource.match(/^\t\tcategory: '/gm)).toHaveLength(24)
  })

  test('name and slug are what the migration backfills: "<category> #<order>" and slugify(name)', () => {
    for (const e of entries) {
      expect(e.name).toBe(`${e.category} #${e.order}`)
      expect(e.slug).toBe(slugify(e.name))
    }
  })

  test('slugs are unique', () => {
    expect(new Set(entries.map((e) => e.slug)).size).toBe(entries.length)
  })
})

describe('seed.ts Core Strength collection', () => {
  test('upserts the Core Strength collection by its shared slug constant', () => {
    expect(seedSource).toMatch(/import \{ STRENGTH_ON_THE_GO_SLUG, CORE_STRENGTH_SLUG \} from '\.\.\/shared\/utils\/standalone-collections'/)
    expect(seedSource).toMatch(/prisma\.standaloneCollection\.upsert\(\{\s*where: \{ slug: CORE_STRENGTH_SLUG \}/)
  })

  test('seeds every CORE_STRENGTH_WORKOUTS entry through the same skip-if-exists loop', () => {
    expect(seedSource).toMatch(/import \{[^}]*CORE_STRENGTH_WORKOUTS[^}]*\} from '\.\/core-strength-workouts'/)
    expect(seedSource).toMatch(/for \(const workout of \[\.\.\.standaloneWorkouts, \.\.\.coreStrengthWorkouts\]\)/)
  })

  test('writes the interval on create', () => {
    const createBlock = seedSource.slice(seedSource.indexOf('prisma.standaloneWorkout.create('))
    expect(createBlock.slice(0, 600)).toMatch(/intervalTimeSeconds: workout\.interval\?\.timeSeconds \?\? null,\s*intervalRestSeconds: workout\.interval\?\.restSeconds \?\? null,/)
  })

  test('a stale core exercise still used by a standalone workout is unflagged, not deleted', () => {
    const cleanup = seedSource.slice(seedSource.indexOf('const staleCore'))
    expect(cleanup.slice(0, 600)).toMatch(/standaloneWorkoutExercises: true,/)
  })
})
