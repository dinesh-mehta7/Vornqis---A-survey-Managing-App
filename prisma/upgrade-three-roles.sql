-- Convert the legacy Company role to Employee, then keep only Admin, Manager, Employee.
-- Run once before deploying the schema change to an existing PostgreSQL database.
BEGIN;

ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;
ALTER TYPE "Role" RENAME TO "Role_legacy";
CREATE TYPE "Role" AS ENUM ('admin', 'manager', 'employee');

ALTER TABLE "User"
  ALTER COLUMN "role" TYPE "Role"
  USING (CASE WHEN "role"::text = 'client' THEN 'employee' ELSE "role"::text END)::"Role";

ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'employee';
DROP TYPE "Role_legacy";

COMMIT;
