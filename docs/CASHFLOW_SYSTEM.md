# Arth cash-flow system: how it works, step by step

Status: **design, not built.** Phase 1 (cleanup and safety fixes) is done in this repo. This document describes the next phase so the team can agree on it before any code is written. Every number in the worked example is illustrative, on synthetic data.

## 1. The idea in one paragraph

A small business owner usually cannot prove their income with payslips or audited accounts, but their UPI and bank activity shows what the business really earns and spends. Arth reads that activity (with the owner's permission), turns it into a plain cash-flow profile, checks which schemes the business can use, and packages everything into one file a lender can read in minutes. The owner approves each step. Rules make every decision; AI only helps read messy inputs and write plain-language explanations.

## 2. Who uses it

| Person | What they do | What they get |
| --- | --- | --- |
| Business owner (kirana, tailor, workshop, small trader) | Shares statements, answers a few questions, approves steps | A clear picture of their own cash flow, the schemes they can use, and a ready loan file |
| Field agent (CSC operator, bank correspondent, SHG volunteer) | Sits with the owner and helps with the same steps, with consent recorded | A guided checklist instead of paperwork |
| Lender officer | Opens the lender-ready file and reviews | A complete, cited, consistent file |
| Arth reviewer (admin) | Audits cases and the agent's trace | A full record of what the system did and why |

## 3. The journey, step by step

### Step 1. Start
The owner opens Arth on the web, sends a WhatsApp message, or speaks to a field agent. They say what the business is and roughly what they need ("kirana shop, need 3 lakh for stock"). The system extracts the business type and amount. It never guesses age, gender, caste or income. Anything missing is asked for.

### Step 2. Basic business details
The owner confirms: business name, type, years running, whether it has an Udyam registration, rough monthly sales. AI-extracted values are shown and must be confirmed before they are saved.

### Step 3. Consent, per source
Before any data is read, Arth shows one consent card per source: "UPI statement (last 6 months)", "Bank statement", "GST returns". Each card says what is read, why, for how long it is kept, and that it can be withdrawn. The owner approves each one separately. Each approval is stored with a time and a consent text version. Withdrawing a consent stops its use and marks derived items for removal.

### Step 4. Bring in the cash-flow data
Three ways, from simplest to best:
1. **Upload:** the owner uploads a UPI app or bank statement (PDF or CSV). Rules parse clean CSV. For messy PDFs, the AI service extracts rows, and the owner sees them before they are used.
2. **Paste or photo (field-agent flow):** the agent photographs pages; the same extraction runs with the owner reviewing rows.
3. **Account Aggregator (later):** a consented, digital pull of statements. Only an interface and a sample adapter are planned for the prototype.

Result: a table of dated transactions (amount, direction, counterparty label, mode).

### Step 5. Clean and classify
Rules, not AI, do this: remove duplicates and reversals, separate business activity from personal, and group lines into categories (customer receipts, supplier payments, rent, wages, utilities, loan EMIs, personal). Lines the rules cannot place go to a short "what is this?" list for the owner to tag. Corrections are saved and reused.

### Step 6. Build the cash-flow profile
For each month Arth computes, with plain formulas:

| Measure | Meaning |
| --- | --- |
| Monthly inflow | Money received from customers |
| Monthly outflow | Business costs paid |
| Net cash | Inflow minus outflow |
| Average and lowest month | Typical and worst month |
| Variability | Standard deviation of inflow divided by its mean |
| Regularity | Share of months with inflow at least 80% of the average |
| Seasonality | Months far above or below the average, flagged as peak or lean |
| Existing obligations | Loan EMIs already being paid |

The owner sees this as a short chart and a few sentences.

### Step 7. Check what a loan would feel like
The owner enters an amount and tenure. Arth computes the monthly EMI and shows it against the profile: how much of average net cash it takes, and whether the worst month still covers it. This is arithmetic, not a prediction.

### Step 8. Risk scorecard (transparent, never an auto-reject)
A rule-based score from the profile only. Each component gives points and a **reason code** shown in words ("Inflow was steady in 6 of 6 months"). The score:
- is a guide for the lender, not a decision;
- never rejects anyone automatically;
- uses no gender, caste, religion, name, age, PIN code or region;
- is calibrated first on synthetic data, then reviewed with lender input before any real use.

### Step 9. Scheme matching with citations
The existing rule engine checks each scheme and returns PASS, FAIL or UNKNOWN per condition, each with the official source link. New checks are added: new versus existing enterprise, Udyam registration, turnover, sector, existing credit. Two scheme facts the system must get right:
- **CGTMSE** is a credit guarantee given to the lender, not a loan to the owner. Arth presents it as "lender can cover this with a guarantee", which can help a loan without collateral.
- **Stand-Up India** is for new (greenfield) ventures by SC/ST and women entrepreneurs, so an existing business is not shown it.

For existing units the usual leads are MUDRA, PMEGP (new units only) and CGTMSE-backed lending, subject to the checks.

### Step 10. The agent does the legwork, the owner approves
An agent runs a fixed list of steps and records each one:
1. read the approved data; 2. build the profile; 3. match schemes; 4. list missing documents; 5. send reminders; 6. assemble the file.

Before any step that touches the outside world (sending a reminder, sharing the file), the agent proposes it with a reason, and the owner approves or rejects. If a document request stalls, the agent sends a gentle nudge after a set time and stops after a set number of tries. Reminders use fixed templates in the owner's language, by WhatsApp text or voice note.

### Step 11. The lender-ready file
One PDF plus a machine-readable JSON, containing:
- owner and business details, with what was confirmed and when;
- the cash-flow summary and chart;
- the EMI check;
- the risk scorecard with reason codes;
- scheme checks with citations;
- the consent log;
- the document list and status;
- the agent's step trace.

The owner reviews it and chooses where to send it. Nothing is sent without that approval.

### Step 12. Lender review
The lender officer opens the file, sees every fact with its source, and decides in their own system. Arth does not approve or reject loans.

### Step 13. Afterwards
Status updates reach the owner on WhatsApp. The owner can withdraw consent, export their data or delete the case.

## 4. How a field agent uses it
Same steps, on the agent's workspace. The agent registers the owner, records the owner's consent (per source, in the owner's presence), photographs statements, resolves unclear lines with the owner, and reviews the file together. The agent sees only the cases assigned to them.

## 5. Worked example (synthetic)

A kirana shop owner wants a ₹3,00,000 working-capital loan for 36 months at 12% a year.

| Month | Inflow (₹) | Outflow (₹) | Net (₹) |
| --- | --- | --- | --- |
| Jun | 1,82,000 | 1,50,000 | 32,000 |
| Jul | 1,71,000 | 1,48,000 | 23,000 |
| Aug | 1,90,000 | 1,55,000 | 35,000 |
| Sep | 2,05,000 | 1,60,000 | 45,000 |
| Oct (festival) | 2,40,000 | 1,85,000 | 55,000 |
| Nov | 1,88,000 | 1,52,000 | 36,000 |

- Average inflow ₹1,96,000; average outflow about ₹1,58,333; average net about ₹37,667.
- Variability: about 11% (steady). Regularity: 6 of 6 months at or above 80% of average.
- EMI on ₹3,00,000 at 12% for 36 months: about ₹9,964.
- EMI is about 26% of average net cash. Average net covers it 3.8 times; the weakest month (Jul, ₹23,000) covers it 2.3 times.

The owner sees: "A loan of this size would take about a quarter of what your shop usually keeps each month, and even your weakest month covered it." The lender sees the same numbers with sources. Cut-offs that turn such ratios into a score band are placeholders to be calibrated.

## 6. What the cash-flow system benefits

**For the owner**
- Proof of income without payslips or audited books.
- Understanding of their own cash flow, and what a loan would cost them each month.
- Schemes they qualify for, with reasons, and none they do not.
- Less running around: documents are chased for them in their language.
- Control: per-source consent, step approvals, withdrawal.

**For the field agent**
- A guided flow and a checklist, so cases are complete the first time.
- A recorded consent trail that protects them.

**For the lender**
- A consistent, complete file with sources and a consent log.
- Cash-flow evidence where there are no formal accounts.
- Fewer incomplete applications.

**For the system**
- Every decision is explainable and testable; AI never decides eligibility.
- A fairness test that fails the build if protected attributes move the score.

## 7. Data model (planned)

New tables, added as new migrations after the existing eight:

| Table | Purpose |
| --- | --- |
| `Business` | Owner's business: Udyam number, sector, years operating, MSME class |
| `ConsentGrant` | One row per source: purpose, text version, granted at, revoked at |
| `Transaction` | Dated cash-flow lines with category and source |
| `CashflowProfile` | Monthly measures and flags computed from transactions |
| `RiskScore` | Score, band, reason codes, input snapshot, model version |
| `AgentRun`, `AgentStep` | The agent's plan, each step, status, approval and result |
| `LenderFile` | Generated file, version, hash, who it was shared with and when |

## 8. Rules, AI and humans: who does what

| Task | Rules | AI | Human |
| --- | --- | --- | --- |
| Parse a clean CSV | yes | | |
| Read a messy PDF or photo | check | extract | confirm rows |
| Classify transactions | yes | suggest unknowns | tag leftovers |
| Cash-flow measures and EMI | yes | | |
| Risk score and reason codes | yes | | lender uses it |
| Scheme eligibility | yes | | |
| Plain-language explanation | | write | |
| Sending a message or the file | gate | draft | approve |

## 9. Privacy and fairness

- Per-source consent, with withdrawal.
- Statements and transactions are kept only as long as the consent text says; delete on request.
- Transcripts and statement contents are not written to logs.
- Score inputs exclude gender, caste, religion, name, age, PIN code and region. A **counterfactual test** flips those attributes on the same cash-flow data and fails the build if the score changes at all.
- Every score stores its reason codes and inputs so a person can see why.
- The score never auto-rejects.
- Starting data is synthetic (about 20 to 30 generated businesses with varied seasons and patterns). Calibration on real data needs consent and lender review first.

## 10. Honest limits

- The risk score is a transparent heuristic. It is not a validated credit model.
- UPI data shows receipts, not profit; cash sales are invisible. The owner can add declared cash sales, marked as self-declared.
- Parsing differs by app and bank; the prototype supports a few formats and flags the rest for manual review.
- The AI extraction service is a separate deployment and has no authentication yet.
- Scheme rules change. Each scheme row carries a source and a verified date, and needs periodic review.
- Account Aggregator access needs registration as a financial information user; the prototype ships an interface and sample adapter only.

## 11. Build plan for this phase

1. Add `Business`, `ConsentGrant`, `Transaction`, `CashflowProfile` and the CSV parser, with unit tests.
2. Profile maths and EMI check (extend `finance.ts`, widen the rate range for MSME pricing).
3. Synthetic data generator.
4. Scorecard with reason codes, and the counterfactual fairness test.
5. Add CGTMSE and Stand-Up India rows, plus the new match checks.
6. Agent orchestrator, approval screen, reminder templates.
7. Lender-file PDF and JSON (embed a Unicode font so Hindi and Kannada names print).
8. Demo script on synthetic data.

## 12. Open questions for the team

- What exactly must be submitted for the prototype round, and by when?
- Who owns the external AI service, and is it still running?
- Which statement formats do we support first (one UPI app export and one bank CSV is enough for a demo)?
- Do we show the score to the owner, or only to the lender with the owner's consent?
