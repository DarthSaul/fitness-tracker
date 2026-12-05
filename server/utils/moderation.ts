import type { H3Event } from 'h3'
import type { ReportReason } from '@prisma/client'
import * as Sentry from '@sentry/nuxt'

/**
 * Moderator actions on reports: the admin allow-list, and the audit record
 * each removal leaves. Runbook: docs/social/MODERATION.md.
 */

/** Longest moderator note on a removal; it becomes the report's `resolution`. */
export const MODERATION_NOTE_MAX = 500

/**
 * The user ids allowed to moderate, from `runtimeConfig.adminUserIds`
 * (`NUXT_ADMIN_USER_IDS`): comma-separated. Nitro runs env values through
 * destr, so a JSON array arrives as an array and is accepted too. Unset or
 * empty means nobody: the admin routes fail closed.
 */
export function adminUserIds(): Set<string> {
  const raw: unknown = useRuntimeConfig().adminUserIds
  const list = typeof raw === 'string' ? raw.split(',') : Array.isArray(raw) ? raw : []
  return new Set(
    list
      .filter((id): id is string => typeof id === 'string')
      .map(id => id.trim())
      .filter(Boolean),
  )
}

/**
 * Admin routes call this first. The auth middleware has already required a
 * signed-in user; this requires that user to be on the allow-list, and their
 * account to still exist. The middleware never checks the latter, so without
 * it a removed admin's 30-day session cookie would keep admin access.
 *
 * The list is checked first, so a non-admin costs no database read.
 * @returns the admin's user id
 * @throws {H3Error} 403 for anyone else. Deliberately not 401, which Sentry
 *   drops: a non-admin calling an admin route is worth seeing.
 */
export async function requireAdmin(event: H3Event): Promise<string> {
  const forbidden = () => createError({ statusCode: 403, statusMessage: 'Forbidden' })
  const userId = event.context.userId as string | undefined
  if (!userId || !adminUserIds().has(userId)) throw forbidden()

  const admin = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })
  if (!admin) throw forbidden()
  return userId
}

export interface ModerationQuery {
  /** The report this removal resolves. Required: every removal answers one. */
  reportId: string
  /** The moderator's note, trimmed; null when omitted or blank. */
  note: string | null
}

/**
 * `?reportId=…&note=…` on an admin DELETE. Query parameters rather than a
 * body, since some proxies drop a DELETE's body.
 * @throws {H3Error} 400
 */
export function parseModerationQuery(event: H3Event): ModerationQuery {
  const { reportId, note } = getQuery(event)
  if (typeof reportId !== 'string' || reportId.trim().length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'reportId is required: the report this removal resolves' })
  }
  if (note !== undefined && (typeof note !== 'string' || note.trim().length > MODERATION_NOTE_MAX)) {
    throw createError({ statusCode: 400, statusMessage: `note must be up to ${MODERATION_NOTE_MAX} characters` })
  }
  return { reportId: reportId.trim(), note: note?.trim() || null }
}

export interface ModerationRemoval {
  action: 'remove_account' | 'remove_post'
  adminId: string
  /** The removed account, or the removed post's author. */
  targetUserId: string
  postId: string | null
  /** The report the moderator acted on. */
  reportId: string
  reportReason: ReportReason
  /**
   * Every open report this removal closed: for a post, the ones now resolved;
   * for an account, the ones about it or filed by it, deleted with it (reports
   * cascade from both users, so this is the only place they are still listed).
   */
  closedReportIds: string[]
  note: string | null
}

interface Log {
  info: (obj: object, msg: string) => void
  error: (obj: object, msg: string) => void
}

/**
 * The audit record of a removal: a `moderation.removal` log line, and a Sentry
 * event that outlives the log retention. An account removal deletes the
 * reports about the account, so these are its only record. Ids, the reason and
 * the moderator's note only — never the reported content.
 *
 * All the events group into one Sentry issue; it is a ledger, not an alert.
 * Never throws: the removal has already happened.
 */
export function recordModerationRemoval(log: Log, removal: ModerationRemoval): void {
  log.info({ event: 'moderation.removal', ...removal }, 'moderation.removal')
  try {
    Sentry.captureMessage('moderation.removal', {
      level: 'info',
      fingerprint: ['moderation.removal'],
      tags: { 'moderation.action': removal.action, 'report.id': removal.reportId, 'report.reason': removal.reportReason },
      extra: {
        adminId: removal.adminId,
        targetUserId: removal.targetUserId,
        postId: removal.postId,
        closedReportIds: removal.closedReportIds,
        note: removal.note,
      },
    })
  } catch (err) {
    log.error({ err, reportId: removal.reportId }, '[moderation] Failed to record the removal in Sentry')
  }
}
