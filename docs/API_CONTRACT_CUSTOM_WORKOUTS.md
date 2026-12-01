# API contract: custom workouts ("My Workouts")

Users can build their own standalone workouts from the exercise catalog. A
custom workout is an ordinary `StandaloneWorkout`, so starting, logging,
completing, history, analytics and scheduling use the existing standalone
routes unchanged, with the same ids.

| | Curated | Custom |
|---|---|---|
| `origin` | `CURATED` | `USER` (`AI` is reserved for later) |
| Who can see it | everyone | its owner only; anyone else gets `404` |
| `collection`, `category`, `order` | set | `null` |
| `name` | may be `null` | always set |
| Listed by | `GET /api/standalone-workouts` | `GET /api/standalone-workouts/mine` |

Out of scope for now: building a workout while logging it, AI generation, and
sharing a workout template with other users.

## The rule

A workout id is usable (fetch, start, schedule) when the workout is curated,
or is the caller's own and not archived. Anything else is **`404`, never
`403`**, so an id never reveals that another user's workout exists.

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
`order` and `collection` are `null`; label it by `name`.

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
