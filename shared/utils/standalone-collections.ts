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

/**
 * Slug of the "Core Strength" collection: curated interval workouts (timed
 * core circuits), run on their own or copied into a program session's core
 * workout. Released iOS builds never see it, since they only call
 * `GET /api/standalone-workouts` bare. Contract:
 * docs/API_CONTRACT_CORE_STRENGTH.md.
 */
export const CORE_STRENGTH_SLUG = 'core-strength'
