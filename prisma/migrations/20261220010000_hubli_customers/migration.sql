ALTER TABLE "applications" ADD COLUMN "hubli_demo_selected" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "hubli_customer_demos" (
  "reference" TEXT PRIMARY KEY,
  "application_id" TEXT NOT NULL UNIQUE REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "scheme_name" TEXT NOT NULL,
  "review" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
