/**
 * Static checks on migration 20261203120000_on_demand_catalog.
 *
 * The constraint cases themselves (curated without a collection passes, a
 * null category/order or blank name fails, …) need Postgres and are checked
 * against the local stack. These tests pin the parts of the SQL a later edit
 * could quietly break: the backfill's scope, the owned branch of the CHECK,
 * and the indexes.
 */
import { describe, test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { slugify } from '../shared/utils/slug'

const migrations = resolve(dirname(fileURLToPath(import.meta.url)), 'migrations')
const sql = readFileSync(resolve(migrations, '20261203120000_on_demand_catalog/migration.sql'), 'utf-8')
const previous = readFileSync(resolve(migrations, '20261201120000_custom_standalone_workouts/migration.sql'), 'utf-8')

/** Statements without comments, whitespace collapsed, for order checks. */
const code = sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ')

/** The owned (`origin <> 'CURATED'`) branch of a curated_or_owned CHECK. */
function ownedBranch(source: string): string {
  const flat = source.replace(/--.*$/gm, '').replace(/\s+/g, ' ')
  const match = flat.match(/\( ?"origin" <> 'CURATED'.*?"order" IS NULL ?\)/)
  if (!match) throw new Error('owned branch not found')
  return match[0]
}

describe('20261203120000_on_demand_catalog', () => {
  test('adds slug as a nullable column with a plain unique index (owned rows keep NULL)', () => {
    expect(code).toMatch(/ALTER TABLE "StandaloneWorkout" ADD COLUMN "slug" TEXT;/)
    expect(code).toMatch(/CREATE UNIQUE INDEX "StandaloneWorkout_slug_key" ON "StandaloneWorkout"\("slug"\);/)
  })

  test('every UPDATE touches curated rows only', () => {
    const updates = code.match(/UPDATE "StandaloneWorkout"[^;]*;/g) ?? []
    expect(updates.length).toBeGreaterThan(0)
    for (const update of updates) {
      expect(update).toMatch(/WHERE "origin" = 'CURATED'/)
    }
  })

  test('backfills name as "<category> #<order>" without overwriting a name already set', () => {
    expect(code).toMatch(/SET "name" = "category" \|\| ' #' \|\| "order"/)
    expect(code).toMatch(/AND "name" IS NULL/)
  })

  test('backfills before replacing the CHECK, so no curated row ever violates it', () => {
    expect(code.indexOf('UPDATE "StandaloneWorkout"')).toBeLessThan(code.indexOf('DROP CONSTRAINT "StandaloneWorkout_curated_or_owned"'))
    expect(code.indexOf('DROP CONSTRAINT "StandaloneWorkout_curated_or_owned"')).toBeLessThan(code.indexOf('ADD CONSTRAINT "StandaloneWorkout_curated_or_owned"'))
  })

  test('the owned branch of the CHECK is exactly the previous one', () => {
    expect(ownedBranch(sql)).toBe(ownedBranch(previous))
  })

  test('the curated branch no longer requires a collection, but still requires category, order, name and slug', () => {
    const curated = code.match(/\( ?"origin" = 'CURATED'.*?\) OR/)?.[0] ?? ''
    expect(curated).not.toMatch(/collectionId/)
    expect(curated).toMatch(/"ownerId" IS NULL AND "archivedAt" IS NULL/)
    expect(curated).toMatch(/"category" IS NOT NULL AND "order" IS NOT NULL/)
    expect(curated).toMatch(/"name" IS NOT NULL AND btrim\("name"\) <> ''/)
    expect(curated).toMatch(/"slug" ~ '\^\[a-z0-9\]\+\(-\[a-z0-9\]\+\)\*\$'/)
  })

  test('only curated workouts may have a slug, as a separate constraint', () => {
    expect(code).toMatch(/ADD CONSTRAINT "StandaloneWorkout_slug_curated_only" CHECK \( ?"origin" = 'CURATED' OR "slug" IS NULL ?\)/)
  })

  test('collection-less curated workouts are unique on (category, order)', () => {
    expect(code).toMatch(
      /CREATE UNIQUE INDEX "StandaloneWorkout_curated_no_collection_category_order_key" ON "StandaloneWorkout" \("category", "order"\) WHERE "origin" = 'CURATED' AND "collectionId" IS NULL;/,
    )
  })
})

describe('slug backfill agrees with slugify', () => {
  // The SQL backfill ports slugify (lowercase, drop apostrophes, collapse
  // runs of non [a-z0-9] into "-", trim "-"). The local-stack check compares
  // every backfilled row with slugify(name); this pins the port's steps.
  test('the SQL applies the same steps in the same order', () => {
    expect(code).toMatch(
      /SET "slug" = btrim\(regexp_replace\(regexp_replace\(lower\("name"\), '\[''’\]', '', 'g'\), '\[\^a-z0-9\]\+', '-', 'g'\), '-'\)/,
    )
  })

  test.each([
    ['Arms Only #1', 'arms-only-1'],
    ['Deads/Bench #3', 'deads-bench-3'],
    ['KB Only #2', 'kb-only-2'],
  ])('slugify(%j) is %j', (name, slug) => {
    expect(slugify(name)).toBe(slug)
  })
})
