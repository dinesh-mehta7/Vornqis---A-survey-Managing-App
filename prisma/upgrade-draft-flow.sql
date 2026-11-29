-- SurveyHub: new company flow.
--   1. Company asks for redirect URLs first  -> project is created as DRAFT (no survey link yet)
--   2. Company sets those URLs on its platform and sends its active survey link -> PENDING
--   3. Admin approves -> APPROVED
--
-- Run ONCE on an existing database (Supabase: SQL Editor -> paste -> Run). Safe to re-run.
-- Run it on its own (not together with other statements): Postgres does not allow a new enum value
-- to be added and used in the same transaction.
-- Prefer Prisma? `npx prisma db push` makes the same change from prisma/schema.prisma.

ALTER TYPE "ApprovalStatus" ADD VALUE IF NOT EXISTS 'DRAFT' BEFORE 'PENDING';
