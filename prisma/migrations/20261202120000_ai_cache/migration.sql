-- CreateTable
CREATE TABLE "ai_cache_entries" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "task" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "output" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_cache_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_cache_entries_key_key" ON "ai_cache_entries"("key");

-- CreateIndex
CREATE INDEX "ai_cache_entries_task_created_at_idx" ON "ai_cache_entries"("task", "created_at");
