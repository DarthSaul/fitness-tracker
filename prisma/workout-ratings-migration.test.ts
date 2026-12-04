/**
 * Static checks on migration 20261205120000_workout_ratings and the
 * WorkoutRating model.
 *
 * Deleting an account (DELETE /api/auth/me → prisma.user.delete) and deleting
 * a session (DELETE /api/workouts/:id, DELETE /api/standalone-workout-sessions/:id,
 * and the run cleanups' deleteMany) remove ratings only through these
 * ON DELETE CASCADE foreign keys: no route deletes a rating row itself. Route
 * tests mock Prisma, so the cascades are pinned here, in both the SQL and the
 * schema that Prisma diffs against. The constraint cases themselves were
 * exercised on the local stack.
 */
import { describe, test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { WORKOUT_RATING_COMMENT_MAX } from '../server/utils/workout-ratings'

const here = dirname(fileURLToPath(import.meta.url))
const sql = readFileSync(resolve(here, 'migrations/20261205120000_workout_ratings/migration.sql'), 'utf-8')
const schema = readFileSync(resolve(here, 'schema.prisma'), 'utf-8')

/** Statements without comments, whitespace collapsed. */
const code = sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ')

/** The WorkoutRating model block of schema.prisma. */
const model = schema.match(/model WorkoutRating \{[\s\S]*?\n\}/)?.[0] ?? ''

function foreignKey(column: string, table: string): RegExp {
  return new RegExp(
    `ALTER TABLE "WorkoutRating" ADD CONSTRAINT "WorkoutRating_${column}_fkey" FOREIGN KEY \\("${column}"\\) REFERENCES "${table}"\\("id"\\) ON DELETE CASCADE`,
  )
}

describe('20261205120000_workout_ratings', () => {
  test('the model exists in schema.prisma', () => {
    expect(model).not.toBe('')
  })

  describe('account deletion removes the user\'s ratings', () => {
    test('userId references User ON DELETE CASCADE', () => {
      expect(code).toMatch(foreignKey('userId', 'User'))
    })

    test('the schema relation cascades too', () => {
      expect(model).toMatch(/user\s+User\s+@relation\(fields: \[userId\], references: \[id\], onDelete: Cascade\)/)
    })
  })

  describe('session deletion removes the session\'s rating', () => {
    test('workoutSessionId references WorkoutSession ON DELETE CASCADE', () => {
      expect(code).toMatch(foreignKey('workoutSessionId', 'WorkoutSession'))
    })

    test('standaloneSessionId references StandaloneWorkoutSession ON DELETE CASCADE', () => {
      expect(code).toMatch(foreignKey('standaloneSessionId', 'StandaloneWorkoutSession'))
    })

    test('both schema relations cascade too', () => {
      expect(model).toMatch(/workoutSession\s+WorkoutSession\?\s+@relation\(fields: \[workoutSessionId\], references: \[id\], onDelete: Cascade\)/)
      expect(model).toMatch(/standaloneSession\s+StandaloneWorkoutSession\?\s+@relation\(fields: \[standaloneSessionId\], references: \[id\], onDelete: Cascade\)/)
    })
  })

  test('one rating per session: each session id is unique', () => {
    expect(code).toMatch(/CREATE UNIQUE INDEX "WorkoutRating_workoutSessionId_key" ON "WorkoutRating"\("workoutSessionId"\);/)
    expect(code).toMatch(/CREATE UNIQUE INDEX "WorkoutRating_standaloneSessionId_key" ON "WorkoutRating"\("standaloneSessionId"\);/)
  })

  test('exactly one session id is set', () => {
    expect(code).toMatch(/ADD CONSTRAINT "WorkoutRating_one_session_check" CHECK \(num_nonnulls\("workoutSessionId", "standaloneSessionId"\) = 1\);/)
  })

  test('the comment CHECK matches the API limit and forbids a blank comment', () => {
    const check = code.match(/ADD CONSTRAINT "WorkoutRating_comment_length_check" CHECK \((.*?)\);/)?.[1] ?? ''
    expect(check).toContain(`char_length("comment") <= ${WORKOUT_RATING_COMMENT_MAX}`)
    expect(check).toContain('btrim("comment") <> \'\'')
    expect(check).toMatch(/^"comment" IS NULL OR/)
  })

  test('indexes a user\'s ratings newest first', () => {
    expect(code).toMatch(/CREATE INDEX "WorkoutRating_userId_createdAt_idx" ON "WorkoutRating"\("userId", "createdAt" DESC\);/)
  })

  test('enables row level security', () => {
    expect(code).toMatch(/ALTER TABLE "WorkoutRating" ENABLE ROW LEVEL SECURITY;/)
  })
})
