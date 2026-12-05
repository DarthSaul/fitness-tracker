-- A band-only exercise (Band Pull Aparts) logs reps with no weight, like a
-- bodyweight one, but isn't bodyweight. Additive only: rows move to BAND
-- through `pnpm catalog:details -- --apply`, after the client that knows the
-- value is deployed (an older Prisma client can't read it).
ALTER TYPE "LoadType" ADD VALUE 'BAND';
