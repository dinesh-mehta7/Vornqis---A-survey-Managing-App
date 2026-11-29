-- SurveyHub: Company → Admin → Employee survey-link workflow.
--
-- Run this ONCE on an existing database (Supabase: Dashboard → SQL Editor → paste → Run).
-- It is additive and safe to re-run: no existing data is changed, and every existing project
-- stays APPROVED, so current fieldwork keeps working exactly as before.
--
-- Prefer Prisma? `npx prisma db push` makes the same changes from prisma/schema.prisma instead.

-- 1. New role: employee (the Company role is the existing "client").
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'employee';

-- 2. Approval status for survey links.
DO $$ BEGIN
  CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Projects carry the approval workflow.
ALTER TABLE "Project"
  ADD COLUMN IF NOT EXISTS "approval"      "ApprovalStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN IF NOT EXISTS "submittedById" TEXT,
  ADD COLUMN IF NOT EXISTS "submittedAt"   TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "reviewedBy"    TEXT,
  ADD COLUMN IF NOT EXISTS "reviewedAt"    TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "reviewNote"    TEXT,
  ADD COLUMN IF NOT EXISTS "linkCheckedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "linkCheckOk"   BOOLEAN,
  ADD COLUMN IF NOT EXISTS "linkCheckNote" TEXT;

-- 4. Respondents can belong to an employee.
ALTER TABLE "Respondent" ADD COLUMN IF NOT EXISTS "userId" TEXT;

DO $$ BEGIN
  ALTER TABLE "Project" ADD CONSTRAINT "Project_submittedById_fkey"
    FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "Respondent" ADD CONSTRAINT "Respondent_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- One attempt per employee per survey (rows without an employee are unaffected: NULLs are distinct).
CREATE UNIQUE INDEX IF NOT EXISTS "Respondent_pid_userId_key" ON "Respondent"("pid", "userId");
CREATE INDEX IF NOT EXISTS "Respondent_userId_idx" ON "Respondent"("userId");
