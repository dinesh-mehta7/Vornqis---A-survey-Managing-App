-- VORNQIS: Awarded survey state and project payment tracking.
-- Safe to re-run; existing project rows get Pending status and no expected date.
-- Apply in the Supabase SQL editor, or run `npx prisma db push` where DIRECT_URL is reachable.

ALTER TYPE "ProjectStatus" ADD VALUE IF NOT EXISTS 'Awarded';

ALTER TABLE "Project"
  ADD COLUMN IF NOT EXISTS "paymentStatus" TEXT NOT NULL DEFAULT 'Pending',
  ADD COLUMN IF NOT EXISTS "expectedPaymentDate" TEXT NOT NULL DEFAULT '';
