import { describe, test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { slugify } from '../shared/utils/slug'
import { STANDALONE_CATEGORIES } from './standalone-categories'
import { CORE_STRENGTH_CATEGORY } from './core-strength-workouts'

const seedSource = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'seed.ts'), 'utf-8')

/** Every category string a seeded curated workout uses. */
const seededCategories = new Set([
  ...[...seedSource.matchAll(/^\t\tcategory: '([^']+)',/gm)].map(([, c]) => c!),
  CORE_STRENGTH_CATEGORY,
])

describe('STANDALONE_CATEGORIES', () => {
  test('each slug is slugify(name)', () => {
    for (const c of STANDALONE_CATEGORIES) expect(c.slug).toBe(slugify(c.name))
  })

  test('slugs, names and orders are unique', () => {
    const n = STANDALONE_CATEGORIES.length
    expect(new Set(STANDALONE_CATEGORIES.map((c) => c.slug)).size).toBe(n)
    expect(new Set(STANDALONE_CATEGORIES.map((c) => c.name)).size).toBe(n)
    expect(new Set(STANDALONE_CATEGORIES.map((c) => c.order)).size).toBe(n)
  })

  test('every category a seeded workout uses has an entry', () => {
    const names = new Set(STANDALONE_CATEGORIES.map((c) => c.name))
    for (const category of seededCategories) expect(names, category).toContain(category)
  })

  test('has no entry that no seeded workout uses', () => {
    for (const c of STANDALONE_CATEGORIES) expect(seededCategories, c.name).toContain(c.name)
  })

  test('the categories that existed at the migration keep the order it backfilled: 1..n in byte order of name', () => {
    // The migration numbers DISTINCT category strings ORDER BY "category" COLLATE "C".
    // JS's default sort compares UTF-16 code units, which is byte order for ASCII.
    // Frozen: a category added later takes the next free number instead.
    const backfilled = ['Arms Only', 'Core', 'DB Only', 'Deads/Bench', 'KB Only', 'Lower Body', 'Total Body', 'Upper Pull', 'Upper Push']
    expect([...backfilled].sort()).toEqual(backfilled)
    for (const [i, name] of backfilled.entries()) {
      expect(STANDALONE_CATEGORIES.find((c) => c.name === name)?.order, name).toBe(i + 1)
    }
  })
})
