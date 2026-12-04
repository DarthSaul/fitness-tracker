# Moderation runbook

How reports reach a moderator and how to act on them. Background: [SPEC-reports.md](SPEC-reports.md).
There is no moderation UI yet; everything here happens in Sentry and the
Supabase SQL editor.

**Why it matters:** App Store Guideline 1.2 expects objectionable content to be
acted on promptly, within 24 hours. A report nobody sees doesn't meet that.

## 0. Terms of Use

Guideline 1.2 also expects users to agree, before they can post, to terms that
have no tolerance for objectionable content or abusive users. The terms are the
public page [`/terms`](../../app/pages/terms.vue). They promise what this
runbook delivers: reports reviewed within 24 hours, violating content removed,
and the account that posted it removable.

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

- **Remove a post.** Deleting a post by SQL deletes its row, its reactions and
  its photo rows. It does **not** delete the photo files in Storage; only the
  API route does that. So:
  1. Note the photo paths:
     `select "storagePath" from "PostPhoto" where "postId" = '<post id>';`
  2. Run `delete from "Post" where id = '<post id>';`. Reports of the post
     keep their snapshot, and their `postId` becomes null.
  3. Delete those files from the private `post-photos` bucket in the Supabase
     dashboard (Storage → `post-photos`).
- **Remove an account.** Don't delete a `User` row by SQL. That skips deleting
  the Supabase Auth user and their Storage files, which
  `DELETE /api/auth/me` handles. There's no admin route for removing someone
  else's account yet. If you need one, it's a small follow-up.
- **Nothing to do.** Just resolve the report (below).

## 4. Resolve

```sql
update "Report"
set "resolvedAt" = now(), resolution = 'Removed post: spam'   -- or 'No action: not a violation'
where id = '<report id>';
```

Then resolve the matching Sentry issue, so open issues mirror open reports.

**Retention:** a report is deleted automatically when the reporter's account
or the reported user's account is deleted. Deleting only the post keeps the
report and its snapshot.
