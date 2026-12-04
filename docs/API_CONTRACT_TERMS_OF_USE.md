# API contract: Terms of Use

The client contract for the Terms of Use acceptance screen (iOS v1.2, App
Store Guideline 1.2). Users must accept terms with no tolerance for
objectionable content or abusive users before they can post. The moderation
side, including how to change the terms and turn on server enforcement, is in
[`social/MODERATION.md`](social/MODERATION.md) § 0.

- Both routes need auth (Bearer or session).
- Both act only on the caller.
- The terms themselves are the public page `/terms` (no auth). Show that page,
  or the same text, on the acceptance screen.

## The version

The terms have one current version: an ISO date, such as `"2026-12-03"`. It
is also the page's "Last updated" date.

- **Treat it as an opaque string.** Compare it for equality; don't parse it
  or order it.
- **A new version asks everyone again.** When the terms change in a way that
  affects what users agree to, the version changes, and every user's
  `accepted` becomes `false` until they accept the new one.

## Acceptance state: `GET` / `PATCH /api/auth/me`

The profile response gains one object, `terms`:

```jsonc
"terms": {
  "currentVersion": "2026-12-03",  // the version to show and accept
  "acceptedVersion": null,         // the version the user last accepted, or null
  "acceptedAt": null,              // ISO 8601 timestamp of that acceptance, or null
  "accepted": false                // acceptedVersion === currentVersion
}
```

| State | `acceptedVersion` | `acceptedAt` | `accepted` |
|---|---|---|---|
| Never accepted (every user before this shipped) | `null` | `null` | `false` |
| Accepted the current version | `"2026-12-03"` | timestamp | `true` |
| Accepted an older version | the older version | its timestamp | `false` |

**Use `accepted` alone to decide.** The other fields are informational.

## Accept: `POST /api/terms/accept`

```http
POST /api/terms/accept
Content-Type: application/json

{ "version": "2026-12-03" }
```

Send the `currentVersion` the screen showed, from `terms` on `/api/auth/me`.

**`200`**: the new acceptance state, the same shape as `terms`:

```json
{
  "currentVersion": "2026-12-03",
  "acceptedVersion": "2026-12-03",
  "acceptedAt": "2026-12-04T03:36:18.488Z",
  "accepted": true
}
```

- **Idempotent.** Accepting a version you already accepted returns `200` and
  keeps the original `acceptedAt`, so a retry is always safe.
- Surrounding whitespace in `version` is ignored.

**Errors:**

| Status | `data.code` | When | What to do |
|---|---|---|---|
| `400` | none | `version` is missing, blank or not a string | A client bug: always send the version shown. |
| `409` | `terms_version_outdated` | `version` is not the current version, for example because the terms changed while the screen was open. `data.currentVersion` names the current one. | Refetch `/api/auth/me` and show the current terms again. Don't resend the new version without showing it. |
| `404` | none | The account no longer exists | Treat as signed out. |

Nothing is recorded on any error.

## Gating: the app is the gate

Until `accepted` is `true`, the app must not let the user:

- create a post (`POST /api/posts`), including a workout share or a
  photo-only post;
- upload a post photo (`POST /api/post-photos`);
- set a non-empty bio (`PATCH /api/auth/me` with `bio`).

Show the terms at the first of those actions, and continue it once the accept
call returns `200`. Everything else stays available without accepting:
reading the feed, posts and profiles, reacting, following, **reporting and
blocking**, clearing a bio, and changing other settings.

**When to read `terms`:** from the `/api/auth/me` call the app already makes
at sign-in and on foreground. After a successful accept, use the returned
object; there's no need to refetch.

### Server enforcement (off today)

The server can refuse the gated actions too, but it is turned off
(`NUXT_TERMS_ENFORCED`), so released builds without the acceptance screen keep
working. Build for it now anyway: once it's on, a gated route returns:

```json
{
  "statusCode": 403,
  "statusMessage": "Accept the Terms of Use to continue",
  "data": { "code": "terms_not_accepted", "currentVersion": "2026-12-03" }
}
```

- **Check `data.code`, not the status alone.** Other routes return `403` for
  other reasons, such as `profile_private`.
- On `terms_not_accepted`: show the terms, accept `data.currentVersion`, then
  retry the original request once.
- Clearing a bio never returns it.

A client that gates correctly never sees this error, because the server and
the app check the same version.
