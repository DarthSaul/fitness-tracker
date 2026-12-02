import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'

import handler from './freestyle.post'

const mockReadBody = readBody as ReturnType<typeof vi.fn>
const mockTransaction = prisma.$transaction as ReturnType<typeof vi.fn>
const mockFindOpen = prisma.standaloneWorkoutSession.findFirst as ReturnType<typeof vi.fn>

const tx = {
  standaloneWorkoutSession: { findFirst: vi.fn(), findUnique: vi.fn() },
  user: { findUnique: vi.fn() },
  standaloneWorkout: { create: vi.fn() },
}

type Event = { path: string, context: { userId: string }, node: { res: { statusCode: number } } }
const makeEvent = (): Event => ({ path: '/api/standalone-workout-sessions/freestyle', context: { userId: 'u1' }, node: { res: { statusCode: 200 } } })
const call = (event: Event) => (handler as unknown as (e: Event) => Promise<unknown>)(event)

const draft = { id: 'draft1', ownerId: 'u1', origin: 'USER', isDraft: true, name: 'Freestyle · Nov 30, 2026', groups: [] }
const sessionRow = { id: 's1', userId: 'u1', standaloneWorkoutId: 'draft1', status: 'IN_PROGRESS', completedSets: [], standaloneWorkout: draft }
const openFreestyleWhere = { where: { userId: 'u1', standaloneWorkout: { ownerId: 'u1', isDraft: true, archivedAt: null } }, select: { id: true } }

describe('POST /api/standalone-workout-sessions/freestyle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T03:00:00Z'))
    mockReadBody.mockResolvedValue(undefined)
    mockTransaction.mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx))
    tx.standaloneWorkoutSession.findFirst.mockResolvedValue(null)
    tx.user.findUnique.mockResolvedValue({ timezone: 'America/New_York' })
    tx.standaloneWorkout.create.mockResolvedValue({ sessions: [{ id: 's1' }] })
    tx.standaloneWorkoutSession.findUnique.mockResolvedValue(sessionRow)
  })

  afterEach(() => vi.useRealTimers())

  test('creates a draft and an in-progress session on it in one transaction, and responds 201 with the session detail', async () => {
    const event = makeEvent()
    await expect(call(event)).resolves.toEqual({
      session: { id: 's1', userId: 'u1', standaloneWorkoutId: 'draft1', status: 'IN_PROGRESS', completedSets: [] },
      workout: draft,
    })
    expect(event.node.res.statusCode).toBe(201)
    expect(mockTransaction).toHaveBeenCalledOnce()

    expect(tx.standaloneWorkoutSession.findFirst).toHaveBeenCalledWith(openFreestyleWhere)
    expect(tx.standaloneWorkout.create).toHaveBeenCalledWith({
      data: {
        ownerId: 'u1',
        origin: 'USER',
        // 03:00Z on Dec 1 is still Nov 30 in New York.
        name: 'Freestyle · Nov 30, 2026',
        isDraft: true,
        sessions: { create: { userId: 'u1', status: 'IN_PROGRESS' } },
      },
      select: { sessions: { select: { id: true } } },
    })
    expect(tx.standaloneWorkoutSession.findUnique).toHaveBeenCalledWith({ where: { id: 's1' }, include: standaloneSessionDetailInclude })
  })

  test('uses the given name, trimmed, without reading the timezone', async () => {
    mockReadBody.mockResolvedValueOnce({ name: '  Hotel gym  ' })
    await call(makeEvent())

    expect(tx.standaloneWorkout.create.mock.calls[0]![0].data.name).toBe('Hotel gym')
    expect(tx.user.findUnique).not.toHaveBeenCalled()
  })

  test('a blank name falls back to the dated default (UTC with no stored zone)', async () => {
    mockReadBody.mockResolvedValueOnce({ name: '   ' })
    tx.user.findUnique.mockResolvedValueOnce(null)
    await call(makeEvent())

    expect(tx.standaloneWorkout.create.mock.calls[0]![0].data.name).toBe('Freestyle · Dec 1, 2026')
  })

  test('400 for an invalid name, before touching the database', async () => {
    mockReadBody.mockResolvedValueOnce({ name: 'x'.repeat(101) })
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400, data: { field: 'name' } })
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  test('409 with the existing session id when a freestyle session is already in progress', async () => {
    tx.standaloneWorkoutSession.findFirst.mockResolvedValueOnce({ id: 's0' })

    await expect(call(makeEvent())).rejects.toMatchObject({
      statusCode: 409, statusMessage: 'A freestyle session is already in progress', data: { sessionId: 's0' },
    })
    expect(tx.standaloneWorkout.create).not.toHaveBeenCalled()
  })

  test('a concurrent start that trips the one-open-draft index (P2002) is the same 409, with the winner\'s id', async () => {
    mockTransaction.mockRejectedValueOnce(Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }))
    mockFindOpen.mockResolvedValueOnce({ id: 's9' })

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409, data: { sessionId: 's9' } })
    expect(mockFindOpen).toHaveBeenCalledWith(openFreestyleWhere)
  })

  test('the P2002 409 still answers when the follow-up lookup fails', async () => {
    mockTransaction.mockRejectedValueOnce(Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }))
    mockFindOpen.mockRejectedValueOnce(new Error('connection reset'))

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409, data: { sessionId: null } })
  })

  test('500 and a log line on an unexpected error', async () => {
    const dbError = new Error('connection reset')
    tx.standaloneWorkout.create.mockRejectedValueOnce(dbError)

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to start freestyle session' })
    expect(logger.error).toHaveBeenCalledWith(
      { err: dbError, route: 'POST /api/standalone-workout-sessions/freestyle' },
      '[POST /api/standalone-workout-sessions/freestyle] Failed to start freestyle session',
    )
  })
})
