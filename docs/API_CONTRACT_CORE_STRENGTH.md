# API contract: Core Strength (interval workouts and core finishers)

Core Strength workouts are short, curated, timed core circuits, for example
"6-Min Core: Classic" at 0:45 work and 0:15 rest. A user can use them in two
ways:

1. **On their own**: "I have 10 minutes on the turf, then I'm showering." Run
   it like any on-demand workout: start a session, run the timer, complete.
2. **As a finisher**: at the end of a program workout, from the "Add core" row
   above "Complete Workout". The circuit is copied into that session's core
   workout, and the feed share names both.

Rules for every route:

- Every route needs auth (Bearer or session).
- Another user's session or workout is `404`.
- Everything here is additive. Released builds keep working unchanged and
  never see the Core Strength collection, because they only call
  `GET /api/standalone-workouts` bare, which returns only Strength on the Go.

## Interval workouts

An **interval workout** is a curated standalone workout with these two
fields set:

```jsonc
{
  "intervalTimeSeconds": 45,   // work, 1–3600; null on every other workout
  "intervalRestSeconds": 15    // rest after each interval, 0–3600; null on every other workout
}
```

- The two fields are both set or both `null`.
- Only curated workouts have them (raw CHECK `StandaloneWorkout_interval`).
- Every Core Strength workout is an interval workout.

The two fields appear on every standalone workout the API returns:

- `GET /api/catalog`
- `GET /api/standalone-workouts` and `GET /api/standalone-workouts/:id`
- the `workout` of `GET /api/standalone-workout-sessions/:id`
- each session's `standaloneWorkout` in `GET /api/standalone-workout-sessions/active`

**Shape.** The template has one group. Each exercise entry in the group is
**one work interval**, in order:

- An exercise may repeat. A "x2" workout lists its five moves twice, giving 10
  intervals.
- Each entry has one set with `reps: null`. Ignore the sets: the work is timed.
- Total duration = intervals × (time + rest). A 6-interval circuit at 45/15
  is 6:00.

Every interval is a core exercise (`GET /api/exercises/core`), so the
circuit's timer can show the same names and media as the hand-built core
workout.

## Listing them

```http
GET /api/catalog?collection=core-strength
```

This returns 6 workouts, all with `category: "Core"`, sorted by `order`:

| slug | name | intervals |
|---|---|---|
| `5-min-core-floor` | 5-Min Core: Floor | 5 |
| `5-min-core-planks` | 5-Min Core: Planks | 5 |
| `6-min-core-classic` | 6-Min Core: Classic | 6 |
| `6-min-core-burner` | 6-Min Core: Burner | 6 |
| `10-min-core-floor-x2` | 10-Min Core: Floor x2 | 10 |
| `10-min-core-mixed-x2` | 10-Min Core: Mixed x2 | 10 |

- Title each workout by `name`.
- Use `slug` for deep links. Slugs are write-once.
- More circuits may be added; don't hardcode the list.
- `GET /api/standalone-collections` lists the collection as `core-strength`,
  "Core Strength".

## On its own

Use the existing standalone session routes. Nothing new is needed:

1. `POST /api/standalone-workout-sessions { "standaloneWorkoutId": "<id>" }`
   starts a session (`201`).
2. Run the interval timer on the client. The iOS `CoreTimerView` already does
   this for a hand-built core workout.
3. `PATCH /api/standalone-workout-sessions/:id/complete` finishes it. **No sets
   need logging**: a curated session can complete with none.

The session then behaves like any on-demand session:

- It appears in history.
- It can be rated.
- It counts toward the weekly goal and the profile's completed count.
- It can be scheduled.
- It can be shared. The share reads `collectionName: "Core Strength"`.

## As a finisher on a program workout

```http
PUT /api/workouts/{workoutSessionId}/core-workout
Content-Type: application/json

{ "standaloneWorkoutId": "<id of an interval workout>" }
```

The server copies the workout's timing and intervals, in order, into the
session's core workout. The result is exactly as if the client had sent
`{ timeSeconds, restSeconds, exerciseIds }`. Everything else behaves as
before:

- the response shape
- replacing any existing plan
- resetting `completedAt` on an in-progress session only
- `PATCH …/core-workout/complete`
- `DELETE …/core-workout`

The plan is a **copy**: editing or removing the source later never changes
it. A hand-built body (`{ timeSeconds, restSeconds, exerciseIds }`) still
works and clears the source.

Every core workout (from the PUT, the complete PATCH, and the `coreWorkout`
embedded in `GET /api/workouts/:id` and `/api/workouts/active`) now also
carries:

```jsonc
{
  "sourceStandaloneWorkoutId": "cmx…",   // null when built by hand
  "sourceStandaloneWorkout": { "id": "cmx…", "slug": "6-min-core-classic", "name": "6-Min Core: Classic" } // or null
}
```

Errors:

| Status | When |
|---|---|
| `400` | `standaloneWorkoutId` is blank or not a string |
| `400` | Both forms are sent at once: `Send either standaloneWorkoutId or timeSeconds, restSeconds and exerciseIds, not both` |
| `400` | The workout isn't an interval workout: `Not an interval workout` |
| `404` | The session isn't the caller's (`Not Found`), or the workout doesn't exist or isn't usable by the caller (`Workout not found`) |

### iOS: the "Add core" row

Offer a **Core Strength circuit** next to the existing build-your-own flow:

- Show `GET /api/catalog?collection=core-strength` as a picker, with each
  circuit's name and its duration (intervals × (time + rest)).
- Picking one sends the PUT above.
- `CoreView` can then show the saved plan as it does today, titled by
  `sourceStandaloneWorkout.name`, and run it with the same timer.

## In the feed share

A program share whose core workout was **finished** before the post was
created names it as well:

```jsonc
"workout": { "programName": "Brick House", "collectionName": null, "coreName": "6-Min Core: Classic" }
```

- `coreName` is a curated circuit's name, or `"Core"` for a circuit built by
  hand.
- It is `null` when there was no finisher, it wasn't finished, or the share is
  a standalone one.
- It's a snapshot, so later changes don't affect the post.
- Render it as "completed Brick House + 6-Min Core: Classic".
- Spec: `docs/social/SPEC-workout-shares.md` § Amendment: core finisher.

## Web

The web client has no interval timer yet. Its On Demand page hides interval
workouts, and it has no core UI (CLAUDE.md Roadmap).
