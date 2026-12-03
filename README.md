# Arth

**From UPI flows to a lender-ready loan file.**

Arth helps small businesses (MSMEs) reach formal credit and the schemes meant for them. It collects the owner's facts, matches them to schemes with cited rule checks, chases missing documents over WhatsApp and voice, and keeps the owner in charge of every step. Principle: **AI assists, rules decide.**

Built for the Tech4Bharat x GAVS 2026 hackathon, problem statement 3.2 (MSME finance and compliance).

> Status: working prototype. The cash-flow engine, readiness score, lender file, consent ledger and owner-approved WhatsApp reminders are built and covered by tests (see [`docs/CASHFLOW_SYSTEM.md`](docs/CASHFLOW_SYSTEM.md)). It has not yet been run against a live production host or reviewed by an independent security reviewer. Nothing in this README claims a feature that is not in the code.

## What works today

| Area | What it does |
| --- | --- |
| Rule matching | `src/lib/matching.ts` checks amount, income, age, trade, category and applicant tags. Every check returns PASS, FAIL or UNKNOWN with the scheme's source link |
| Scheme catalogue | About 40 active schemes with official source URLs and a verified date: MUDRA (Shishu, Kishor, Tarun, Tarun Plus), PMEGP, PM SVANidhi, KCC, ACABC, DAY-NULM, SHG, NBCFDC, NMDFC, NSKFDC, NDFDC. CGTMSE and Stand-Up India are not yet in the catalogue |
| Branch finder | PostGIS radius search (`ST_DWithin`, GiST indexes) over an imported bank directory. Row counts depend on running `npm run db:locations`. Fund quota and NPA figures in the seed are sample data |
| Voice | Groq Whisper speech-to-text for 11 languages (hi, en, mr, ta, te, bn, gu, kn, ml, pa, ur). The web interface itself is in English, Kannada and Hindi |
| WhatsApp | Twilio and Meta webhooks. The bot reads a text or voice message, suggests a scheme open to everyone, and links to the web form. It never guesses age, gender, caste or income, and it never claims an approval. Webhooks verify provider signatures |
| Documents | Cloudinary authenticated storage, 5 minute signed links, OCR suggestions that the owner must confirm |
| Officer review | Role-based dashboard, status state machine, notes, status history, 90 day branch-support proofs |
| Field-agent workspace | An assisted case with a recorded consent version and follow-up dates |
| Pre-sanction summary | Server-rendered PDF with a provisional disclaimer. To be replaced by the lender-ready file |

Status transitions: SUBMITTED to UNDER_REVIEW or REJECTED; UNDER_REVIEW to APPROVED or REJECTED; APPROVED to DISBURSED; REJECTED back to UNDER_REVIEW.

## Cash-flow to lender file

| Step | What it does |
| --- | --- |
| Statement in | CSV, or PDF and photo with explicit consent; rows are checked against printed balances and the owner confirms what was read |
| Cash-flow profile | Monthly inflow and outflow, customer concentration, EMI the business can carry |
| Readiness score | Plain-language reasons; it guides the owner and never rejects anyone |
| Guarantee and schemes | CGTMSE shown as the lender's guarantee; Stand-Up India matched through applicant tags and a new-venture flag asked in the eligibility form |
| Consent | Per-lender grants with an expiry, a withdrawal button and an access log |
| Lender file | PDF and JSON for the lender |
| Reminders | Rules propose a WhatsApp reminder, the owner approves it, it goes to the owner's own phone from a fixed template |
| Languages | Cash-flow screens in English, Kannada and Hindi |

The readiness score is a transparent rule scorecard, and a test checks that identical money figures give identical scores whatever the owner's gender, caste, religion, name, age or PIN code. The agent shows a step trace of every rule it checked. Not built: Account Aggregator adapter, a statistical risk model (there are no repayment outcomes to train one on), a Kannada-capable PDF font.

## Architecture

- **App:** Next.js 16 (App Router), React 19, Tailwind 4, Auth.js v5 (credentials), Prisma 7 on Neon Postgres with PostGIS.
- **AI layer:** `AI_SERVICE_MODE=providers` routes each task through free-tier providers in order (`AI_PROVIDER_ORDER`, default Gemini then Groq). A provider that is rate limited or down is skipped for a while, every reply must pass its schema, and statement rows must reconcile with the printed balances. Explanations may only contain figures we computed. Answers are cached so the same input gives the same output. If every provider fails the app says so; it never shows made-up data. `mock` is for offline tests only. The old separate FastAPI service is no longer needed.
- **Storage:** Cloudinary (documents). **PDF:** pdf-lib.
- **Rule of the design:** AI extracts and explains. Eligibility, ranking and money maths are deterministic code with tests.

## Run it

```bash
npm ci
cp .env.example .env        # fill in the values
npx auth secret             # AUTH_SECRET
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

Demo data: `DEMO_EMAIL=you@example.com DEMO_PASSWORD='12+ characters' npm run demo:seed` creates an account with three invented shops. Check a deployment's settings with `npm run env:check`.

Optional full branch directory: `powershell -File scripts/download-location-data.ps1`, then `npm run db:locations`.

Node 22.12+ is required.

## Tests

```bash
npm test
```

There are about 40 test files. Most run offline in mock mode. Some suites import the generated Prisma client, so run `npm run db:generate` first.

## Security notes

- Every server action and route handler re-checks identity and ownership; `src/proxy.ts` only redirects.
- WhatsApp webhooks are refused in production unless `WHATSAPP_APP_SECRET` (Meta) or `TWILIO_AUTH_TOKEN` (Twilio) is set. The simulator route is off in production unless `ENABLE_WHATSAPP_SIMULATOR=true`.
- Transcripts are not logged. Only language and length are.
- Free-tier AI providers may use submitted data for training. Use synthetic data only until a paid or no-training plan is chosen.

## Cash flow (new)

Open **Cash flow** in the menu (`/business`). An owner adds a business, uploads a bank or UPI statement (CSV, or PDF and photo with explicit consent), checks what was read, and then sees monthly figures, the EMI they can carry, a readiness score with plain reasons, and CGTMSE guarantee information. Sample shops with invented statements are one click away for demos. Permissions to a lender are recorded and can be withdrawn; a business and all its data can be deleted. Logic lives in `src/lib/cashflow/`, security helpers in `src/lib/security/`, and the notes in [`docs/SECURITY.md`](docs/SECURITY.md).

## Operations

- Sign-in lockout, sign-up limit, Content-Security-Policy and a daily retention job are in place; see [`docs/SECURITY.md`](docs/SECURITY.md).
- `GET /api/health` reports whether the database answers.
- Deploy steps for Vercel and Neon: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). Demo video plan: [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md).

## Known gaps

- The logo image files still show the previous artwork and need replacing (`public/images/arth-*`).
- The role `ASHA_WORKER` and the `/asha-worker` routes keep their old names until a database migration renames them to a field-agent role.
- Education loan schemes are retired from the catalogue; the `EDUCATION_LOAN` enum value and education document types remain in the database schema.

## Docs

- [`docs/SECURITY.md`](docs/SECURITY.md): what is protected and what is still open.
- [`docs/CASHFLOW_SYSTEM.md`](docs/CASHFLOW_SYSTEM.md): how the cash-flow system works, step by step.
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) and [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md).
- [`AI_SERVICE_README.md`](AI_SERVICE_README.md): contract with the AI service.
- [`LOCATION_DIRECTORY.md`](LOCATION_DIRECTORY.md): bank and place directory import.
- [`IMPLEMENTATION_PHASES.md`](IMPLEMENTATION_PHASES.md): original delivery roadmap.
