# API contract: standalone collections

Standalone ("on demand") workouts are now grouped into **collections**.
"Strength on the Go" is the first one. Until now it existed only as a
hardcoded screen title in the clients; it is now data, so clients can show it
as one entry in an On Demand section beside future collections.

Hierarchy: **collection → category → workout**. `category` (Upper Push, KB
Only, …) is unchanged and is now unique per collection.

All changes are additive. A released iOS build that knows nothing about
collections keeps working unchanged.

## `GET /api/standalone-collections` (new)

Collections in display order.

```json
[
  {
    "id": "…",
    "slug": "strength-on-the-go",
    "name": "Strength on the Go",
    "description": "Single-session workouts you can pick up any day, no program needed.",
    "order": 1,
    "createdAt": "2026-11-30T13:00:00.000Z",
    "workoutCount": 24
  }
]
```

- Address a collection by `slug`, which is stable. `name` and `description`
  are display text and may change.
- `description` may be `null`.
- A collection may have `workoutCount: 0`.

## `GET /api/standalone-workouts`

| Query | Returns |
|---|---|
| none | Only the `strength-on-the-go` collection, **exactly as before** plus `collection` on each row. Released builds call it this way. Never includes custom workouts (`GET /api/standalone-workouts/mine`). |
| `?collection=<slug>` | That collection's workouts. An unknown slug returns `[]`. |
| `?category=<name>` | Unchanged; filters within the chosen (or default) collection. |

Each row gains:

```json
"collection": { "slug": "strength-on-the-go", "name": "Strength on the Go" }
```

A blank or repeated `collection` parameter is `400 'Invalid collection'`,
the same as `category`.

New clients should always pass `collection`: don't rely on the default to
mean "everything", because it never will.

## `collection` on embedded workouts

The same `collection: { slug, name }` object is added wherever a standalone
workout appears:

| Route | Where |
|---|---|
| `GET /api/standalone-workouts/:id` | top level of the workout |
| `GET /api/standalone-workout-sessions/:id` | `workout.collection` |
| `GET /api/standalone-workout-sessions/active` | `sessions[].standaloneWorkout.collection` |
| `GET /api/standalone-workout-sessions/history` | `sessions[].standaloneWorkout.collection` |
| `GET /api/history` | `sessions[].standaloneWorkout.collection` on `STANDALONE` rows |
| `GET /api/scheduled-workouts` (no `userProgramId`) | `scheduledWorkouts[].standaloneWorkout.collection` |

Use `collection.name` for titles, history labels and breadcrumbs instead of
the hardcoded "Strength on the Go".

`collection` is `null` for a user's own custom workout, which belongs to no
collection; use the workout's `name` instead. Those embeds also carry
`origin` (`CURATED` / `USER`). See `API_CONTRACT_CUSTOM_WORKOUTS.md`.

## Workout shares

A post that shares a standalone workout now carries the collection's name:
`workout: { programName: null, collectionName: "Strength on the Go" }`. Render
"completed a workout from <collectionName>"; details in
`API_CONTRACT_SOCIAL.md`, "Sharing a workout".

## Unchanged

- Workout, session and scheduled-workout ids. Every existing workout was
  filed under `strength-on-the-go` in place.
- Starting a session, logging sets, completing, deleting and scheduling.
  They take a workout id, which works for a workout in any collection.
