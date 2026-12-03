-- CreateTable
CREATE TABLE "consent_access_logs" (
    "id" TEXT NOT NULL,
    "consent_id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "file_hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consent_access_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "consent_access_logs_business_id_created_at_idx" ON "consent_access_logs"("business_id", "created_at");

-- AddForeignKey
ALTER TABLE "consent_access_logs" ADD CONSTRAINT "consent_access_logs_consent_id_fkey" FOREIGN KEY ("consent_id") REFERENCES "consent_grants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_access_logs" ADD CONSTRAINT "consent_access_logs_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
