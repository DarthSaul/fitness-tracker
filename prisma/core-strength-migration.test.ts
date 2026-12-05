/**
 * Static checks on migration 20261205130000_core_strength_circuits and the
 * models it changes. Route tests mock Prisma, so the raw CHECK and the
 * ON DELETE behaviour are pinned here, in both the SQL and the schema that
 * Prisma diffs against. The constraint cases themselves were exercised on the
 * local stack.
 */
import { describe, test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const sql = readFileSync(resolve(here, 'migrations/20261205130000_core_strength_circuits/migration.sql'), 'utf-8')
const schema = readFileSync(resolve(here, 'schema.prisma'), 'utf-8')

/** Statements without comments, whitespace collapsed. */
const code = sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ')

function model(name: string): string {
  return schema.match(new RegExp(`model ${name} \\{[\\s\\S]*?\\n\\}`))?.[0] ?? ''
}

describe('20261205130000_core_strength_circuits', () => {
  test('is expand-only: it never drops or rewrites a column', () => {
    expect(code).not.toMatch(/DROP COLUMN|DROP TABLE|ALTER COLUMN|(^|;)\s*UPDATE\s/i)
  })

  describe('StandaloneWorkout interval', () => {
    test('adds both nullable interval columns', () => {
      expect(code).toMatch(/ALTER TABLE "StandaloneWorkout" ADD COLUMN "intervalTimeSeconds" INTEGER/)
      expect(code).toMatch(/ADD COLUMN "intervalRestSeconds" INTEGER/)
      expect(model('StandaloneWorkout')).toMatch(/intervalTimeSeconds\s+Int\?/)
      expect(model('StandaloneWorkout')).toMatch(/intervalRestSeconds\s+Int\?/)
    })

    test('a raw CHECK keeps the pair together, bounded, and curated only', () => {
      const check = code.match(/ADD CONSTRAINT "StandaloneWorkout_interval" CHECK \((.*?)\);/)?.[1] ?? ''
      expect(check).toContain('"intervalTimeSeconds" IS NULL AND "intervalRestSeconds" IS NULL')
      expect(check).toContain('"intervalTimeSeconds" BETWEEN 1 AND 3600')
      expect(check).toContain('"intervalRestSeconds" BETWEEN 0 AND 3600')
      expect(check).toContain('"origin" = \'CURATED\'')
    })

    test('half a pair is rejected: NULL BETWEEN … is NULL, which a CHECK lets through', () => {
      const check = code.match(/ADD CONSTRAINT "StandaloneWorkout_interval" CHECK \((.*?)\);/)?.[1] ?? ''
      expect(check).toContain('"intervalTimeSeconds" IS NOT NULL AND "intervalRestSeconds" IS NOT NULL')
    })
  })

  describe('CoreWorkout source', () => {
    test('sourceStandaloneWorkoutId references StandaloneWorkout ON DELETE SET NULL', () => {
      expect(code).toMatch(/ALTER TABLE "CoreWorkout" ADD COLUMN "sourceStandaloneWorkoutId" TEXT/)
      expect(code).toMatch(
        /ALTER TABLE "CoreWorkout" ADD CONSTRAINT "CoreWorkout_sourceStandaloneWorkoutId_fkey" FOREIGN KEY \("sourceStandaloneWorkoutId"\) REFERENCES "StandaloneWorkout"\("id"\) ON DELETE SET NULL/,
      )
      expect(code).toMatch(/CREATE INDEX "CoreWorkout_sourceStandaloneWorkoutId_idx"/)
    })

    test('the schema relation sets null too', () => {
      expect(model('CoreWorkout')).toMatch(
        /sourceStandaloneWorkout\s+StandaloneWorkout\?\s+@relation\(fields: \[sourceStandaloneWorkoutId\], references: \[id\], onDelete: SetNull\)/,
      )
    })
  })

  test('Post gains a nullable sharedCoreName snapshot', () => {
    expect(code).toMatch(/ALTER TABLE "Post" ADD COLUMN "sharedCoreName" TEXT/)
    expect(model('Post')).toMatch(/sharedCoreName\s+String\?/)
  })
})
