# API contract: custom workouts ("My Workouts")

Users can build their own standalone workouts from the exercise catalog. A
custom workout is an ordinary `StandaloneWorkout`, so starting, logging,
completing, history, analytics and scheduling use the existing standalone
routes unchanged, with the same ids.

| | Curated | Custom |
|---|---|---|
| `origin` | `CURATED` | `USER` (`AI` is reserved for later) |
| Who can see it | everyone | its owner only; anyone else gets `404` |
| `category`, `order` | set | `null` |
| `collection` | set, or `null` for a workout in no collection | `null` |
| `name` | always set | always set |
| `slug` | always set | `null` |
| Listed by | `GET /api/catalog` (all) or `GET /api/standalone-workouts` (one collection) | `GET /api/standalone-workouts/mine` |

A workout can also be built while logging it: see [Freestyle](#freestyle).
Out of scope for now: AI generation, and sharing a workout template with
other users.

## The rule

A workout id is usable (fetch, start, schedule) when the workout is curated,
or is the caller's own, not archived and not a freestyle draft. Anything else
is **`404`, never `403`**, so an id never reveals that another user's workout
exists.

## `GET /api/standalone-workouts/mine`

The caller's unarchived custom workouts, most recently changed first.

```json
[
  {
    "id": "cm…",
    "origin": "USER",
    "name": "Push Day",
    "description": null,
    "createdAt": "2026-12-01T10:00:00.000Z",
    "updatedAt": "2026-12-01T10:05:00.000Z",
    "_count": { "groups": 3 }
  }
]
```

## `GET /api/standalone-workouts/:id`

Unchanged shape. It also returns the caller's own custom workouts, with
`collection`, `category` and `order` `null` and `ownerId`, `origin`,
`archivedAt` and `updatedAt` present. Another user's workout, or the caller's
archived one, is `404`.

## `POST /api/standalone-workouts`: create

```jsonc
{
  "name": "Push Day",                 // required, 1–100 characters after trimming
  "description": "Chest and triceps", // optional, ≤ 500; blank = null
  "groups": [                         // 1–20, in display order
    {
      "type": "STANDARD",             // optional: STANDARD (default) | SUPERSET
      "label": null,                  // optional, ≤ 50
      "restSeconds": 90,              // optional, whole number 0–600
      "exercises": [                  // 1–10, in order
        {
          "exerciseId": "cm…",        // from GET /api/exercises
          "sets": [                   // 1–20, in order
            {
              "reps": 10,             // optional, whole number 1–1000
              "weight": 40,           // optional, 0–2000
              "rpe": 8,               // optional, 0–10
              "effortTarget": "RPE 8",// optional, ≤ 50
              "notes": null           // optional, ≤ 500
            }
          ]
        }
      ]
    }
  ]
}
```

- Don't send `order` or `setNumber`: they come from array position (1-based).
- Every set field is optional, so `{}` is a valid set.
- `exerciseId` must be a catalog exercise that `GET /api/exercises` offers.
  Core exercises are not, and are rejected.
- `201` with the created workout, in the `GET /api/standalone-workouts/:id`
  shape. The whole workout is written in one transaction.

## `PUT /api/standalone-workouts/:id`: replace

Same body and limits as create. It replaces the whole workout.

**Always use the id in the response.** Logged history is never rewritten, so:

| The workout has… | Then |
|---|---|
| no sessions | It is replaced in place and keeps its id. |
| any session (completed) | The old version is **archived**, untouched, and a new workout is created with a **new id**. The caller's scheduled dates from today (in their timezone) onward move to the new id. Earlier dates and every session stay on the old version. |
| a session in progress | `409`. Finish or delete the session first. |

`200` with the current version, in the `GET /api/standalone-workouts/:id` shape.

## `DELETE /api/standalone-workouts/:id`

| The workout has… | Then | Response |
|---|---|---|
| no sessions | Deleted, with its scheduled dates. | `{ "success": true, "archived": false }` |
| any session (completed) | **Archived**: gone from My Workouts and can't be started, scheduled or edited, but its history is intact. Scheduled dates from today onward are removed. | `{ "success": true, "archived": true }` |
| a session in progress | `409` | |

## Archived workouts

An archived workout can't be fetched by id, started, scheduled, edited or
deleted (`404`). It stays fully readable through the caller's sessions:
`GET /api/standalone-workout-sessions/:id` embeds the template exactly as it
was logged, and history lists keep showing its name. A "do this again" from
history should send the user to My Workouts, since the archived version is
not startable.

## Errors

| Status | When |
|---|---|
| `400` | Invalid body. `data.field` names the path, e.g. `"groups[1].exercises[0].sets[2].reps"`. An unknown or core `exerciseId`: `data.invalid` lists the ids. |
| `404` | Not the caller's own unarchived custom workout (PUT/DELETE), or not usable (GET/start/schedule). |
| `409` | PUT/DELETE while a session is in progress; or create when the caller already has 100 unarchived custom workouts. |

## Where custom workouts appear

The embeds below now carry `origin`. For a custom workout, `category`,
`order` and `collection` are `null`. Label every workout by `name`, custom
or curated. A curated workout may also have `collection: null`
(`API_CONTRACT_ON_DEMAND_CATALOG.md`), so `collection` doesn't tell the two
apart: `origin` does.

| Route | Field |
|---|---|
| `GET /api/standalone-workout-sessions/:id` | `workout` (full row) |
| `GET /api/standalone-workout-sessions/active` | `sessions[].standaloneWorkout` |
| `GET /api/standalone-workout-sessions/history` | `sessions[].standaloneWorkout` |
| `GET /api/history` | `sessions[].standaloneWorkout` on `STANDALONE` rows |
| `GET /api/scheduled-workouts` (no `userProgramId`) | `scheduledWorkouts[].standaloneWorkout` |
| `GET /api/analytics/exercises/:exerciseId` | `workoutLabel` is the workout's name |

Released app builds can't create custom workouts, so they never meet these
`null`s. New builds must decode `category`, `order` and `collection` as
optional.

## Sharing

A post sharing a custom workout's session carries
`workout: { programName: null, collectionName: null }`; render "<author>
completed a workout". The workout's name is never shared
(`docs/social/SPEC-workout-shares.md`, custom-workouts amendment).

## Freestyle

A freestyle session starts empty. The user adds exercises as they train, then
chooses whether to keep the result in My Workouts. It is an ordinary
standalone session on a custom workout (`origin: USER`) that is still a
**draft** (`isDraft: true`). Logging, editing logged sets, history and
analytics work exactly as for any other standalone session.

| | Draft (in progress) | Kept (`keep: true`) | Discarded (`keep: false`) |
|---|---|---|---|
| `workout.isDraft` | `true` | `false` | `true` |
| `workout.archivedAt` | `null` | `null` | set |
| In My Workouts | no | yes | no |
| Can be fetched by id, started, scheduled, PUT or DELETEd | no (`404`) | yes, like any custom workout | no (`404`) |
| Readable through the session | yes | yes | yes |

A draft has exactly one session, and is changed only through the routes
below. One freestyle session at a time per user.

### Lifecycle

1. `POST /api/standalone-workout-sessions/freestyle`: start.
2. `POST …/:id/exercises`: add an exercise. Repeat as needed.
3. `POST …/:id/sets` with `standaloneWorkoutSetId`: log a set. This is the
   existing logging route. A log sent while the session is being finished
   either makes it into the kept workout or gets `409`. It is never
   accepted and then left out.
4. `POST …/:id/exercises/:standaloneWorkoutExerciseId/sets`: add another set
   to an exercise.
5. `PATCH …/:id/complete` with `{ "keep": true | false }`: finish.

To abandon instead, `DELETE /api/standalone-workout-sessions/:id`. It deletes
the session, the draft and everything logged.

The four building routes have the same rules: adding an exercise, adding a
set, removing an exercise and removing a set.

- The session must be the caller's (`404` otherwise).
- It must be `IN_PROGRESS` and on a draft (`409` otherwise).
- Each returns the session detail: the
  `GET /api/standalone-workout-sessions/:id` shape, `{ session, workout }`.
  Use it to redraw the screen.

Start, finish and abandon have their own rules and responses, described
below.

### `POST /api/standalone-workout-sessions/freestyle`: start

```jsonc
{ "name": "Hotel gym" }   // optional, ≤ 100; absent or blank = "Freestyle · Dec 1, 2026"
```

The default name is dated in the user's stored `timezone` (UTC when unset).

- `201` with `{ session, workout }`. `workout.groups` is `[]`.
- `409` when a freestyle session is already in progress:
  `{ "statusMessage": "A freestyle session is already in progress", "data": { "sessionId": "cm…" } }`.
  Resume that session, or delete it first.

### `POST /api/standalone-workout-sessions/:id/exercises`: add an exercise

```jsonc
{
  "exerciseId": "cm…", // required; a non-core catalog exercise from GET /api/exercises
  "setCount": 3        // optional, whole number 1–20; default 1
}
```

The exercise is appended as a new `STANDARD` group with `setCount` blank
sets (`reps`, `weight` etc. `null`). Each freestyle exercise is its own
group, so `workout.groups[n].exercises` always has exactly one entry.

`201` with `{ session, workout }`. Errors:

- `400` for a bad body (`data.field`), or an unknown or core exercise
  (`data.invalid`).
- `409` once the workout has 20 exercises.

### `POST /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId/sets`: add a set

No body. It appends one blank set. `:standaloneWorkoutExerciseId` is
`workout.groups[].exercises[].id`.

- `201` with `{ session, workout }`.
- `404` if the exercise isn't in this session's workout.
- `409` once the exercise has 20 sets.

### `DELETE /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId`: remove an exercise

It removes the exercise, its sets and **every set logged against them**.
Later exercises move up, so `order` stays 1..n.

`200` with `{ session, workout }`.

### `DELETE /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId/sets/:setId`: remove a set

`:setId` is a template set, `workout.groups[].exercises[].sets[].id`. The
route removes that set and anything logged against it. Later sets move up,
so `setNumber` stays 1..n, while every set keeps its id. To undo a logged
set but keep the set itself, use the existing
`DELETE …/:id/sets/:completedSetId`.

- `200` with `{ session, workout }`.
- `409` for an exercise's last set. Remove the exercise instead.

### `PATCH /api/standalone-workout-sessions/:id/complete`: finish

```jsonc
{
  "keep": true,                          // required for a freestyle session
  "name": "Hotel gym",                   // optional, ≤ 100; renames either way; blank keeps the name
  "completedAt": "2026-12-01T18:00:00Z"  // optional, as before
}
```

- `keep: true`: the workout leaves draft and joins My Workouts with the same
  id (`session.standaloneWorkoutId`). Each logged set's `reps` and `weight`
  become that set's prescription. Values a custom workout can't hold (0 reps,
  over 1000 reps, over 2000 weight) become `null`. Sets that were never
  logged stay blank.
- `keep: false`: the workout is archived. History and the session are kept.

Response as before: `200 { session }`. Errors:

- `400` if `keep` is missing or not a boolean.
- `400` when nothing was logged. Delete the session instead.
- `409` for `keep: true` when the user already has 100 workouts. Retry with
  `keep: false`, or delete one first.
- `409` if the session is already completed.

Other sessions ignore `keep` and `name` entirely, even invalid values, so
released builds are unaffected.

### `DELETE /api/standalone-workout-sessions/:id`: abandon

On a freestyle session whose workout is still a draft (in progress, or
finished with `keep: false`), this deletes the draft as well. A kept
freestyle workout stays in My Workouts and only the session goes. Response
unchanged: `{ "success": true }`.

### Where freestyle sessions appear

They appear wherever standalone sessions do, labelled by `name` like any
custom workout: active, history, `GET /api/history`, analytics, the weekly
goal and `sessionsThisWeek`, and profile stats. A post sharing one carries
no name, as for any custom workout. `GET /api/standalone-workout-sessions/active`
now includes `standaloneWorkout.isDraft`. When it is `true`, resume into the
freestyle builder rather than the fixed-workout screen.
