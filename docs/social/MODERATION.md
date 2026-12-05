# Moderation runbook

How reports reach a moderator and how to act on them. Background: [SPEC-reports.md](SPEC-reports.md).
There is no moderation UI yet. Alerts arrive through Sentry, you review in the
Supabase SQL editor, and you remove posts and accounts through two admin-only
API routes (§ 3).

**Why it matters:** App Store Guideline 1.2 expects objectionable content to be
acted on promptly, within 24 hours. A report nobody sees doesn't meet that.

## 0. Terms of Use

Guideline 1.2 also expects users to agree, before they can post, to terms that
have no tolerance for objectionable content or abusive users. The terms are the
public page [`/terms`](../../app/pages/terms.vue). They promise what this
runbook delivers: reports reviewed within 24 hours, violating content removed,
and the account that posted it removable (§ 3).

**The version.** `TERMS_VERSION` in `shared/utils/terms.ts` is an ISO date
(`2026-12-03`), and it is the only place the version is defined. The page shows
it as "Last updated", and `User.termsVersion` / `User.termsAcceptedAt` record
which version each user accepted and when. Both columns stay null until the
user accepts.

**The flow** (client contract: [`API_CONTRACT_TERMS_OF_USE.md`](../API_CONTRACT_TERMS_OF_USE.md)):

1. The client reads `terms` on `GET /api/auth/me`:
   `{ currentVersion, acceptedVersion, acceptedAt, accepted }`.
2. If `accepted` is false, it shows the terms and calls
   `POST /api/terms/accept` with `{ version: currentVersion }`. Sending a
   version that is no longer current returns `409 terms_version_outdated`.
3. **The app is the gate today.** The iOS app doesn't let a user post, add a
   photo or set a bio until `terms.accepted` is true.
4. **The server can enforce it too, but doesn't yet.** With
   `NUXT_TERMS_ENFORCED=true`, these routes return `403` with
   `data: { code: 'terms_not_accepted', currentVersion }` until the user
   accepts:
   - `POST /api/posts`
   - `POST /api/post-photos`
   - `PATCH /api/auth/me` when it sets a non-empty `bio`

   It's off because released builds without the acceptance screen would lose
   posting outright, and every refused attempt would reach Sentry (403s are
   not filtered). Turn it on once those builds are no longer in use:
   - set `NUXT_TERMS_ENFORCED=true` on Vercel and redeploy;
   - check the 403 rate in Sentry for `terms_not_accepted` afterwards.

   Until then, a user on an old build, or a client that skips the screen, can
   post without accepting.
5. Reading the feed, posts and profiles stays open. So do reacting, following,
   **reporting and blocking**, and clearing a bio. A user who hasn't accepted
   the terms can still protect themselves and remove their own content.

Existing users have no acceptance recorded, so they are asked on their next
post. The guard is `assertTermsAccepted` (`server/utils/terms.ts`), which does
nothing, not even a database read, while enforcement is off.

**Changing the terms.** Edit `app/pages/terms.vue` and, if the change affects
what users agree to, bump `TERMS_VERSION` to the date in the same PR. Every
user is then asked to accept again before their next post (by the app, and by
the server once it enforces). Don't bump it for a
typo fix.

**Who has accepted:**

```sql
select "termsVersion", count(*) from "User" group by 1 order by 1 nulls first;
```

## 1. Get alerted (one-time setup)

Each new report sends a Sentry message, `social.report`, at level `warning`.
Each report has its own fingerprint, so **every report is a new Sentry issue**.
The alert carries only these tags, never the reported text or the details:
- `report.id`
- `report.target` (`post` or `user`)
- `report.reason`

To get an email for each report, in Sentry:

1. **Project:** `dr-dumbbell-nuxt`. Reports are raised on the server; the iOS
   project only receives the app's own errors.
2. **Alerts → Create Alert → Issues.**
3. **Environment:** `production`.
4. **When:** "A new issue is created".
5. **If:** under **Filter by event attributes**, choose **Event attribute**:
   `message`, **equals**, `social.report`. This keeps the rule from firing on
   ordinary errors.
   - **Alternative:** if that doesn't match, use **Tagged event** in the same
     category: `report.id`, **is set**. Only report alerts carry that tag.
   - **Not needed:** filters from the issue-attribute or frequency categories.
6. **Then:** send a notification by email to you, or to whoever moderates.
7. **Action interval:** "Get notified on every trigger". The interval only
   limits repeat alerts for the same issue, and each report is a new issue, so
   any value behaves the same.
8. Name it "Social report" and save.

To test the rule, report something from a test account and check that the
email arrives.

Each report is also logged as a `social.report` line in the Vercel logs, with
`reportId`, `target` and `reason`.

## 2. Review

Open reports, oldest first, newest-alerted last. This query uses the
`(resolvedAt, createdAt)` index:

```sql
select r.id, r."createdAt", r.reason, r.details,
       case when r."isPostReport" then 'post' else 'user' end as target,
       r."postId",            -- null if the post has since been deleted
       u.name as reported_user, r."reportedUserId",
       r.snapshot             -- what was reported, as it was then
from "Report" r
join "User" u on u.id = r."reportedUserId"
where r."resolvedAt" is null
order by r."createdAt";
```

One report, starting from the `report.id` in the alert:

```sql
select * from "Report" where id = '<report id>';
```

Everything reported about one person, to spot a pattern:

```sql
select id, "createdAt", reason, "isPostReport", "resolvedAt", resolution
from "Report" where "reportedUserId" = '<user id>' order by "createdAt" desc;
```

## 3. Act

Removals go through two admin-only API routes. Don't remove posts or accounts
in SQL: a SQL delete skips the Storage files and the Supabase Auth user, which
only the API cleans up.

| To remove | Call | What it does |
|---|---|---|
| One post | `DELETE /api/admin/posts/<post id>?reportId=<report id>` | Deletes the post, its reactions, photo rows and notifications, and resolves **every** open report of that post, in one transaction. Then removes the photo files, best-effort (see below). Leaves the author's account alone. |
| A whole account | `DELETE /api/admin/users/<user id>?reportId=<report id>` | Runs the same cleanup as the user's own `DELETE /api/auth/me`: the Supabase Auth user, feedback screenshots and post photos in Storage, then the `User` row. The row's cascade takes their posts, reactions, follows, blocks, device and refresh tokens, notifications and every report made by or about them. |

Both routes:

- **need `reportId`**, the report the removal answers. For a post, it must be a
  report of that post. For an account, it must be about that user; a report of
  one of their posts also counts. If the only report has gone (for example, the
  reporter deleted their account), report the post or user yourself from the
  app and use that report's id.
- take an optional **`note`** (up to 500 characters, URL-encoded). For a post,
  it becomes the reports' `resolution`, as `Removed post: <note>`. The note is
  copied into the log and Sentry records below, so **write why, not what**: a
  category such as "spam" or "harassment in replies", never the reported text
  or anything quoted from it.
- **log the removal** as a `moderation.removal` line in the Vercel logs, and as
  a `moderation.removal` event in Sentry (level `info`). All the Sentry events
  group into one issue, which works as a ledger. Each record has the action,
  your user id, the removed user and post, the report id and reason,
  `closedReportIds` (every open report it closed) and your note. The route
  never adds the reported content; only your note can carry text. **An account
  removal deletes the open reports about that account, and those it filed.
  This record is the only trace of them;** a report the removed user filed
  against someone else is gone, so review those before removing the account.
  The list is taken just before the deletion starts, so a report filed in the
  moments between can be deleted with the account without being listed.
- return what they did, e.g.
  `{ "removed": "post", "postId", "authorId", "reportId", "closedReportIds" }`.
- answer `403` unless you're an admin (below), `404` if the report, post or
  user is gone, and `400` if the report is about something else.

### Admin access (one-time setup)

1. Find your user id:
   `select id from "User" where email = '<your sign-in email>';`
2. In Vercel, set `NUXT_ADMIN_USER_IDS` to it on **Production**. Separate
   several ids with commas. Then redeploy.
3. If it's unset or empty, nobody is an admin, and every admin route returns
   `403`. A listed id whose account no longer exists gets `403` too. A non-admin's `403` reaches Sentry on purpose.

### Calling the routes

Sign in to the web app as an admin, open the browser's developer console on
that tab, and run:

```js
// Remove one post
await fetch('/api/admin/posts/<post id>?reportId=<report id>&note=' + encodeURIComponent('spam'), { method: 'DELETE' }).then(r => r.json())

// Remove an account
await fetch('/api/admin/users/<user id>?reportId=<report id>&note=' + encodeURIComponent('harassment'), { method: 'DELETE' }).then(r => r.json())
```

The session cookie authenticates the request. A native access token as
`Authorization: Bearer …` works too.

**If a post removal leaves photo files behind:** the request returns `200` once
the database transaction commits, even if removing the files from Storage then
fails. The failure is logged as a `post_photos.orphaned` line in the Vercel
logs, with the object paths in `paths`. Delete those objects from the private
`post-photos` bucket in the Supabase dashboard (Storage → `post-photos`).

**If an account removal returns `500`,** retry it. It works in order: the
Supabase Auth user, then feedback screenshots and post photos in Storage, then
the `User` row. A failure at the first step leaves everything in place. A later
failure can leave the Auth user, screenshots or photos already deleted while
the account row remains. A retry picks up from there and finishes the removal.
Storage removals are best-effort, too, and each bucket logs its own failure:

- **Post photos:** a `post_photos.orphaned` line, with the paths in `paths`.
  Delete them from the `post-photos` bucket, as above.
- **Feedback screenshots:** a "Feedback screenshot removal failed" line, with
  the paths in `screenshotPaths`. Delete them from the `feedback-screenshots`
  bucket (Storage → `feedback-screenshots`).

**What an ejected user sees:** their refresh tokens are deleted, so the iOS app
signs them out within 15 minutes, when the access token expires. A web session
cookie stays valid until it expires, up to 30 days, because the auth guard
doesn't check that the user still exists. The cookie keeps passing the guard;
whether a request then fails depends on the route, since most look up the
account or its data, which are gone. Removal doesn't revoke web sessions;
whether it should is an open design question.

**Removing an admin:** `requireAdmin` needs the caller's id in
`NUXT_ADMIN_USER_IDS` *and* their account to still exist, so removing an
admin's account ends their admin access at once, even while their cookie
lasts. To revoke admin access without removing the account, take the id out
of `NUXT_ADMIN_USER_IDS` on Vercel and redeploy.

**Coming back:** nothing stops a removed user signing up again with the same
Apple, Google or email account. There's no ban list yet. If they come back,
remove the new account the same way.

**Nothing to do?** Resolve the report in SQL (below).

## 4. Resolve

A post removal resolves its reports itself. An account removal deletes them.
Resolve by hand only when you take no action, or when the action was taken
outside these routes:

```sql
update "Report"
set "resolvedAt" = now(), resolution = 'Removed post: spam'   -- or 'No action: not a violation'
where id = '<report id>';
```

Then resolve the matching Sentry issue, so open issues mirror open reports.

**Retention:** a report is deleted automatically when the reporter's account
or the reported user's account is deleted, including by
`DELETE /api/admin/users/:id`. The `moderation.removal` record is kept.
Deleting only the post keeps the report and its snapshot.

## 5. App Review notes

App Review often asks how reports are handled (Guideline 1.2). Paste this into
**App Store Connect → the version → App Review Information → Notes**, and keep
it in step with this runbook:

> **User-generated content (Guideline 1.2).** Users must accept our Terms of
> Use (https://drdumbbell.app/terms) before posting; the terms have no
> tolerance for objectionable content or abusive users. The menu on any
> other user's post or profile offers "Report post…" / "Report <name>…" and
> "Block <name>". Blocking hides that user's content from the blocker
> immediately.
> Every report alerts our moderator by email, and reports are reviewed within
> 24 hours. A moderator removes the offending post, or removes the offending
> user's account entirely (their posts, photos, sign-in and all other data),
> through admin-only server endpoints; each removal is logged against the
> report it resolves. Our moderation process is documented in
> docs/social/MODERATION.md in our server repository.

The menu labels come from `PostCardView.swift` and `ProfileView.swift` in the
iOS app. Check them against the shipping build before pasting.

