/**
 * Static checks on migration 20261207120000_standalone_categories.
 *
 * Expand only: the migration adds the StandaloneCategory lookup and a
 * nullable StandaloneWorkout.categoryId beside the `category` string, which
 * released iOS builds decode and production's current client still reads and
 * writes. The behaviour itself (every curated row linked, names equal to the
 * strings) is checked against the local stack; these tests pin the parts a
 * later edit could quietly break.
 */
import { describe, test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'

const migrations = resolve(dirname(fileURLToPath(import.meta.url)), 'migrations')
const sql = readFileSync(resolve(migrations, '20261207120000_standalone_categories/migration.sql'), 'utf-8')

/** Statements without comments, whitespace collapsed, for order checks. */
const code = sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ')

describe('20261207120000_standalone_categories', () => {
  test('creates StandaloneCategory with a unique slug and name, and RLS on', () => {
    expect(code).toMatch(/CREATE TABLE "StandaloneCategory" \(/)
    expect(code).toMatch(/CREATE UNIQUE INDEX "StandaloneCategory_slug_key" ON "StandaloneCategory"\("slug"\);/)
    expect(code).toMatch(/CREATE UNIQUE INDEX "StandaloneCategory_name_key" ON "StandaloneCategory"\("name"\);/)
    expect(code).toMatch(/ALTER TABLE "StandaloneCategory" ENABLE ROW LEVEL SECURITY;/)
  })

  test('keeps the category string: never drops, renames or alters it', () => {
    expect(code).not.toMatch(/DROP COLUMN/)
    expect(code).not.toMatch(/RENAME/)
    expect(code).not.toMatch(/ALTER COLUMN "category"/)
    expect(code).not.toMatch(/SET "category"/)
  })

  test('adds categoryId as a nullable column, so a client that never sets it can still insert', () => {
    expect(code).toMatch(/ALTER TABLE "StandaloneWorkout" ADD COLUMN "categoryId" TEXT;/)
    expect(code).not.toMatch(/"categoryId" SET NOT NULL/)
    expect(code).not.toMatch(/"categoryId" IS NOT NULL/)
  })

  test('backfills one category per distinct curated string, numbered in byte order of name', () => {
    expect(code).toMatch(/SELECT DISTINCT "category" FROM "StandaloneWorkout" WHERE "origin" = 'CURATED' AND "category" IS NOT NULL/)
    expect(code).toMatch(/row_number\(\) OVER \(ORDER BY "category" COLLATE "C"\)/)
  })

  test('the category slug ports slugify, like the workout slug backfill', () => {
    expect(code).toMatch(
      /btrim\(regexp_replace\(regexp_replace\(lower\("category"\), '\[''’\]', '', 'g'\), '\[\^a-z0-9\]\+', '-', 'g'\), '-'\)/,
    )
  })

  test('names that slugify alike get distinct slugs (-2, -3 … in byte order) instead of failing the migration', () => {
    // Each name keeps its own row (it must equal its workouts' string), so a
    // collision is disambiguated rather than merged.
    expect(code).toMatch(/row_number\(\) OVER \(PARTITION BY "baseSlug" ORDER BY "category" COLLATE "C"\) AS "slugRank"/)
    expect(code).toMatch(/CASE WHEN "slugRank" = 1 THEN "baseSlug" ELSE "baseSlug" \|\| '-' \|\| "slugRank" END/)
  })

  test('links curated workouts by exact name, and only curated workouts', () => {
    const update = code.match(/UPDATE "StandaloneWorkout"[^;]*;/g) ?? []
    expect(update).toHaveLength(1)
    expect(update[0]).toMatch(/SET "categoryId" = c\."id" FROM "StandaloneCategory" c WHERE c\."name" = "StandaloneWorkout"\."category"/)
    expect(update[0]).toMatch(/"StandaloneWorkout"\."origin" = 'CURATED'/)
  })

  test('backfills before adding the curated-only CHECK and the foreign key', () => {
    const update = code.indexOf('UPDATE "StandaloneWorkout"')
    expect(update).toBeGreaterThan(code.indexOf('INSERT INTO "StandaloneCategory"'))
    expect(update).toBeLessThan(code.indexOf('ADD CONSTRAINT "StandaloneWorkout_category_curated_only"'))
    expect(update).toBeLessThan(code.indexOf('ADD CONSTRAINT "StandaloneWorkout_categoryId_fkey"'))
  })

  test('only a curated workout may have a categoryId, as a separate constraint', () => {
    expect(code).toMatch(/ADD CONSTRAINT "StandaloneWorkout_category_curated_only" CHECK \( ?"origin" = 'CURATED' OR "categoryId" IS NULL ?\)/)
    // The owned branch of curated_or_owned is left exactly as it was.
    expect(code).not.toMatch(/StandaloneWorkout_curated_or_owned/)
  })

  test('a category in use cannot be deleted, and categoryId is indexed', () => {
    expect(code).toMatch(/FOREIGN KEY \("categoryId"\) REFERENCES "StandaloneCategory"\("id"\) ON DELETE RESTRICT ON UPDATE CASCADE/)
    expect(code).toMatch(/CREATE INDEX "StandaloneWorkout_categoryId_idx" ON "StandaloneWorkout"\("categoryId"\);/)
  })

  test('leaves the existing (collectionId, category, order) uniques alone', () => {
    expect(code).not.toMatch(/DROP INDEX/)
  })
})
