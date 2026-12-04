import type { Prisma } from '@prisma/client'
import { TERMS_VERSION } from '../../shared/utils/terms'

/**
 * Terms of Use acceptance (docs/social/MODERATION.md § Terms of Use).
 *
 * App Store Guideline 1.2: users agree to terms with no tolerance for
 * objectionable content or abusive users before they can post. A user has
 * accepted when `User.termsVersion` equals TERMS_VERSION; a missing or older
 * version is "not accepted", which is how existing users are prompted on
 * their next post and how a new version re-prompts everyone.
 */

/** The error code a gated route returns in `data.code` with a 403. */
export const TERMS_NOT_ACCEPTED = 'terms_not_accepted'

export const termsSelect = { termsVersion: true, termsAcceptedAt: true } satisfies Prisma.UserSelect

/** The stored terms columns, typed from the schema. */
export type TermsColumns = Prisma.UserGetPayload<{ select: typeof termsSelect }>

/** The caller's acceptance state, as `GET /api/auth/me` and `POST /api/terms/accept` return it. */
export interface TermsState {
  /** The version the client must show and accept. */
  currentVersion: string
  /** The version the user last accepted, or null if they never have. */
  acceptedVersion: string | null
  /** When they accepted `acceptedVersion`, or null. */
  acceptedAt: Date | null
  /** `acceptedVersion === currentVersion`. When false, posting is refused. */
  accepted: boolean
}

export function termsState(row: TermsColumns): TermsState {
  return {
    currentVersion: TERMS_VERSION,
    acceptedVersion: row.termsVersion,
    acceptedAt: row.termsAcceptedAt,
    accepted: row.termsVersion === TERMS_VERSION,
  }
}

/**
 * Whether the server refuses content from users who haven't accepted the
 * terms. Off unless `NUXT_TERMS_ENFORCED=true`: for now the iOS app gates
 * in-app (on `terms.accepted` from `/api/auth/me`), so released builds that
 * predate the acceptance screen keep posting, and their attempts don't reach
 * Sentry as 403s. Read per call, so flipping the variable needs no code change.
 */
export function termsEnforced(): boolean {
  return process.env.NUXT_TERMS_ENFORCED === 'true'
}

/**
 * Refuses user-generated content from someone who hasn't accepted the current
 * terms: a 403 with `data: { code: 'terms_not_accepted', currentVersion }`.
 * The client shows the terms, calls `POST /api/terms/accept`, and retries.
 * A no-op, with no database read, while enforcement is off (termsEnforced).
 * @throws {H3Error} 403
 */
export async function assertTermsAccepted(userId: string): Promise<void> {
  if (!termsEnforced()) return
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { termsVersion: true } })
  if (user?.termsVersion === TERMS_VERSION) return
  throw createError({
    statusCode: 403,
    statusMessage: 'Accept the Terms of Use to continue',
    data: { code: TERMS_NOT_ACCEPTED, currentVersion: TERMS_VERSION },
  })
}
