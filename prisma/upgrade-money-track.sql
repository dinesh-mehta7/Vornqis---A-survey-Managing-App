-- VORNQIS Money Track: survey revenue, employee pay and recurring expenses.
-- Safe to re-run. Run in Supabase SQL Editor, or use `npx prisma db push`.

ALTER TABLE "Project"
  ADD COLUMN IF NOT EXISTS "paymentAmount" DOUBLE PRECISION NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "EmployeeSalary" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "frequency" TEXT NOT NULL DEFAULT 'Monthly',
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EmployeeSalary_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EmployeeSalary_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeSalary_userId_key" ON "EmployeeSalary"("userId");

CREATE TABLE IF NOT EXISTS "FinancialExpense" (
  "id" TEXT NOT NULL,
  "title" VARCHAR(120) NOT NULL,
  "category" VARCHAR(40) NOT NULL DEFAULT 'Other',
  "amount" DOUBLE PRECISION NOT NULL,
  "recurrence" TEXT NOT NULL DEFAULT 'One-time',
  "dueDate" TEXT NOT NULL DEFAULT '',
  "paymentStatus" TEXT NOT NULL DEFAULT 'Pending',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FinancialExpense_pkey" PRIMARY KEY ("id")
);
