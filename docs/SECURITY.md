# Arth security notes

What is built in, what is checked by tests, and what is still open.

## In place (tested)

| Area | Control | Where |
|---|---|---|
| Access | Every business lookup filters by the signed-in owner and returns "not found" for someone else's id, so ids cannot be probed | `src/lib/cashflow/access.ts` |
| Consent | A lender file needs a live grant for that recipient and scope; revoked or expired grants fail | `src/lib/cashflow/access.ts` |
| Uploads | File type is decided from the bytes (PDF, PNG, JPEG, or plain text CSV); disguised executables and archives are refused; size limits; file name never used as a path | `src/lib/security/upload.ts` |
| Exports | Spreadsheet formula injection is neutralised in every exported text cell | `src/lib/security/csv-safe.ts` |
| AI privacy | Payer names become "Payer 1, 2..."; phone, account, UPI and email identifiers are removed before text goes to an outside provider | `src/lib/security/pseudonymize.ts` |
| AI honesty | Replies must match a schema; explanations may use only figures we computed; statement rows must reconcile with printed balances | `src/lib/ai/` |
| Fairness | The score cannot receive gender, caste, religion, name, age or PIN code; a test records every field it reads | `src/lib/cashflow/score.ts` |
| Abuse | Sliding-window rate limits on reading, saving, sample data and edits; caps of 5 businesses per user and 20,000 transactions per business | `src/lib/security/limits.ts`, `src/app/(applicant)/business/actions.ts` |
| Owner control | Owner sees and corrects what was read before it is saved; can withdraw any permission; can delete a business and all its data (cascade) | `src/app/(applicant)/business/` |
| AI file reading | PDFs and photos go to an outside AI only when the owner ticks a box for that file, and rows are re-validated on save | `src/app/(applicant)/business/actions.ts` |
| Webhooks | WhatsApp requests are signature-checked and rejected in production without a secret | `src/lib/whatsapp/verify.ts` |
| Browser | nosniff, no framing, strict referrer, restricted permissions, HSTS | `next.config.ts` |
| Sign-in | 5 wrong passwords lock that account for 15 minutes; one address gets 30 attempts per 15 minutes; locked and wrong look the same to the caller; unknown emails cost the same time as known ones; registration is 5 per hour per address | `src/lib/security/login-guard.ts`, `src/auth.ts` |
| Content-Security-Policy | No plugins, no framing, forms only to this site, connections only to this site, images only from this site, OpenStreetMap tiles and Cloudinary | `src/lib/security/csp.ts` |
| Retention | A daily job (`/api/cron/retention`, bearer `CRON_SECRET`, refuses if unset or short) deletes answered agent reminders after 180 days, unanswered after 60, access logs and ended consents after 365, AI cache after 30. Returns counts only. Statement data is the owner's to delete and is not purged | `src/lib/retention.ts` |
| Secrets | `.env` in any spelling is git-ignored; API keys are sent in headers, never in URLs; errors name the provider only, never the content | `.gitignore`, `src/lib/ai/` |

## To do before real use

- A shared store for rate limits and login lockouts if the app runs on more than one server (they are in memory per server today).
- Check the Content-Security-Policy in a real browser after the first deployment. If anything is blocked, set `CSP_REPORT_ONLY=true` while fixing it, then remove it.
- Free AI tiers may train on submitted text. Use synthetic statements only until a paid or no-training plan is in place.
- Encrypt statement rows at rest or rely on the database provider's encryption (Neon encrypts at rest).
- Independent review before any real customer data.

## Owner-approved reminders (agent actions)

- Rules decide what to suggest; no AI writes any message. Wording comes from fixed templates (English, Hindi, Kannada) and the only values inserted are a shop name, a lender name, a date and a number, all cleaned first.
- A suggestion is stored with its exact message. Nothing is sent until the owner presses approve, and the message sent is the stored one.
- Messages go only to the phone number on the owner's own profile, never to a number supplied in a request.
- Approve is a single atomic step (`PROPOSED` to `SENT` by one conditional update), so a double click or two tabs send once.
- Every action is looked up inside the owner's own business; another business's action id is treated as not found.
- Limits: a reminder of one kind waits 7 days after the last one, stops after 3 sent, and is not suggested again for 14 days after the owner says no.
- Failure reasons are stored as short codes only, so a provider error carrying a token or URL is never written to the database or shown.
- With no WhatsApp credentials, sending fails with a plain message. Set `ENABLE_WHATSAPP_SIMULATOR="true"` to record a clearly labelled demo send instead.
