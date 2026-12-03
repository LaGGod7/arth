-- CreateEnum
CREATE TYPE "AgentActionKind" AS ENUM ('STATEMENT_STALE', 'STATEMENT_SHORT', 'CONSENT_EXPIRING');

-- CreateEnum
CREATE TYPE "AgentActionStatus" AS ENUM ('PROPOSED', 'SENT', 'FAILED', 'REJECTED');

-- CreateTable
CREATE TABLE "agent_actions" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "kind" "AgentActionKind" NOT NULL,
    "reason" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "message" TEXT NOT NULL,
    "status" "AgentActionStatus" NOT NULL DEFAULT 'PROPOSED',
    "channel" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "proposed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMP(3),
    "sent_at" TIMESTAMP(3),
    "last_error" TEXT,

    CONSTRAINT "agent_actions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_actions_business_id_proposed_at_idx" ON "agent_actions"("business_id", "proposed_at");

-- AddForeignKey
ALTER TABLE "agent_actions" ADD CONSTRAINT "agent_actions_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
