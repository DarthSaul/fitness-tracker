/**
 * A workout rating is owner-only (ADR 001): it must never reach another user.
 *
 * A Prisma relation is returned only when a query names it, so a rating can
 * leak only through a select or include that reaches WorkoutRating, directly
 * or through a session. These tests pin every select that shapes another
 * user's view (posts, feed, notifications, public users, profile stats) and
 * scan the social routes, so adding one fails here first.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { postSelect } from './posts'
import { notificationSelect } from './notifications'
import { publicUserSelect } from './public-user'
import { profileStats } from './profile-stats'

/** Keys that would reach a rating: the relation itself, or a session relation. */
const FORBIDDEN = /"(rating|workoutRatings|workoutSession|standaloneSession|workoutSessions|standaloneWorkoutSessions)":\{/

describe('no social payload can carry a workout rating', () => {
  it.each([
    ['postSelect', postSelect],
    ['notificationSelect', notificationSelect],
    ['publicUserSelect', publicUserSelect],
  ])('%s reaches neither a rating nor a session', (_name, select) => {
    expect(JSON.stringify(select)).not.toMatch(FORBIDDEN)
  })

  describe('profileStats', () => {
    const mockFindFirst = (prisma as typeof prisma).userProgram.findFirst as ReturnType<typeof vi.fn>
    const mockCount = (prisma as typeof prisma).workoutSession.count as ReturnType<typeof vi.fn>
    const mockStandaloneCount = (prisma as typeof prisma).standaloneWorkoutSession.count as ReturnType<typeof vi.fn>

    beforeEach(() => {
      vi.clearAllMocks()
      mockFindFirst.mockResolvedValue({ program: { name: 'Brick House' } })
      mockCount.mockResolvedValue(4)
      mockStandaloneCount.mockResolvedValue(2)
    })

    it('only counts sessions and reads the program name, so a rating cannot surface', async () => {
      const owner = { id: 'owner', profileVisibility: 'PUBLIC' as const, showActiveProgram: true, showWorkoutCount: true }
      const stats = await profileStats(owner, 'viewer')

      expect(stats).toEqual({ activeProgram: { name: 'Brick House' }, completedWorkoutCount: 6 })
      for (const call of [...mockCount.mock.calls, ...mockStandaloneCount.mock.calls]) {
        expect(Object.keys(call[0] as object)).toEqual(['where'])
      }
      expect(JSON.stringify(mockFindFirst.mock.calls)).not.toMatch(/rating/i)
    })
  })

  describe('social routes', () => {
    const api = resolve(dirname(fileURLToPath(import.meta.url)), '../api')
    const SOCIAL = ['posts', 'feed.get.ts', 'users', 'followers', 'following', 'follow-requests', 'notifications', 'blocks', 'reports', 'post-photos']

    function sources(path: string): string[] {
      if (statSync(path).isFile()) return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : []
      return readdirSync(path).flatMap(entry => sources(join(path, entry)))
    }

    const files = SOCIAL.flatMap(entry => sources(join(api, entry)))

    it('finds the social route files', () => {
      expect(files.length).toBeGreaterThan(10)
    })

    it.each(files.map(f => [f.slice(api.length + 1), f]))('%s never mentions a rating', (_rel, file) => {
      expect(readFileSync(file, 'utf-8')).not.toMatch(/\brating\b|workoutRating/i)
    })
  })
})
