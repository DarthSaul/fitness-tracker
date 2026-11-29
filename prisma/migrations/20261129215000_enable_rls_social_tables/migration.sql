-- Enable RLS on the social and identity tables, which shipped without it.
-- No policies are added: the app connects as the postgres role, which owns
-- these tables and bypasses RLS; this blocks Supabase PostgREST access,
-- matching every other table in the schema.
--
-- Already applied to the hosted DB on 2026-11-29 at 21:52 UTC by running this
-- SQL directly, so it has no _prisma_migrations row there yet. Re-running it
-- with `prisma migrate deploy` is a no-op: enabling RLS twice changes nothing.
ALTER TABLE "Identity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Post" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PostPhoto" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PostReaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Follow" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UserBlock" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Report" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NotificationPreference" ENABLE ROW LEVEL SECURITY;
