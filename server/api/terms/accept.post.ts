import { TERMS_VERSION } from '../../../shared/utils/terms'

defineRouteMeta({
  openAPI: {
    tags: ['Auth'],
    summary: 'Accept the Terms of Use',
    description:
      'Records that the caller accepted the Terms of Use (/terms). Send `{ version }`: the `terms.currentVersion` from '
      + 'GET /api/auth/me that the client showed. A version that is no longer current is 409, so nobody is recorded as '
      + 'accepting terms they were not shown. Idempotent: accepting the version already accepted keeps the original '
      + '`acceptedAt`. Returns the acceptance state, the same shape as `terms` on GET /api/auth/me: '
      + '`{ currentVersion, acceptedVersion, acceptedAt, accepted }`. Clients gate posting on it in-app; once the server '
      + 'enforces the terms (NUXT_TERMS_ENFORCED=true, off today), posting, uploading a post photo and setting a bio '
      + 'return 403 `terms_not_accepted` until this is called for the current version.',
    requestBody: {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['version'],
            properties: { version: { type: 'string', example: TERMS_VERSION } },
          },
        },
      },
    },
    responses: {
      200: { description: 'Accepted: `{ currentVersion, acceptedVersion, acceptedAt, accepted: true }`' },
      400: { description: 'Missing or non-string `version`' },
      401: { description: 'Unauthorized' },
      404: { description: 'User not found' },
      409: { description: 'Not the current version: `data: { code: "terms_version_outdated", currentVersion }`. Fetch and show the current terms, then accept that version.' },
      500: { description: 'Internal server error' },
    },
  },
})

const ROUTE = 'POST /api/terms/accept'

export default defineEventHandler(async (event): Promise<TermsState> => {
  const userId = event.context.userId as string

  try {
    const version = ((await readBody(event)) as { version?: unknown } | null)?.version
    if (typeof version !== 'string' || !version.trim()) {
      throw createError({ statusCode: 400, statusMessage: 'version must be a non-empty string' })
    }
    if (version.trim() !== TERMS_VERSION) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Those are not the current Terms of Use',
        data: { code: 'terms_version_outdated', currentVersion: TERMS_VERSION },
      })
    }

    // Only a user who hasn't accepted this version is written, so a repeat
    // keeps the first acceptedAt. `not` alone would skip a null version.
    await prisma.user.updateMany({
      where: { id: userId, OR: [{ termsVersion: null }, { termsVersion: { not: TERMS_VERSION } }] },
      data: { termsVersion: TERMS_VERSION, termsAcceptedAt: new Date() },
    })
    const user = await prisma.user.findUnique({ where: { id: userId }, select: termsSelect })
    if (!user) {
      throw createError({ statusCode: 404, statusMessage: 'User not found' })
    }

    ;(event.context.logger ?? logger).info({ route: ROUTE, termsVersion: TERMS_VERSION }, 'terms.accepted')
    return termsState(user)
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: ROUTE }, `[${ROUTE}] Failed to accept terms`)
    throw createError({ statusCode: 500, statusMessage: 'Failed to accept terms' })
  }
})
