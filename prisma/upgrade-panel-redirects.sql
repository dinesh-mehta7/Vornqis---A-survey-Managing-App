-- SurveyHub: per-panel redirect URLs (stored once, reused by every project of that panel).
--
-- Run ONCE on an existing database (Supabase: SQL Editor -> paste -> Run). Additive and safe to re-run:
-- no existing data changes, and projects without a panel behave exactly as before (thank-you page).
-- Prefer Prisma? `npx prisma db push` makes the same changes from prisma/schema.prisma.

CREATE TABLE IF NOT EXISTS "Panel" (
  "id"           TEXT PRIMARY KEY,
  "name"         VARCHAR(80)  NOT NULL,
  "slug"         VARCHAR(40)  NOT NULL,
  "completeUrl"  TEXT NOT NULL DEFAULT '',
  "terminateUrl" TEXT NOT NULL DEFAULT '',
  "overquotaUrl" TEXT NOT NULL DEFAULT '',
  "securityUrl"  TEXT NOT NULL DEFAULT '',
  "idParam"      VARCHAR(32)  NOT NULL DEFAULT 'pid',
  "singleUrl"    TEXT NOT NULL DEFAULT '',
  "statusParam"  VARCHAR(32)  NOT NULL DEFAULT 'status',
  "active"       BOOLEAN NOT NULL DEFAULT true,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- For databases where Panel was created by an earlier version of this script:
ALTER TABLE "Panel" ADD COLUMN IF NOT EXISTS "singleUrl"   TEXT NOT NULL DEFAULT '';
ALTER TABLE "Panel" ADD COLUMN IF NOT EXISTS "statusParam" VARCHAR(32) NOT NULL DEFAULT 'status';

CREATE UNIQUE INDEX IF NOT EXISTS "Panel_name_key" ON "Panel"("name");
CREATE UNIQUE INDEX IF NOT EXISTS "Panel_slug_key" ON "Panel"("slug");

ALTER TABLE "Project"    ADD COLUMN IF NOT EXISTS "panelId" TEXT;
ALTER TABLE "Project"    ADD COLUMN IF NOT EXISTS "redirectOverrides" JSONB;
ALTER TABLE "Respondent" ADD COLUMN IF NOT EXISTS "panelId" TEXT;

DO $$ BEGIN
  ALTER TABLE "Project" ADD CONSTRAINT "Project_panelId_fkey"
    FOREIGN KEY ("panelId") REFERENCES "Panel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "Respondent" ADD CONSTRAINT "Respondent_panelId_fkey"
    FOREIGN KEY ("panelId") REFERENCES "Panel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "Respondent_panelId_idx" ON "Respondent"("panelId");
