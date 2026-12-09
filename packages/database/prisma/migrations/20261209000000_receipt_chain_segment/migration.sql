-- Old releases deployed either migrations (TEXT decisions) or the Prisma schema
-- (enum decisions). Preserve all existing rows and both supported column types.
BEGIN;

DO $$ BEGIN
  CREATE TYPE "PolicyDecision" AS ENUM ('allow', 'deny');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "AuditReceipt"
  ADD COLUMN IF NOT EXISTS "receiptHash" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "previousReceiptHash" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "actualTokensInput" INTEGER,
  ADD COLUMN IF NOT EXISTS "actualTokensOutput" INTEGER,
  ADD COLUMN IF NOT EXISTS "actualTokensCached" INTEGER,
  ADD COLUMN IF NOT EXISTS "subagentId" TEXT,
  ADD COLUMN IF NOT EXISTS "subagentMaxBudget" DOUBLE PRECISION,
  ADD COLUMN "chainPosition" BIGINT,
  ADD COLUMN "hashInput" TEXT,
  ADD CONSTRAINT "AuditReceipt_chain_segment" CHECK (
    ("chainPosition" IS NULL AND "hashInput" IS NULL) OR
    ("chainPosition" IS NOT NULL AND "chainPosition" > 0 AND "hashInput" IS NOT NULL)
  );
CREATE UNIQUE INDEX "AuditReceipt_chainPosition_key" ON "AuditReceipt" ("chainPosition");

COMMIT;
