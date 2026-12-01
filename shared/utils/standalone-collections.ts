/**
 * Slug of the "Strength on the Go" standalone collection.
 *
 * `GET /api/standalone-workouts` with no `collection` parameter returns only
 * this collection, because released iOS builds call it bare and show the
 * result under a hardcoded "Strength on the Go" title. The migration that
 * created the collection (20261130130000_standalone_collections) and the seed
 * use the same value.
 */
export const STRENGTH_ON_THE_GO_SLUG = 'strength-on-the-go'
