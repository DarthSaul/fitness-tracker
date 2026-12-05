# Spec: workout-shares

Module of [CAPABILITY_MAP.md](CAPABILITY_MAP.md). Shared commands, structure,
style, testing and boundaries are defined there. Builds on `posts`,
`post-photos` and `reactions`, which all edit `Post` and its payload.

## Objective

A post can say that its author finished a workout, as text only:

- "Saul completed a workout from Arm Farm 2" for a program workout,
- "Saul completed a workout" for a standalone (Strength on the Go) workout.

The share **never** exposes the session's sets, weights, notes, week/day or
duration. Only the program's name leaves the server, and the program library
is already public.

## Decisions (approved 2026-10-01)

1. **A share is part of a post, not a new resource.** `POST /api/posts` takes an
   optional session reference. A share can also carry text and photos, and its
   text may be empty, as with photos. It is visible, reacted to, deleted and
   fed exactly like any other post.
2. **Only the author's own `COMPLETED` session.** Another user's session, or one
   that doesn't exist, is `404`, so an id never reveals that a session exists.
   A session that isn't `COMPLETED` is `409`.
3. **Each session can be shared once.** A second share of the same session is
   `409`, which also stops a double tap in the app creating two posts.
4. **The text is snapshotted when the post is created.** The post stores the
   kind (`PROGRAM` / `STANDALONE`) and the program's name at that moment. Two
   things follow:
   - **Deleting the session doesn't damage the post.** A standalone session can
     be deleted even when `COMPLETED`, and that would otherwise leave a
     share-only post empty. The session link is set to null, the share line
     stays, and only the once-per-session guard is lost for that session.
   - **The post's text is stable.** A program renamed later doesn't rewrite old
     posts.
5. **Fixed once posted, like photos.** `PATCH /api/posts/:id` still edits only
   `body`, and a share's text may be emptied.

## Data model

Additive changes to `Post`. Deployed code selects posts explicitly, so it never
reads the new columns.

```prisma
enum WorkoutShareKind {
  PROGRAM
  STANDALONE
}

model Post {
  // …existing fields…
  /// Set when the post shares a workout; with sharedProgramName, the snapshot the text is built from.
  sharedWorkoutKind   WorkoutShareKind?
  /// The program's name when shared (PROGRAM only).
  sharedProgramName   String?
  /// Once-per-session guard; nulled if the session is deleted, the share text stays.
  workoutSessionId    String?   @unique
  standaloneSessionId String?   @unique

  workoutSession    WorkoutSession?           @relation(fields: [workoutSessionId], references: [id], onDelete: SetNull)
  standaloneSession StandaloneWorkoutSession? @relation(fields: [standaloneSessionId], references: [id], onDelete: SetNull)
}
```

The migration adds a `CHECK` so a row can't be half a share:
- **`PROGRAM`:** `sharedProgramName` is set, and `standaloneSessionId` is null.
- **`STANDALONE`:** `sharedProgramName` is null, and `workoutSessionId` is null.
- **Not a share** (`sharedWorkoutKind` null): all three are null.

The session ids may be null in any shared row, because the session was deleted.
Postgres treats NULLs as distinct, so the `@unique` columns allow any number of
posts that don't share a workout.

## Routes

### `POST /api/posts`

- **New input:** `{ body?, photoIds?, workoutSessionId?, standaloneSessionId? }`.
  - At most one of the two session ids may be given; both at once is `400`.
  - These are the ids `GET /api/history` already returns, with its `type`
    telling the app which key to use.
- **Body:** may be empty when there is a share or a photo.
- **Checks, inside the existing transaction:**
  - The session is the caller's own, or `404 'Workout not found'`.
  - Its `status` is `COMPLETED`, or `409 'Workout is not completed'`.
  - It isn't already shared. P2002 on the unique column becomes
    `409 'Workout already shared'`. That covers two concurrent shares too, so
    no lock is needed.
- **Program name:** for a program session, it is read through
  `userProgram → program.name`.

### `PATCH /api/posts/:id`

`allowEmpty` becomes "has photos **or** shares a workout". The session keys
are ignored, the same way `photoIds` is.

## Payload

`Post` gains:

```ts
workout: { programName: string | null } | null
// null: not a share. programName null: a standalone workout.
```

The server sends the structured data, not a sentence. The app composes "<name>
completed a workout[ from <programName>]", so the wording can change or be
localized without an API change. `postSelect` gains the two snapshot columns.
That adds **no queries**: no session or program is read when posts are read.

## Out of scope

- Any session detail: sets, volume, PRs, duration, notes, or week/day.
- Marking a History row as "already shared". The app learns that from the
  `409`, and it could be added later.
- Automatic posts when a workout finishes.
- Sharing someone else's workout.

## Files

- `prisma/schema.prisma` + migration (enum, four columns, CHECK, FKs `SET NULL`)
- `server/utils/posts.ts` (+ test):
  - `postSelect` and `workout` in the payload,
  - `parsePostContent` gains the session ids and the empty-body rule.
- `server/api/posts/index.post.ts` (+ test): validate, snapshot, map P2002 to 409
- `server/api/posts/[id].patch.ts` (+ test): `allowEmpty` includes shares
- `docs/API_CONTRACT_SOCIAL.md`, `CAPABILITY_MAP.md`, `tasks/todo.md`
- **Fixtures:** feed, profile-posts and post GET tests gain `workout: null`.

## Success criteria

- [ ] Sharing an own `COMPLETED` program session, with no text, creates a post
      whose payload has `workout: { programName: 'Arm Farm 2' }`.
- [ ] An own `COMPLETED` standalone session gives `workout: { programName: null }`.
- [ ] A post without a share has `workout: null`.
- [ ] A share can carry text and photos.
- [ ] Another user's session, or a missing one, is `404`. An `IN_PROGRESS` or
      `EDITING` session is `409`. Both ids at once is `400`.
- [ ] Sharing the same session twice, including concurrently, is `409`, with no
      500 and no second post.
- [ ] Deleting the shared standalone session leaves the post and its share text
      unchanged.
- [ ] Renaming the program later doesn't change the post.
- [ ] No route returns any session field other than the program name.
      Reading posts makes no extra queries.
- [ ] `PATCH` can empty a share's text, and still can't empty a plain text post.
- [ ] Deleting the account removes the posts through the existing cascade.

## Amendment: collection name (2026-11-30)

Standalone workouts now belong to a collection
(`docs/API_CONTRACT_STANDALONE_COLLECTIONS.md`), and "Strength on the Go" is
data rather than a string the clients hardcode. A standalone share snapshots
its collection's name the same way a program share snapshots the program's.

- **Column:** `Post.sharedCollectionName String?`, set from
  `session → standaloneWorkout → collection.name` in the same read that
  checks ownership and status. No extra query; reading posts still reads no
  session.
- **Payload:** `workout: { programName, collectionName }`. A program share has
  only `programName`; a standalone share only `collectionName`. Additive:
  older apps ignore it.
- **Backfill:** existing STANDALONE shares get "Strength on the Go", the only
  collection that existed.
- **CHECK:** the collection name belongs only to STANDALONE shares. It is
  **not yet required** for them, because production's previous deploy creates
  STANDALONE shares without it (expand/contract). Such a share reads as
  `collectionName: null`, and apps fall back to "completed a workout".
- **Contract step: dropped** (see the custom-workouts amendment below). A
  STANDALONE share of a custom workout legitimately has no collection name,
  and the post can't tell which kind it came from, so the column stays
  optional.
- **Rejected alternative:** reusing `sharedProgramName`. It breaks the
  existing CHECK, and released apps would start rendering "completed a workout
  from Strength on the Go" with no app update.

## Amendment: custom workouts (2026-12-01)

Users can now build their own standalone workouts
(`docs/API_CONTRACT_CUSTOM_WORKOUTS.md`). Sharing a session of one works like
any standalone share, with one difference: **nothing is named**.

- **Snapshot:** `sharedCollectionName` is `null`, because a custom workout is
  in no collection. The post reads "<author> completed a workout", the
  wording standalone shares had before collections.
- **The workout's own name is never shared.** It is the user's own workout
  data, written by them, and this spec only lets the program library's and
  collections' public names leave the server (ADR 001). Showing it would need
  a further amendment.
- **Nothing else changes:** still only the author's own `COMPLETED` session,
  once, text only. Archiving or editing the workout later doesn't touch the
  post.
- **Consequence:** the planned contract step that would require
  `sharedCollectionName` on every STANDALONE share is dropped; the CHECK
  stays as the collection-name amendment left it.
- **The collection-name backfill runs once more, then never again.** A custom
  workout's share and a pre-collections curated share both have
  `sharedCollectionName` null, and once the session is deleted (the link is
  set to null) nothing on the post tells them apart. So the backfill's re-run
  is the last statement of `20261201120000_custom_standalone_workouts`, which
  is applied before any custom workout can exist and after the collections
  deploy (which always records the name) is live. Do not run it again: it
  would label custom-workout shares "Strength on the Go". If a curated share
  ever does need repairing, bound the `UPDATE` by creation time
  (`"createdAt" < '2026-12-01 04:15:24'`, the collections deploy in UTC; a
  null name before then can only be "Strength on the Go"), never by a join to
  the session, which may be gone. Should a later
  change need to tell the two apart, add a snapshot column (for example the
  workout's `origin`) when the share is created, never infer it.

## Amendment: core finisher (2026-12-05)

A program session can carry a core finisher, a timed circuit
(`docs/API_CONTRACT_CORE_STRENGTH.md`). Usually it's copied from a curated
Core Strength workout. A program share now names the finisher next to the
program.

- **Column:** `Post.sharedCoreName String?`. It is set when the share is
  created, from `session → coreWorkout`, in the same read that checks
  ownership and status.
  - If the circuit was finished (`completedAt` set), it holds the source's
    name when the source is curated, e.g. "6-Min Core: Classic". A circuit
    built by hand gets the fixed label `"Core"`.
  - Otherwise it is `null`. That covers no circuit, an unfinished one, and
    every STANDALONE share.
- **Payload:** `workout: { programName, collectionName, coreName }`. This is
  additive, so older apps ignore it. Render it as "<program> + <coreName>".
- **Privacy (ADR 001):** only a curated workout's public name, or a fixed
  label, leaves the server. The share never includes intervals, timings or
  exercises. Interval workouts are curated-only (raw CHECK), but the share
  checks `origin = CURATED` anyway, so a user's own workout name can never
  cross into the feed.
- **A snapshot, like the others:** finishing, changing or removing the core
  circuit after posting doesn't change the post. A share made before the
  finisher was finished has no `coreName`.
