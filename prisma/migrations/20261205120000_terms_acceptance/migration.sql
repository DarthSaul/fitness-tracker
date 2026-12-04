-- Terms of Use acceptance (docs/social/MODERATION.md § Terms of Use): the
-- version the user last accepted, and when. Both null until they accept, so
-- every existing user is asked on their next post.
-- Expand-only: two nullable columns. main's Prisma client doesn't select them
-- and keeps working against them.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "termsAcceptedAt" TIMESTAMP(3),
ADD COLUMN "termsVersion" TEXT;

-- Accepting writes both together.
ALTER TABLE "User" ADD CONSTRAINT "User_terms_accepted_together"
  CHECK (("termsVersion" IS NULL) = ("termsAcceptedAt" IS NULL));
