# API contract: on-demand workout catalog

The **on-demand workout catalog** is every curated standalone workout. A
curated workout now stands on its own: belonging to a collection is
optional. "Strength on the Go" stays one collection among possibly many.

Not to be confused with the **exercise catalog** (`GET /api/exercises`).

All changes are additive. Released builds keep working: see
[Released builds](#released-builds).

## What changed

| | Before | Now |
|---|---|---|
| `name` on a curated workout | always `null`; the app composed `"<category> #<order>"` | **always set**, e.g. `"Arms Only #1"` |
| `slug` | absent | set on every curated workout, e.g. `"arms-only-1"`; `null` on a user's own workout |
| `collection` on a curated workout | always set | `{ slug, name }` **or `null`** |
| `category`, `order` on a curated workout | always set | **unchanged: always set** |
| Listing every curated workout | not possible | `GET /api/catalog` |

## Title a workout from `name`

**Stop composing `"<category> #<order>"`.** Use `name` for every title,
history label, breadcrumb and share sheet, for curated and custom workouts
alike. The 24 existing workouts were named with exactly the string the app
composes today, so nothing visible changes for them, but a new curated
workout's name need not follow that pattern.

`category` and `order` remain for grouping and sorting.

## `GET /api/catalog` (new)

Every curated workout, in a collection or not. Never a user's own workout
(`GET /api/standalone-workouts/mine` lists those).

| Query | Effect |
|---|---|
| none | Everything |
| `?collection=<slug>` | One collection. An unknown slug returns `[]`. |
| `?category=<name>` | One category by name, across every collection |
| `?categorySlug=<slug>` | One category by slug, across every collection. An unknown slug returns `[]`. Prefer it to `category`. |

All combine. A blank or repeated parameter is `400` (`'Invalid collection'`
/ `'Invalid category'` / `'Invalid categorySlug'`).

```json
[
  {
    "id": "cm…",
    "slug": "arms-only-1",
    "name": "Arms Only #1",
    "description": null,
    "category": "Arms Only",
    "order": 1,
    "createdAt": "2026-11-30T13:00:00.000Z",
    "_count": { "groups": 4 },
    "collection": { "slug": "strength-on-the-go", "name": "Strength on the Go" },
    "categoryInfo": { "slug": "arms-only", "name": "Arms Only" }
  },
  {
    "id": "cm…",
    "slug": "mobility-flow-1",
    "name": "Mobility Flow #1",
    "description": "…",
    "category": "Mobility Flow",
    "order": 1,
    "createdAt": "2026-12-03T10:00:00.000Z",
    "_count": { "groups": 3 },
    "collection": null,
    "categoryInfo": { "slug": "mobility-flow", "name": "Mobility Flow" }
  }
]
```

**Order:** by collection display order (as `GET /api/standalone-collections`
lists them), with workouts in no collection last; then category display
order, category name, `order` and `id`. The order is stable, so you can
render it as is: grouping consecutive rows by `categoryInfo.slug` gives the
category sections in display order.

**`slug`** is stable and write-once: use it for deep links and anything you
persist. `name` and `description` are display text and may change.

## Categories: `categoryInfo` (new, catalog only)

Categories are now a lookup with a stable slug and a display order, shared
by every collection. Each `GET /api/catalog` row carries the workout's
category as `categoryInfo: { slug, name }`, beside the `category` string.

- **Key on `categoryInfo.slug`** for anything you persist, filter on or deep
  link to. `name` is display text.
- **`category` is unchanged** and still always set on a curated workout. It
  equals `categoryInfo.name`. Nothing is deprecated yet: it stays until
  every supported build reads `categoryInfo`, and a later contract will
  announce it before it changes.
- **Decode `categoryInfo` as optional.** It is always set on the curated
  workouts that exist today, but the server doesn't yet require it. A row
  without it sorts after its collection's linked rows.
- Only `GET /api/catalog` carries `categoryInfo` for now. Other embeds carry
  the `category` string only. `GET /api/standalone-workouts/:id` also
  returns a raw `categoryId`; ignore it.

## `collection` may be `null` on a curated workout

Every embed that already carries `collection` can now carry `null` for a
**curated** workout, not only a custom one:

| Route | Where |
|---|---|
| `GET /api/catalog` | each row |
| `GET /api/standalone-workouts/:id` | top level |
| `GET /api/standalone-workout-sessions/:id` | `workout.collection` |
| `GET /api/standalone-workout-sessions/active` | `sessions[].standaloneWorkout.collection` |
| `GET /api/standalone-workout-sessions/history` | `sessions[].standaloneWorkout.collection` |
| `GET /api/history` | `sessions[].standaloneWorkout.collection` on `STANDALONE` rows |
| `GET /api/scheduled-workouts` (no `userProgramId`) | `scheduledWorkouts[].standaloneWorkout.collection` |

Decode `collection` as optional everywhere. Tell curated from custom by
`origin`, never by whether `collection` is set.

`category` and `order` are never `null` on a curated workout, in any embed.
They are `null` only on a custom workout (`origin: USER`), as before.

## `GET /api/standalone-workouts`

Unchanged, including its default: with no `collection` it returns only
`strength-on-the-go`. It never returns a workout outside a collection. Each
row gains `slug`. New clients should use `GET /api/catalog` instead.

## Sharing

A share of a curated workout in no collection carries
`workout: { programName: null, collectionName: null }`, the same as a custom
workout's share: render "<author> completed a workout". A share copies only
a program or collection name (ADR 001), never the workout's own name.
Existing posts are unchanged.

## Analytics

`GET /api/analytics/exercises/:exerciseId` labels standalone sessions by
`workoutLabel`, which is the workout's name. For a curated workout that is
now `"Arms Only #1"` rather than `"Arms Only"`.

## Released builds

- **Titles:** released builds use `name` when it is set, so they now show the
  stored name, which for the existing workouts is the same string they
  composed.
- **`collection: null` on a curated workout:** none exists yet. Before the
  first one is added, every supported build must decode `collection` as
  optional in the embeds above. A build that decodes it as required fails on
  the whole response once a user has started or scheduled such a workout
  (from the web or a newer build). The bare `GET /api/standalone-workouts`
  never returns one.
- **`category` / `order`:** still required on every curated workout, so a
  build that decodes them as non-optional is safe.
- **`categoryInfo`, `categorySlug`:** additive. A build that doesn't know
  them ignores the key. The catalog's sort within a collection now follows
  category display order, which for today's categories is the same as the
  alphabetical order it replaced.
