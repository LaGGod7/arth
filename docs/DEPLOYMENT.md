# Deploying Arth (Vercel + Neon)

The production build (`next build`) compiles, type-checks and generates all routes. A live deploy has not been run yet, so the checks at the end tell you quickly. `npm run ci` runs lint, tests and the build in one go, and the same steps run on GitHub for every push (`.github/workflows/ci.yml`).

Before the first deploy: no secrets belong in Git (`.env` is ignored). The build needs Node 20.19 or newer (pinned in `package.json`; Vercel reads it).

## 1. Database (Neon)
1. Create a Neon project. Copy the **pooled** connection string (host contains `-pooler`) as `DATABASE_URL`, and the **direct** one as `DIRECT_URL`.
2. PostGIS is needed by the branch search: run `CREATE EXTENSION IF NOT EXISTS postgis;` once in the Neon SQL editor.
3. From your laptop with both URLs in `.env`: `npx prisma migrate deploy`, then `npm run db:seed` if you want the officer account (set `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` first).

## 2. Vercel
1. Import `LaGGod7/arth` as a Next.js project. Build command and install command stay at the defaults (`postinstall` runs `prisma generate`, which no longer needs a database URL). `vercel.json` sets the Singapore region (`sin1`, next to the Neon database in `ap-southeast-1`) and a 60-second limit for functions, because AI and voice calls can take 10 seconds or more. Change `regions` if your Neon project is elsewhere.
2. Add environment variables from `.env.example` under Settings → Environment Variables, for **Production** (and Preview if you use it). Required: `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET` (32+ characters), `APP_BASE_URL` (your https URL, no trailing slash), `CRON_SECRET` (16+ characters), the three `CLOUDINARY_*`, and `AI_SERVICE_MODE=providers` with `GEMINI_API_KEY` and/or `GROQ_API_KEY`.
3. For the WhatsApp demo: `ENABLE_WHATSAPP_SIMULATOR=true`, or a real Twilio or Meta set with its signing secret.
4. `vercel.json` registers the daily retention job. Vercel Cron sends `Authorization: Bearer $CRON_SECRET` automatically when `CRON_SECRET` is set.

## 3. Check before you trust it
- Put `AUTH_TRUST_HOST=true` in the Vercel variables too (Auth.js needs it behind Vercel's proxy).
- Run `npm run env:check` locally with the production values in `.env`: it lists missing or weak settings by name and never prints a value.
- Open `https://<your-domain>/api/health`: `{"ok":true}` means the app reaches the database.
- Open the site with the browser console visible. A blocked script or image means the Content-Security-Policy needs a tweak: set `CSP_REPORT_ONLY=true`, redeploy, fix `src/lib/security/csp.ts`, then remove the variable.
- Register, sign in, upload a sample statement, view the cash-flow page, approve a reminder.
- Call the retention job once by hand: `curl -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/retention` should return counts.

## Known limits
- Rate limits and login lockouts are in memory per server instance. On Vercel each instance counts separately, so limits are softer than they look; a shared store (e.g. Upstash Redis) is the fix.
- Vercel function limits may cut off long AI calls on the free plan; the AI router has its own timeout (`AI_PROVIDER_TIMEOUT_MS`).
- Free AI tiers may train on submitted text: demo with synthetic statements only.

## Optional: Lyzr as a third AI provider
The hackathon credits can back up Gemini and Groq so a free-tier limit does not stall the demo.
1. In Lyzr Studio create one **simple agent** with no tools, no knowledge base and no memory. Suggested instruction: "You are a JSON-only assistant. The message contains the task and the data. Reply with one JSON object that follows the schema in the message, and nothing else. Do not add explanations or markdown."
2. Copy its agent ID and an API key. Put them in `.env` and in Vercel as `LYZR_API_KEY` and `LYZR_AGENT_ID`. Never commit them or paste them in chat.
3. `npm run ai:check` should list `lyzr: OK`. Order is set by `AI_PROVIDER_ORDER` (default `gemini,groq,lyzr`); Lyzr is skipped unless both values are set.
4. Every Lyzr reply still has to pass the same schema and number checks as the other providers. Use invented statements only: Lyzr's data terms have not been reviewed.
5. Test calls spend credits. The router caches identical requests (`AI_CACHE=database`), so repeated demo runs cost nothing extra.
