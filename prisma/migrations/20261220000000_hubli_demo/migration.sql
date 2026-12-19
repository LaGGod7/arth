CREATE TABLE IF NOT EXISTS "hubli_demo_cases" (
  "worker_id" TEXT PRIMARY KEY,
  "file" JSONB NOT NULL,
  "pin" TEXT NOT NULL,
  "session_token" TEXT NOT NULL
);
