# Review rules: fitness-tracker

Rules for automated PR review of this repo (Nuxt 4, Nitro, TypeScript strict, Prisma, Vitest, Vue 3).
Read this file before reviewing. A rule here overrides general best-practice advice.
Migrated from CodeRabbit learnings on 2026-12-06.

## How to report

- Report bugs, security problems, data-loss risks, and broken edge cases. Skip style nits that a linter would catch.
- Rank findings by severity. Post each as an inline comment on the line concerned, then one short summary.

## Adding rules

When a PR comment asks you to add a rule here, either with `/rule` followed by the reason or with "@claude add a rule to REVIEW.md":

- Add one rule to the section it belongs in, and change nothing else. The rule is committed to the PR's branch.
- Keep the rule to one or two sentences. Name the file, endpoint, or pattern it applies to, and say why the code is the way it is.
- If an existing rule already covers the case, widen that rule instead of adding a second one.

## Conventions: do not flag

### Auto-imports

- `prisma`, `logger`, and `createError` are Nitro auto-imports in every file under `server/`. A missing import statement is not a bug.
- Never suggest adding an explicit `prisma` import in server routes or handlers. It breaks the `vi.stubGlobal('prisma', ...)` setup that the test suite depends on (`vitest.setup.ts`).

### TypeScript and Vue

- Return types on composables (such as `useAuth`) and simple helpers are left to inference on purpose. Do not ask for explicit annotations.
- Vue templates unwrap refs. `:binding="!someRef"` is correct, and `.value` is not needed in templates.
- Client-facing API types (such as `ProgramSummary` in `app/types/program.ts`) are hand-written on purpose. Do not suggest `Prisma.*GetPayload` types: JSON serialization turns `Date` into `string`, so Prisma types would be wrong on the client. Importing a Prisma enum there with `import type` is fine.
- In `server/api/workouts/[id].get.ts` and `server/api/workouts/active.get.ts`, the explicit callback parameter annotations in the skipped-exercise and swap-overlay mappings are a local style. Do not ask to remove only the newer ones.

### Prisma setup

- `server/utils/prisma.ts` uses `const globalForPrisma = globalThis as unknown as { prisma: ... }`, the pattern from Prisma's Nuxt guide. Do not suggest `declare const globalThis`, which trips Biome `noShadowRestrictedNames`.
- Prisma v6 generates the client into `app/generated/prisma`. The `.gitignore` entry `/app/generated/prisma` is correct.

### Tests

- Unit tests are colocated sibling `*.test.ts` files. There are no `__tests__/` directories, `*.spec.ts`, or `*.test.tsx` files, and none should be suggested.

## Design decisions: do not flag

### Workouts

- `PATCH /api/workouts/[id]/sets/[setId]` builds its update with a spread. An empty body giving `data: {}` is an intended no-op. No guard is wanted.
- `POST /api/workouts` accepts retroactive sessions at any valid week/day, including positions ahead of the program's current one. This supports backfilling. Week/day existence is the only check needed.
- `CompletedSet` already has the DB check constraint `CompletedSet_one_discriminator`, which enforces exactly one of `exerciseSetId`, `programExerciseId`, or `adhocExerciseName`. Do not report it as missing.

### Rate limiting order

- `rateLimitByKey` runs before visibility and existence checks on purpose, so throttled requests never reach the database. This applies to `server/api/posts/[id]/reactions/[emoji].put.ts`, `server/api/following/index.post.ts`, and `POST /api/reports`. Do not suggest moving the lookup first to prefer 404 over 429.
- `POST /api/reports`: a `userId` equal to the reporter's ID returns 400 before rate limiting. Own-post detection needs a post read, so it happens after `rateLimitByKey`, `requireVisiblePost`, and the snapshot read. Repeat reports count toward the 20-per-hour limit and return 429 once it is exceeded, not the usual duplicate 200.

### Frontend

- In `app/pages/home.vue`, `/api/user-programs/active` returns 404 when there is no active program. `isActiveProgramFetchError` filters out 404 on purpose and treats it as the empty state. Only non-404 failures are errors.

### Comments and docs

- In `server/utils/profile.ts`, `meSelect` is shared by `GET` and `PATCH /api/auth/me`. Its comment describes a response shape, not a single endpoint.
- In `.claude/agents/verify-app.md`, item 2 of the impacted-test workflow is the escalation check and item 3 runs `pnpm vitest related --run`. The wording "did NOT run in step 3" is correct.

### Claude Code settings

- `.claude/settings.json` uses trailing-wildcard Bash permissions (such as `Bash(git push:*)`) on purpose. Safety comes from leaving destructive subcommands off the allow list. Do not ask for per-flag deny rules or a PreToolUse hook.
- Both `Bash(bash .claude/scripts/*)` and `Bash(bash **/.claude/scripts/*)` are needed, because `*` does not cross directory separators and worktrees use absolute paths.

## Things to check

### Follows and blocks

- `withPairLock` in `server/utils/user-pair.ts` takes `pg_advisory_xact_lock` on the sorted user pair, so "blocked" and "following or requested" can never coexist. Block creation (`POST /api/blocks`), follow creation (`POST /api/following`), and follow-request acceptance (`POST /api/follow-requests/:id/accept`) must hold it across the block check and the write. Unfollowing, declining, removing a follower, and unblocking only delete rows and do not take the lock.

### Reports

- Deleting a reported user cascades to their `Report` rows. In `server/api/reports/index.post.ts`, the winner lookup after a Prisma `P2002` conflict can therefore return null for a user report, the same way it can for a deleted post. Check that both cases are handled.

### Migrations

- Judge constraint-validation advice against the whole transaction. If an earlier `ALTER TABLE` already holds `ACCESS EXCLUSIVE` on the table until commit, adding a `CHECK ... NOT VALID` and validating later in the same transaction does not reduce blocking. Only a separate transaction does.

### Devices

- Before requiring a case-normalization migration or legacy-case matching in `server/api/devices/register.post.ts` or logout, establish whether deployed registration could have produced legacy `DeviceToken` rows. Do not assume it from the previous implementation alone.

### Media

- In `scripts/media/normalize.sh`, 720x720 output does not by itself mean square-pixel playback. Both the fitted branch and the scale-and-crop branch can change the sample aspect ratio, and `vstack` inherits it. Keep the shared square-pixel SAR reset, and check `sample_aspect_ratio` when either filter changes.
