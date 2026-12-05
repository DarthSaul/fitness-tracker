import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'
import { Prisma } from '@prisma/client'

import handler from './index.post'
import { TERMS_VERSION } from '../../../shared/utils/terms'

const mockReadBody = readBody as ReturnType<typeof vi.fn>
const mockCreate = prisma.post.create as ReturnType<typeof vi.fn>
const mockFindUnique = prisma.post.findUnique as ReturnType<typeof vi.fn>
const mockAttach = prisma.postPhoto.updateMany as ReturnType<typeof vi.fn>
const mockTransaction = prisma.$transaction as ReturnType<typeof vi.fn>
const mockRateLimitByKey = rateLimitByKey as ReturnType<typeof vi.fn>
const mockSign = signPostPhotos as ReturnType<typeof vi.fn>
const mockFindSession = prisma.workoutSession.findUnique as ReturnType<typeof vi.fn>
const mockFindStandalone = prisma.standaloneWorkoutSession.findUnique as ReturnType<typeof vi.fn>
// The Terms of Use guard reads the caller's accepted version.
const mockFindUser = prisma.user.findUnique as ReturnType<typeof vi.fn>

type Event = { path: string; context: { userId: string }; node: { res: { statusCode: number } } }

const me = { id: 'ca', name: 'Ada', avatarUrl: null, profileVisibility: 'PRIVATE' }
const createdAt = new Date('2026-09-30T12:00:00.000Z')
const row = (overrides = {}) => ({
  id: 'p1', authorId: 'ca', body: 'Leg day', createdAt, editedAt: null, author: me, photos: [],
  sharedWorkoutKind: null, sharedProgramName: null, sharedCollectionName: null, sharedCoreName: null, ...overrides,
})

function makeEvent(): Event {
  return { path: '/api/posts', context: { userId: 'ca' }, node: { res: { statusCode: 200 } } }
}
const call = (event: Event) => (handler as unknown as (e: Event) => Promise<Record<string, unknown>>)(event)

describe('POST /api/posts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRateLimitByKey.mockResolvedValue(undefined)
    mockFindUser.mockResolvedValue({ termsVersion: TERMS_VERSION })
    mockTransaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(prisma))
    mockCreate.mockResolvedValue({ id: 'p1' })
    mockFindUnique.mockResolvedValue(row())
    mockAttach.mockResolvedValue({ count: 1 })
    mockSign.mockResolvedValue({ urls: new Map(), expiresAt: null })
    mockFindSession.mockReset()
    mockFindStandalone.mockReset()
  })

  test('creates a text post authored by the caller with a trimmed body → 201 Post', async () => {
    mockReadBody.mockResolvedValueOnce({ body: '  Leg day  ' })
    const event = makeEvent()

    const result = await call(event)

    expect(mockCreate).toHaveBeenCalledWith({ data: { authorId: 'ca', body: 'Leg day' }, select: { id: true } })
    expect(mockAttach).not.toHaveBeenCalled()
    expect(event.node.res.statusCode).toBe(201)
    expect(result).toEqual({
      id: 'p1', author: me, body: 'Leg day', createdAt, editedAt: null, isMine: true, photos: [], photosExpireAt: null, reactions: [], workout: null,
    })
  })

  test('attaches photos in the given order, each guarded on "mine and not yet attached", in one transaction', async () => {
    mockReadBody.mockResolvedValueOnce({ body: 'Leg day', photoIds: ['ph2', 'ph1'] })
    mockFindUnique.mockResolvedValueOnce(row({
      photos: [
        { id: 'ph2', storagePath: 'ca/ph2.jpg', width: 10, height: 20 },
        { id: 'ph1', storagePath: 'ca/ph1.jpg', width: 30, height: 40 },
      ],
    }))
    mockSign.mockResolvedValueOnce({
      urls: new Map([['ca/ph2.jpg', 'https://s/2'], ['ca/ph1.jpg', 'https://s/1']]),
      expiresAt: '2026-09-30T12:15:00.000Z',
    })

    const result = await call(makeEvent())

    expect(mockTransaction).toHaveBeenCalledTimes(1)
    expect(mockAttach).toHaveBeenNthCalledWith(1, {
      where: { id: 'ph2', uploaderId: 'ca', postId: null },
      data: { postId: 'p1', position: 0 },
    })
    expect(mockAttach).toHaveBeenNthCalledWith(2, {
      where: { id: 'ph1', uploaderId: 'ca', postId: null },
      data: { postId: 'p1', position: 1 },
    })
    expect(result.photos).toEqual([
      { id: 'ph2', url: 'https://s/2', width: 10, height: 20 },
      { id: 'ph1', url: 'https://s/1', width: 30, height: 40 },
    ])
    expect(result.photosExpireAt).toBe('2026-09-30T12:15:00.000Z')
  })

  // Regression (PR #138 review): photo URLs used to be signed AFTER the commit,
  // so a signing failure returned 500 for a post that existed — and a retry then
  // 400'd because its photos were already attached. Signing now happens inside
  // the transaction, so a failure rolls the post back.
  test('signs photo URLs inside the transaction; a signing failure rolls the post back', async () => {
    let inTx = false
    let signedInTx: boolean | undefined
    let committed = false
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
      inTx = true
      try {
        const result = await fn(prisma)
        committed = true
        return result
      } finally { inTx = false }
    })
    mockReadBody.mockResolvedValueOnce({ photoIds: ['ph1'] })
    mockSign.mockImplementationOnce(async () => {
      signedInTx = inTx
      throw new Error('post-photos: signing failed: storage down')
    })

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to create post' })
    expect(signedInTx).toBe(true)
    expect(committed).toBe(false)
  })

  test('a photo-only post has an empty body', async () => {
    mockReadBody.mockResolvedValueOnce({ photoIds: ['ph1'] })

    await call(makeEvent())

    expect(mockCreate.mock.calls[0]![0].data).toEqual({ authorId: 'ca', body: '' })
  })

  // Someone else's photo, one already attached (including by a concurrent
  // request — the guarded updateMany then matches 0 rows), or an unknown id.
  test('400 naming the photo when it is not the caller\'s own unattached upload — the transaction rolls back', async () => {
    mockReadBody.mockResolvedValueOnce({ body: 'Leg day', photoIds: ['ph1', 'taken'] })
    mockAttach.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 })

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400, statusMessage: 'Invalid photo: taken' })
    expect(mockFindUnique).not.toHaveBeenCalled()
  })

  test('a legacy visibility key is ignored — privacy is per profile now', async () => {
    mockReadBody.mockResolvedValueOnce({ body: 'Leg day', visibility: 'PUBLIC' })

    await call(makeEvent())

    expect(mockCreate.mock.calls[0]![0].data).toEqual({ authorId: 'ca', body: 'Leg day' })
  })

  test('takes the author from the session, never the body', async () => {
    mockReadBody.mockResolvedValueOnce({ body: 'Leg day', authorId: 'mallory' })

    await call(makeEvent())

    expect(mockCreate.mock.calls[0]![0].data.authorId).toBe('ca')
  })

  test.each([
    ['missing body', undefined],
    ['empty body, no photos', { body: '' }],
    ['whitespace body, no photos', { body: '   ' }],
    ['body over 2000 characters', { body: 'x'.repeat(2001) }],
    ['5 photos', { photoIds: ['a', 'b', 'c', 'd', 'e'] }],
    ['a duplicate photo', { photoIds: ['a', 'a'] }],
  ])('400 on %s, before any write', async (_label, body) => {
    mockReadBody.mockResolvedValueOnce(body)
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400 })
    expect(mockCreate).not.toHaveBeenCalled()
  })

  describe('sharing a workout', () => {
    const programSession = (overrides = {}) => ({ userId: 'ca', status: 'COMPLETED', userProgram: { program: { name: 'Arm Farm 2' } }, coreWorkout: null, ...overrides })

    test('an own COMPLETED program session, no text → snapshots the program name; payload is text-only data', async () => {
      mockReadBody.mockResolvedValueOnce({ workoutSessionId: 's1' })
      mockFindSession.mockResolvedValueOnce(programSession())
      mockFindUnique.mockResolvedValueOnce(row({ body: '', sharedWorkoutKind: 'PROGRAM', sharedProgramName: 'Arm Farm 2' }))
      const event = makeEvent()

      const result = await call(event)

      expect(mockFindSession).toHaveBeenCalledWith({
        where: { id: 's1' },
        select: {
          userId: true,
          status: true,
          userProgram: { select: { program: { select: { name: true } } } },
          coreWorkout: { select: { completedAt: true, sourceStandaloneWorkout: { select: { name: true, origin: true } } } },
        },
      })
      expect(mockCreate).toHaveBeenCalledWith({
        data: { authorId: 'ca', body: '', sharedWorkoutKind: 'PROGRAM', sharedProgramName: 'Arm Farm 2', sharedCoreName: null, workoutSessionId: 's1' },
        select: { id: true },
      })
      expect(event.node.res.statusCode).toBe(201)
      expect(result.workout).toEqual({ programName: 'Arm Farm 2', collectionName: null, coreName: null })
    })

    test('an own COMPLETED standalone session → kind STANDALONE, snapshots the collection name, no program name', async () => {
      mockReadBody.mockResolvedValueOnce({ body: 'Quick one', standaloneSessionId: 'x1' })
      mockFindStandalone.mockResolvedValueOnce({ userId: 'ca', status: 'COMPLETED', standaloneWorkout: { collection: { name: 'Strength on the Go' } } })
      mockFindUnique.mockResolvedValueOnce(row({ body: 'Quick one', sharedWorkoutKind: 'STANDALONE', sharedCollectionName: 'Strength on the Go' }))

      const result = await call(makeEvent())

      expect(mockFindStandalone).toHaveBeenCalledWith({
        where: { id: 'x1' },
        select: { userId: true, status: true, standaloneWorkout: { select: { collection: { select: { name: true } } } } },
      })
      expect(mockCreate.mock.calls[0]![0].data).toEqual({
        authorId: 'ca', body: 'Quick one', sharedWorkoutKind: 'STANDALONE', sharedProgramName: null, sharedCollectionName: 'Strength on the Go', standaloneSessionId: 'x1',
      })
      expect(result.workout).toEqual({ programName: null, collectionName: 'Strength on the Go', coreName: null })
    })

    test('a custom workout\'s session snapshots no name at all: its name is the user\'s own workout data', async () => {
      mockReadBody.mockResolvedValueOnce({ body: '', standaloneSessionId: 'x2' })
      mockFindStandalone.mockResolvedValueOnce({ userId: 'ca', status: 'COMPLETED', standaloneWorkout: { collection: null } })
      mockFindUnique.mockResolvedValueOnce(row({ body: '', sharedWorkoutKind: 'STANDALONE', sharedCollectionName: null }))

      const result = await call(makeEvent())

      expect(mockCreate.mock.calls[0]![0].data).toEqual({
        authorId: 'ca', body: '', sharedWorkoutKind: 'STANDALONE', sharedProgramName: null, sharedCollectionName: null, standaloneSessionId: 'x2',
      })
      expect(result.workout).toEqual({ programName: null, collectionName: null, coreName: null })
    })

    test('a curated workout outside any collection shares like a custom one: no name, rendered "completed a workout"', async () => {
      // The workout's own name is not snapshotted: a share copies only a
      // program or collection name (ADR 001).
      mockReadBody.mockResolvedValueOnce({ body: 'Done', standaloneSessionId: 'x3' })
      mockFindStandalone.mockResolvedValueOnce({ userId: 'ca', status: 'COMPLETED', standaloneWorkout: { collection: null } })
      mockFindUnique.mockResolvedValueOnce(row({ body: 'Done', sharedWorkoutKind: 'STANDALONE', sharedCollectionName: null }))

      const result = await call(makeEvent())

      expect(mockCreate.mock.calls[0]![0].data).toMatchObject({ sharedWorkoutKind: 'STANDALONE', sharedProgramName: null, sharedCollectionName: null })
      expect(result.workout).toEqual({ programName: null, collectionName: null, coreName: null })
    })

    describe('a core finisher on the program session', () => {
      const finishedAt = new Date('2026-12-05T12:30:00.000Z')

      test.each([
        ['a finished curated circuit snapshots its name', { completedAt: finishedAt, sourceStandaloneWorkout: { name: '6-Min Core: Classic', origin: 'CURATED' } }, '6-Min Core: Classic'],
        ['a finished hand-built circuit snapshots "Core"', { completedAt: finishedAt, sourceStandaloneWorkout: null }, 'Core'],
        ['a non-curated source never shares its name (ADR 001)', { completedAt: finishedAt, sourceStandaloneWorkout: { name: 'My secret abs', origin: 'USER' } }, 'Core'],
        ['an unfinished circuit snapshots nothing', { completedAt: null, sourceStandaloneWorkout: { name: '6-Min Core: Classic', origin: 'CURATED' } }, null],
        ['no circuit snapshots nothing', null, null],
      ])('%s', async (_label, coreWorkout, expected) => {
        mockReadBody.mockResolvedValueOnce({ workoutSessionId: 's1' })
        mockFindSession.mockResolvedValueOnce(programSession({ coreWorkout }))

        await call(makeEvent())

        expect(mockCreate.mock.calls[0]![0].data).toMatchObject({ sharedWorkoutKind: 'PROGRAM', sharedCoreName: expected })
      })

      test('a standalone share never carries a core name', async () => {
        mockReadBody.mockResolvedValueOnce({ standaloneSessionId: 'x1' })
        mockFindStandalone.mockResolvedValueOnce({ userId: 'ca', status: 'COMPLETED', standaloneWorkout: { collection: { name: 'Core Strength' } } })

        await call(makeEvent())

        expect(mockCreate.mock.calls[0]![0].data).not.toHaveProperty('sharedCoreName')
      })
    })

    test('a share can carry photos too', async () => {
      mockReadBody.mockResolvedValueOnce({ photoIds: ['ph1'], workoutSessionId: 's1' })
      mockFindSession.mockResolvedValueOnce(programSession())

      await call(makeEvent())

      expect(mockCreate.mock.calls[0]![0].data.workoutSessionId).toBe('s1')
      expect(mockAttach).toHaveBeenCalledWith({ where: { id: 'ph1', uploaderId: 'ca', postId: null }, data: { postId: 'p1', position: 0 } })
    })

    test.each([
      ['a missing program session', { workoutSessionId: 's1' }, null, null],
      ["another user's program session", { workoutSessionId: 's1' }, { userId: 'mallory', status: 'COMPLETED', userProgram: { program: { name: 'X' } } }, null],
      ['a missing standalone session', { standaloneSessionId: 'x1' }, null, null],
      ["another user's standalone session", { standaloneSessionId: 'x1' }, null, { userId: 'mallory', status: 'COMPLETED' }],
    ])('404 for %s — never reveals that it exists', async (_label, input, program, standalone) => {
      mockReadBody.mockResolvedValueOnce(input)
      // Persistent, not Once: only one of the two is read, and an unread Once
      // value would leak into the next test.
      mockFindSession.mockResolvedValue(program)
      mockFindStandalone.mockResolvedValue(standalone)

      await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Workout not found' })
      expect(mockCreate).not.toHaveBeenCalled()
    })

    test.each(['IN_PROGRESS', 'EDITING'])('409 for an own %s session', async (status) => {
      mockReadBody.mockResolvedValueOnce({ workoutSessionId: 's1' })
      mockFindSession.mockResolvedValueOnce(programSession({ status }))

      await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409, statusMessage: 'Workout is not completed' })
      expect(mockCreate).not.toHaveBeenCalled()
    })

    test('409 for an already-shared session, including a concurrent share (P2002 on the unique column)', async () => {
      mockReadBody.mockResolvedValueOnce({ workoutSessionId: 's1' })
      mockFindSession.mockResolvedValueOnce(programSession())
      mockCreate.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' }))

      await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409, statusMessage: 'Workout already shared' })
      expect(logger.error).not.toHaveBeenCalled()
    })

    test('400 for both session ids, before any read', async () => {
      mockReadBody.mockResolvedValueOnce({ workoutSessionId: 's1', standaloneSessionId: 'x1' })

      await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400 })
      expect(mockFindSession).not.toHaveBeenCalled()
      expect(mockFindStandalone).not.toHaveBeenCalled()
    })
  })

  test('rate-limits per user, 30 per hour, before writing', async () => {
    mockReadBody.mockResolvedValueOnce({ body: 'Leg day' })
    mockRateLimitByKey.mockRejectedValueOnce(Object.assign(new Error('Too many requests'), { statusCode: 429 }))

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 429 })
    expect(mockRateLimitByKey).toHaveBeenCalledWith('post-create:ca', 30, '1 h')
    expect(mockCreate).not.toHaveBeenCalled()
  })

  test('500 with a generic message on a database error', async () => {
    mockReadBody.mockResolvedValueOnce({ body: 'Leg day' })
    mockCreate.mockRejectedValueOnce(new Error('timeout'))

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to create post' })
    expect(logger.error).toHaveBeenCalled()
  })

  describe('Terms of Use (App Store Guideline 1.2)', () => {
    beforeEach(() => vi.stubEnv('NUXT_TERMS_ENFORCED', 'true'))
    afterEach(() => vi.unstubAllEnvs())

    test('enforcement off (the default): posts without reading the terms', async () => {
      vi.stubEnv('NUXT_TERMS_ENFORCED', '')
      mockFindUser.mockResolvedValue({ termsVersion: null })
      mockReadBody.mockResolvedValueOnce({ body: 'Leg day' })
      const event = makeEvent()

      await call(event)

      expect(mockFindUser).not.toHaveBeenCalled()
      expect(event.node.res.statusCode).toBe(201)
    })

    test('a caller who accepted the current version posts', async () => {
      mockReadBody.mockResolvedValueOnce({ body: 'Leg day' })
      const event = makeEvent()

      await call(event)

      expect(mockFindUser).toHaveBeenCalledWith({ where: { id: 'ca' }, select: { termsVersion: true } })
      expect(mockCreate).toHaveBeenCalled()
      expect(event.node.res.statusCode).toBe(201)
    })

    test.each([
      ['never accepted', null],
      ['accepted an outdated version', '2020-01-01'],
    ])('403 terms_not_accepted when the caller has %s, before any write or rate-limit hit', async (_label, termsVersion) => {
      mockFindUser.mockResolvedValueOnce({ termsVersion })
      mockReadBody.mockResolvedValueOnce({ body: 'Leg day' })

      const thrown = await call(makeEvent()).catch((e: unknown) => e)

      expect(thrown).toMatchObject({ statusCode: 403, data: { code: 'terms_not_accepted', currentVersion: TERMS_VERSION } })
      expect(mockTransaction).not.toHaveBeenCalled()
      expect(mockRateLimitByKey).not.toHaveBeenCalled()
      expect(logger.error).not.toHaveBeenCalled()
    })
  })
})
