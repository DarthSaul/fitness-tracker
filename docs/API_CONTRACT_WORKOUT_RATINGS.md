# API contract: workout ratings

The client contract for rating a finished workout: thumbs up or thumbs down,
with an optional comment. The ratings will later feed an AI workout
generator. No such code exists yet.

- Every route needs auth (Bearer or session).
- Every route acts only on the caller's own sessions. Another user's session
  is `404`, the same as one that doesn't exist.
- **Ratings are private.** They appear only in the owner's own session and
  history reads. A rating never appears in a post, the feed, a notification,
  a profile or profile stats ([ADR 001](social/ADR-001-workouts-always-private.md)).
  `server/utils/workout-ratings-privacy.test.ts` enforces this.
- Both session kinds can be rated: program days (`WorkoutSession`) and
  standalone sessions (`StandaloneWorkoutSession`: on-demand catalog, custom
  and freestyle).
- A rating belongs to the **session**, not the workout. Re-doing the same
  workout gives a new session and a separate rating. Editing a custom workout
  archives it and creates a new id (see
  [`API_CONTRACT_CUSTOM_WORKOUTS.md`](API_CONTRACT_CUSTOM_WORKOUTS.md)), and the
  old sessions keep their ratings.

## The rating object

```jsonc
{
  "value": "LIKED",            // "LIKED" | "DISLIKED"
  "comment": "Loved the finisher", // string, 1–500 characters, or null
  "updatedAt": "2026-12-03T18:04:11.000Z"  // when it was last set
}
```

## Rate: `PUT …/rating`

```http
PUT /api/workouts/{workoutSessionId}/rating
PUT /api/standalone-workout-sessions/{standaloneSessionId}/rating
Content-Type: application/json

{ "value": "LIKED", "comment": "Loved the finisher" }
```

| Field | Required | Rules |
|---|---|---|
| `value` | yes | `"LIKED"` or `"DISLIKED"`, uppercase. |
| `comment` | no | String or `null`. Trimmed. At most **500 characters** after trimming, counted as Unicode code points: an emoji counts as one, as Swift's `unicodeScalars.count` does. Absent, `null`, `""` and whitespace-only are all stored as `null`. |

`200`:

```json
{ "rating": { "value": "LIKED", "comment": "Loved the finisher", "updatedAt": "2026-12-03T18:04:11.000Z" } }
```

- **PUT replaces.** It creates the rating or overwrites both fields. Sending
  only `value` clears an earlier comment. To change only the value, send the
  comment again.
- Concurrent PUTs on one session can't fail with a conflict. The last one
  wins.

| Status | When | Body |
|---|---|---|
| `400` | `value` missing or not one of the two; `comment` not a string or over 500 characters; body not a JSON object | `data.field` is `"value"`, `"comment"` or `"body"` |
| `404` | Session doesn't exist, or belongs to another user | |
| `409` | Session status is not `COMPLETED` (`IN_PROGRESS` or `EDITING`) | `statusMessage: "Only a completed workout can be rated"` |

Prompt for a rating after `PATCH …/complete` succeeds. For a freestyle
session that means after `PATCH /api/standalone-workout-sessions/:id/complete
{ keep }`, whichever `keep` the user picked.

## Clear: `DELETE …/rating`

```http
DELETE /api/workouts/{workoutSessionId}/rating
DELETE /api/standalone-workout-sessions/{standaloneSessionId}/rating
```

`200` `{ "rating": null }`

- **Idempotent.** Clearing a session that has no rating also returns `200`.
- **Works in any status**, so a rating can be cleared while the session is
  being edited.
- `404` when the session doesn't exist or belongs to another user.

## Reading ratings

Every read the owner uses for a session now includes `rating`: the object
above, or `null` when the session is unrated. No other field changed.

| Route | Where |
|---|---|
| `GET /api/workouts/:id` | `session.rating` |
| `GET /api/standalone-workout-sessions/:id` | `session.rating`. Also the freestyle exercise and set routes, which return the same `{ session, workout }` shape. |
| `GET /api/history` | `sessions[].rating`, on both `PROGRAM` and `STANDALONE` rows |
| `GET /api/workouts/history` | `sessions[].rating` |
| `GET /api/standalone-workout-sessions/history` | `sessions[].rating` |

Decode `rating` as optional (`Rating?`), so an older server that omits it
still decodes.

## Lifetime

- Deleting the session deletes its rating.
- Deleting the account (`DELETE /api/auth/me`) deletes all its ratings.
- Both happen through database cascades.
- A session that goes back to `EDITING` keeps its rating. Its status doesn't
  change the rating.

## Storage (server)

`WorkoutRating`: `userId`, then exactly one of `workoutSessionId` or
`standaloneSessionId`, each unique and cascading on delete. Also `value`,
`comment`, `createdAt` and `updatedAt`. Database CHECKs enforce three rules:

- exactly one session id is set;
- `comment` is `NULL` or 1–500 characters and not blank;
- RLS is enabled.

There is an index on `(userId, createdAt DESC)`.

`listRatedSessionsForUser(userId, limit)` in `server/utils/workout-ratings.ts`
is the read for the future generator. It has no route. It returns the newest
ratings first (by when they were first given), up to 100. Each result has
the verdict, the comment, the workout's name and origin (`PROGRAM`,
`CURATED`, `USER` or `AI`), and the distinct catalog exercises the user
logged sets for, with swaps applied and ad-hoc sets left out.

**Comments are untrusted input.** They are stored exactly as the user typed
them, apart from trimming. Any code that puts a comment into a model prompt
must mark it off as quoted user data, never as instructions.
