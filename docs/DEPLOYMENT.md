# Deploying Arth (Vercel + Neon)

Everything here is untested against a live host until the first deploy; the checks at the end tell you quickly.

## 1. Database (Neon)
1. Create a Neon project. Copy the **pooled** connection string (host contains `-pooler`) as `DATABASE_URL`, and the **direct** one as `DIRECT_URL`.
2. PostGIS is needed by the branch search: run `CREATE EXTENSION IF NOT EXISTS postgis;` once in the Neon SQL editor.
3. From your laptop with both URLs in `.env`: `npx prisma migrate deploy`, then `npm run db:seed` if you want the officer account (set `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` first).

## 2. Vercel
1. Import `LaGGod7/arth` as a Next.js project. Build command and install command stay at the defaults (`postinstall` runs `prisma generate`).
2. Add environment variables from `.env.example`. Required: `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET` (32+ characters), `APP_BASE_URL` (your https URL, no trailing slash), `CRON_SECRET` (16+ characters), the three `CLOUDINARY_*`, and `AI_SERVICE_MODE=providers` with `GEMINI_API_KEY` and/or `GROQ_API_KEY`.
3. For the WhatsApp demo: `ENABLE_WHATSAPP_SIMULATOR=true`, or a real Twilio or Meta set with its signing secret.
4. `vercel.json` registers the daily retention job. Vercel Cron sends `Authorization: Bearer $CRON_SECRET` automatically when `CRON_SECRET` is set.

## 3. Check before you trust it
- Run `npm run env:check` locally with the production values in `.env`: it lists missing or weak settings by name and never prints a value.
- Open `https://<your-domain>/api/health`: `{"ok":true}` means the app reaches the database.
- Open the site with the browser console visible. A blocked script or image means the Content-Security-Policy needs a tweak: set `CSP_REPORT_ONLY=true`, redeploy, fix `src/lib/security/csp.ts`, then remove the variable.
- Register, sign in, upload a sample statement, view the cash-flow page, approve a reminder.
- Call the retention job once by hand: `curl -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/retention` should return counts.

## Known limits
- Rate limits and login lockouts are in memory per server instance. On Vercel each instance counts separately, so limits are softer than they look; a shared store (e.g. Upstash Redis) is the fix.
- Vercel function limits may cut off long AI calls on the free plan; the AI router has its own timeout (`AI_PROVIDER_TIMEOUT_MS`).
- Free AI tiers may train on submitted text: demo with synthetic statements only.
