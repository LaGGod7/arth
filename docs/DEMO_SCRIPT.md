# Demo video plan (3 to 4 minutes)

Record on the deployed site or `npm run dev`, with synthetic data only. Do the dry run first and check every button label against the running app; this plan names the steps, not the exact wording on screen.

## Before recording
1. `npm run demo:seed` with `DEMO_EMAIL`, `DEMO_PASSWORD` and your own `DEMO_PHONE` (so the WhatsApp reminder reaches your phone).
2. Set `ENABLE_WHATSAPP_SIMULATOR=true` if no Twilio or Meta account is connected, and `AI_SERVICE_MODE=providers` with a key so explanations are live.
3. `npm run env:check` shows no errors; `/api/health` returns ok.
4. Browser at 1080p, language set to English first. Close other tabs and notifications.

## Shot list
| # | Time | Show | Say (one line) |
| --- | --- | --- | --- |
| 1 | 0:00 | Title and the problem: a small shop with months of UPI payments and no formal credit history | "Lenders can't see what this shop earns, so it can't get credit." |
| 2 | 0:20 | Sign in, open **Cash flow**, open the Lakshmi Kirana sample business | "Here is a statement for an invented grocery shop." |
| 3 | 0:40 | Monthly inflow and outflow, customer concentration, the EMI the shop can carry | "The numbers are plain arithmetic, not AI." |
| 4 | 1:10 | Readiness score and its reasons | "It explains itself and never rejects anyone. AI explains, rules decide." |
| 5 | 1:35 | Switch language to Kannada, then back | "The same screens in the owner's language." |
| 6 | 1:50 | Eligibility form: answer the new-venture question, show scheme matches with cited rule checks (Stand-Up India, CGTMSE guarantee) | "Every match shows which rule passed and links to the official source." |
| 7 | 2:25 | Consent: grant a lender access to selected data, then show the access log and the withdraw button | "The owner decides who sees what, and can take it back." |
| 8 | 2:50 | Download the lender file (PDF) and open it | "One file the lender can use." |
| 9 | 3:10 | Reminders panel: a proposed WhatsApp reminder, click approve, show the message on the phone | "The agent only proposes. Nothing is sent until the owner approves." |
| 10 | 3:35 | Closing slide: AI assists, rules decide; security (lockout, CSP, consent, retention); what is next | "Built so a lender and an owner can both trust it." |

## Say honestly
- Data is synthetic. No real statements were used.
- It is a prototype and has not had an independent security review.
- The PDF cannot yet print Kannada or the rupee sign.

## Fallbacks
- AI provider limit hit: reload; answers are cached once produced, so rehearse once and record the second time.
- WhatsApp delivery fails: show the simulator view and say so.
- CSP blocks something: set `CSP_REPORT_ONLY=true`, redeploy, record.
