/**
 * The current version of the Terms of Use (`/terms`), as an ISO date.
 *
 * The one place it is defined: the Terms page renders it as its "Last
 * updated" line, `/api/auth/me` reports it as `terms.currentVersion`, and
 * posting, photo uploads and bio edits require `User.termsVersion` to equal it
 * (`server/utils/terms.ts`).
 *
 * **Bumping it asks every user to accept again** before their next post. Bump
 * it for a change in what users agree to, not for a typo fix, and change the
 * page's copy in the same PR. See docs/social/MODERATION.md § Terms of Use.
 */
export const TERMS_VERSION = '2026-12-03'
