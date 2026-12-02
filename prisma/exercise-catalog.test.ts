import { describe, test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { Equipment, MeasuredBy, MovementPattern, MuscleGroup } from '@prisma/client'
import { slugify } from '../shared/utils/slug'
import { CATALOG_ONLY_EXERCISES, CORE_EXERCISES, EXERCISE_DETAILS, catalogRowData } from './exercise-catalog'

const here = dirname(fileURLToPath(import.meta.url))
const seedSource = readFileSync(resolve(here, 'seed.ts'), 'utf-8')
const createScriptSource = readFileSync(resolve(here, '../scripts/catalog/create-missing-catalog-exercises.ts'), 'utf-8')

/**
 * Every exercise name the seed writes to the catalog: the `ex(...)` program
 * helper, the `wex(...)` standalone helper, and the CORE_EXERCISES and
 * CATALOG_ONLY_EXERCISES lists (imported from exercise-catalog.ts, counted
 * only if the seed loops over them). seed.ts runs main() on import, so it is
 * parsed rather than imported.
 */
function seededExerciseNames(): Set<string> {
  const names = new Set<string>()
  for (const m of seedSource.matchAll(/\bw?ex\(\s*(['"`])((?:(?!\1).)+)\1/gs)) {
    names.add(m[2]!.trim().replace(/\s+/g, ' '))
  }
  if (/for \(const name of CORE_EXERCISES\)/.test(seedSource)) {
    for (const name of CORE_EXERCISES) names.add(name)
  }
  if (/for \(const name of CATALOG_ONLY_EXERCISES\)/.test(seedSource)) {
    for (const name of CATALOG_ONLY_EXERCISES) names.add(name)
  }
  return names
}

describe('exercise catalog details', () => {
  const seeded = seededExerciseNames()
  const catalogued = new Set(Object.keys(EXERCISE_DETAILS))

  test('the seed parse finds the catalog', () => {
    expect(seeded.size).toBeGreaterThan(80)
  })

  test('every seeded exercise has details', () => {
    const missing = [...seeded].filter(name => !catalogued.has(name))
    expect(missing, 'add these to EXERCISE_DETAILS').toEqual([])
  })

  test('every entry belongs to a seeded exercise', () => {
    const orphans = [...catalogued].filter(name => !seeded.has(name))
    expect(orphans, 'renamed or removed from the seed?').toEqual([])
  })

  test.each(Object.entries(EXERCISE_DETAILS))('%s is complete and well-formed', (_name, details) => {
    expect(details.description.trim().length).toBeGreaterThan(20)
    expect(details.muscleFocus.length).toBeGreaterThan(0)
    expect(details.equipment.length).toBeGreaterThan(0)
    expect(new Set(details.muscleFocus).size).toBe(details.muscleFocus.length)
    expect(new Set(details.equipment).size).toBe(details.equipment.length)
    for (const m of details.muscleFocus) expect(Object.values(MuscleGroup)).toContain(m)
    for (const e of details.equipment) expect(Object.values(Equipment)).toContain(e)
    expect(Object.values(MovementPattern)).toContain(details.movementPattern)
    expect(Object.values(MeasuredBy)).toContain(details.measuredBy)
  })
})

describe('exercise naming', () => {
  // The implement leads the name ("DB Reverse Grip Curls", not "Reverse Grip
  // DB Curls"), so related exercises sort together and read the same way.
  const names = [...seededExerciseNames()]

  test.each(['DB', 'Barbell', 'KB'])('a name containing "%s" starts with it', (word) => {
    const misplaced = names.filter(n => new RegExp(`\\b${word}\\b`).test(n) && !n.startsWith(`${word} `))
    expect(misplaced).toEqual([])
  })

  // MoveKit clips bought 2026-12-01 for exercises no workout uses yet. Their
  // storage paths are filed under these slugs, so the names are pinned.
  test.each([
    ['KB Renegade Rows', 'kb-renegade-rows'],
    ['KB Goblet Curls', 'kb-goblet-curls'],
    ['Bodyweight Reverse Crunch', 'bodyweight-reverse-crunch'],
    ['Bodyweight Sit-Up', 'bodyweight-sit-up'],
    ['Bodyweight V-Up', 'bodyweight-v-up'],
  ])('%s is seeded and slugs to %s', (name, slug) => {
    expect(names).toContain(name)
    expect(slugify(name)).toBe(slug)
  })

  test('the merged duplicate is gone', () => {
    expect(names).not.toContain('Seated DB Shoulder Press')
    expect(names).toContain('DB Seated Overhead Press')
  })
})

describe('catalog-only and core exercises', () => {
  test('the seed creates a row for each catalog-only exercise', () => {
    expect(seedSource).toMatch(/for \(const name of CATALOG_ONLY_EXERCISES\) \{\s*await prisma\.exercise\.upsert\(/)
  })

  test('the seed converges the core flag to the shared CORE_EXERCISES list', () => {
    expect(seedSource).toMatch(/for \(const name of CORE_EXERCISES\) \{\s*await prisma\.exercise\.upsert\(/)
    expect(seedSource).toMatch(/name: \{ notIn: \[\.\.\.CORE_EXERCISES\] \}/)
    // One source of truth: the seed must not redefine the list.
    expect(seedSource).not.toMatch(/const CORE_EXERCISES\b/)
  })

  test('the core list is exactly these exercises', () => {
    expect([...CORE_EXERCISES]).toEqual([
      'Plank',
      'Hanging Leg Raise',
      'Cable Crunch',
      'Russian Twist',
      'Ab Wheel Rollout',
      'Dead Bug',
      'Bicycle Crunch',
      'Mountain Climber',
      'Bodyweight Reverse Crunch',
      'Bodyweight Sit-Up',
      'Bodyweight V-Up',
    ])
  })

  test('the lists have no duplicates and do not overlap', () => {
    expect(new Set(CATALOG_ONLY_EXERCISES).size).toBe(CATALOG_ONLY_EXERCISES.length)
    expect(new Set(CORE_EXERCISES).size).toBe(CORE_EXERCISES.length)
    expect(CATALOG_ONLY_EXERCISES.filter(n => CORE_EXERCISES.includes(n))).toEqual([])
  })

  test.each(['Bodyweight Reverse Crunch', 'Bodyweight Sit-Up', 'Bodyweight V-Up'])('%s is created as core', (name) => {
    expect(CORE_EXERCISES).toContain(name)
    expect(catalogRowData(name)).toEqual({ name, slug: slugify(name), isCore: true, ...EXERCISE_DETAILS[name] })
  })

  test.each(['KB Renegade Rows', 'KB Goblet Curls'])('%s is created as a regular exercise', (name) => {
    expect(CATALOG_ONLY_EXERCISES).toContain(name)
    expect(CORE_EXERCISES).not.toContain(name)
    expect(catalogRowData(name)).toEqual({ name, slug: slugify(name), isCore: false, ...EXERCISE_DETAILS[name] })
  })

  test('catalog:create-missing covers both lists and writes catalogRowData', () => {
    expect(createScriptSource).toMatch(/\.\.\.CORE_EXERCISES/)
    expect(createScriptSource).toMatch(/\.\.\.CATALOG_ONLY_EXERCISES/)
    expect(createScriptSource).toMatch(/prisma\.exercise\.create\(\{\s*data: catalogRowData\(/)
  })
})

describe('seed.ts writes exercise details', () => {
  const upsertBlocks = seedSource
    .split('prisma.exercise.upsert(')
    .slice(1)
    .map(block => block.slice(0, block.indexOf('});')))

  test('every catalog upsert applies details on both update and create', () => {
    expect(upsertBlocks).toHaveLength(4)
    for (const block of upsertBlocks) {
      const updateBranch = block.slice(block.indexOf('update:'), block.indexOf('create:'))
      const createBranch = block.slice(block.indexOf('create:'))
      expect(updateBranch, `update branch must refresh details:\n${block}`).toMatch(/exerciseDetails\(name\)/)
      expect(createBranch, `create branch must set details:\n${block}`).toMatch(/exerciseDetails\(name\)/)
    }
  })
})
