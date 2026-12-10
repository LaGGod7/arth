import "dotenv/config";

import { defineConfig } from "prisma/config";

const shadowDatabaseUrl = process.env.SHADOW_DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Prefer Neon's direct URL for CLI operations; fall back to DATABASE_URL
    // when a single direct connection string is used in development.
    // `prisma generate` (the install step on Vercel) never connects, so an empty value is allowed here;
    // `prisma migrate deploy` still fails clearly if neither URL is set.
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
    ...(shadowDatabaseUrl ? { shadowDatabaseUrl } : {}),
  },
});
