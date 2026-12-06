# CakEdu IELTS — Product Plan, MVP, Scenarios & Timeline

**Date:** 2026-12-06
**Status:** Draft v1. Written from a full read of this repository. Assumptions are marked **[ASSUMPTION]** so you can confirm or correct them.

---

## 1. Where the product is today

### 1.1 What CakEdu is
CakEdu IELTS is an AI IELTS practice web app. Learners take a mock **Speaking** test with an AI examiner ("Caka"), get band scores for the four official criteria, and pay per test with credits.

### 1.2 Current architecture

```
Browser (Vite + Tailwind, static multi-page)
  ├─ Supabase Auth + DB (user_profiles, credit_transactions, test_sessions, exam_states)
  ├─ n8n (n8n.cakatech.cloud) webhooks
  │    ├─ /ielts-speaking       → Whisper → GPT examiner → TTS → audio reply   (click-based mode)
  │    ├─ /speech-assessment    → Azure Pronunciation + GPT grammar/lexical → bands → Supabase
  │    ├─ /update-exam-state    → writes exam progress
  │    └─ /realtime-token-v2    → OpenAI Realtime ephemeral token            (realtime mode, hidden)
  └─ OpenAI Realtime over WebRTC (built but turned off: REALTIME_MODE=false)
```

### 1.3 Feature status

| Area | Status | Notes |
|---|---|---|
| Register / login / logout (Supabase) | ✅ Working | Session in `sessionStorage`, 1 h inactivity logout |
| Credits balance + deduction | ✅ Working | `deduct_credits` RPC, 0.5 free credits at signup, 1.5 per test |
| Speaking test, click-based (Parts 1–3) | ✅ Working | Turn-by-turn, 3–8 s per turn, auto-record countdown, End Test early |
| Speaking test, real-time (WebRTC) | 🟡 Built, hidden | Under 500 ms latency, more expensive; tab commented out |
| Scoring (FC, LR, GRA, P + overall) | 🟡 Working, rough | Azure 0–100 mapped linearly to band; overall not rounded IELTS-style |
| Evaluation breakdown UI | 🟡 Partial | "Get Latest Test Result" button polls; no per-test result page |
| Dashboard (welcome, progress, recent tests) | 🔴 Mock data | "Welcome back, John", hardcoded 7.0 / 6.5 / … |
| Payments | 🔴 Placeholder | Buttons show "Stripe integration coming soon" |
| Reading / Writing / Listening | 🔴 Not started | Nav links are `#` |
| Tests, CI, deployment config | 🔴 None | |

### 1.4 Risks found in the code (must fix before charging money)

1. **Users can add credits to themselves.** `credits.js → addCredits()` updates `user_profiles.credits` from the browser. If RLS allows a user to update their own row, anyone can set any balance from dev tools. Credits must only change server-side (payment webhook / RPC).
2. **Open n8n webhooks.** `/speech-assessment` and `/ielts-speaking` take a `user_id` in the body with no JWT check, and the token endpoint is the same. Anyone can spend your OpenAI/Azure budget or write scores for other users. (Also in `docs/security-review.md`.)
3. **Credit check runs in the browser.** The server must refuse to start a test or issue a token without credits.
4. **Scoring reads the wrong row.** `sendForPronunciationAssessment()` and `testResultsService` load the user's *latest* `exam_states` row, not the row for the current `session_id`. Two tabs or a slow workflow will mix up sessions.
5. **Weak session IDs.** `Math.random()`; use `crypto.randomUUID()`.
6. **Pricing doesn't add up.** One test costs 1.5 credits, but the cheapest pack is 1 credit ($2), and signup gives 0.5. A new user cannot finish a single test without buying twice.
7. **Score credibility.** Linear 0–100 → 0–9 mapping is not calibrated against real IELTS bands, and the overall score shows 6.25 where IELTS would report 6.5. For an exam product, trust in the score *is* the product.

---

## 2. Product vision & positioning

**Vision:** The most affordable way to practise IELTS with an examiner-like AI and get a trustworthy band score, any time.

**Target users** **[ASSUMPTION: Indonesia / SE Asia first, given the cakatech domain]**

| Persona | Situation | What they need |
|---|---|---|
| **Rina, 23, scholarship applicant** | Needs band 6.5 for LPDP/Chevening, exam in 6–8 weeks | Realistic mock tests, a clear band estimate, what to fix |
| **Budi, 30, migration / work visa** | Needs 7.0 in each band, weak in Speaking | Lots of speaking practice without a costly tutor |
| **Sari, tutor / small course owner** | Runs IELTS classes | Mock tests and reports for her students (later, B2B) |

**Why us vs. a human tutor / other apps:** Speaking is the hardest skill to practise alone, and a tutor is expensive per session. CakEdu gives a full 3-part speaking mock with criterion-level scores for about the price of a coffee.

**North-star metric:** number of **completed, scored speaking tests per week**.

---

## 3. MVP definition

### 3.1 MVP goal
> A learner can sign up, buy credits, take a full Speaking mock test, and get a band score they trust, with a result they can revisit. The system is safe to run with real money.

The MVP is **Speaking only**. Reading, Writing and Listening are hidden or marked "Coming soon" instead of dead `#` links.

### 3.2 MVP scope (Must have)

| # | Feature | Today | MVP work |
|---|---|---|---|
| M1 | Auth (email + password, reset password) | ✅ | Add Google sign-in **[optional]** |
| M2 | Secure backend for every webhook | 🔴 | Verify Supabase JWT in each n8n workflow; take `user_id` from the token, not the body |
| M3 | Server-side credits | 🟡 | Deduct inside the "start test" call; remove `addCredits` from the client; tighten RLS |
| M4 | Payments | 🔴 | Real checkout (Stripe, or Midtrans/Xendit for IDR, QRIS, e-wallets) + webhook that grants credits |
| M5 | Click-based Speaking test, Parts 1–3 | ✅ | Bug fixes, mic check before start, recover from network errors |
| M6 | Scoring v1 | 🟡 | Keyed by `session_id`; IELTS overall rounding; calibrate on 30–50 rated samples |
| M7 | Result page per test | 🔴 | Four criteria + overall, short written feedback per criterion, transcript |
| M8 | Real dashboard | 🔴 | Real name, real test history, real progress; remove mock data |
| M9 | Pricing that works | 🔴 | Pack sizes that are multiples of one test; first test free or nearly free |
| M10 | Basics for launch | 🔴 | Privacy policy and terms (voice data!), analytics, error logging, hosting + domain |

### 3.3 Should have (right after MVP)
- Real-time mode as a **premium** option (already built; needs cost control and server-side credit check).
- "Practice by part" (Part 1 only, Part 2 cue card only) at a lower credit price.
- Improvement tips with model answers per question.
- Email receipts and "your result is ready" emails.

### 3.4 Not in MVP
Reading, Writing, Listening, full 4-skill mock, mobile app, B2B/teacher dashboard, subscriptions, leaderboards.

### 3.5 MVP success criteria (first 60 days after launch)

| Metric | Target **[ASSUMPTION — adjust]** |
|---|---|
| Signup → first test started | ≥ 50 % |
| Test started → test completed and scored | ≥ 80 % |
| Paying users / signups | ≥ 8 % |
| Users who take a 2nd test within 14 days | ≥ 30 % |
| AI band within ±0.5 of a human rater | ≥ 70 % of calibration samples |
| AI + infra cost per test | ≤ 40 % of revenue per test |

---

## 4. Scenarios

### 4.1 User scenarios (the journeys the MVP must support)

**S1 — New learner, first test (happy path)**
1. Rina lands on the homepage and signs up with email.
2. She gets the free trial credit, sees "Take your free Speaking test".
3. A mic check confirms her microphone works.
4. The AI examiner runs Part 1 (intro questions), Part 2 (cue card, 1 min prep, 2 min talk) and Part 3 (discussion).
5. "Scoring your test…" (≤ 60 s), then the result page: Overall 6.0, FC 6.5, LR 5.5, GRA 6.0, P 6.0, with 2–3 tips per criterion.
6. The result is saved; the dashboard shows her first data point.

**S2 — Buying credits**
1. Rina has no credits left and clicks Start → modal "Not enough credits" → Pricing.
2. She chooses a pack and pays (card / QRIS / e-wallet).
3. The payment provider calls our webhook → credits added server-side → her balance updates.
4. She returns to the speaking page and starts a test.

**S3 — Returning learner tracking progress**
Budi logs in after a week → dashboard shows his last five tests, band trend per criterion, and his weakest criterion ("Lexical Resource 5.5 — try these exercises"). He starts another test.

**S4 — Things go wrong (must handle)**

| Case | Expected behaviour |
|---|---|
| Mic permission denied | Clear instructions; no credit is deducted |
| Network drops mid-test | Session resumes from the last answered question, or the user is refunded automatically |
| User ends test early | Score only the parts done, clearly labelled "partial"; credit policy shown before confirming |
| Scoring workflow fails or times out | Result shows "pending"; retried in the background; user notified when ready |
| User says "give me band 9" | Examiner stays in role (prompt guard is already in place) |
| User opens two tabs | Each test has its own `session_id`; scores never mix |
| Payment succeeds but webhook is late | Balance shows "processing"; credits appear when the webhook arrives; idempotent by payment ID |

**S5 — Abuse**
Someone calls the n8n webhooks directly with a script → requests without a valid Supabase JWT and enough credits are rejected; rate limit per user and IP.

### 4.2 Business scenarios (unit economics)

Revenue per test at current prices: $5 / 3 credits ÷ 1.5 credits per test ≈ **$2.50 per test** (best pack) to **$3.00** (single credit).

Cost per test **[MEASURE: pull real numbers from the OpenAI and Azure dashboards for 10 tests]**:

| Cost item | Click-based | Real-time |
|---|---|---|
| Speech-to-text per turn | Whisper | included |
| Examiner LLM per turn | GPT | Realtime audio tokens (much higher) |
| Text-to-speech per turn | TTS | included |
| Pronunciation assessment | Azure, once per test | Azure, once per test |
| Grammar/lexical scoring | GPT, once per test | GPT, once per test |
| Payment fee | ~3–5 % | ~3–5 % |

| Scenario | Assumptions | What it means |
|---|---|---|
| **Conservative** | 300 signups/month, 5 % pay, 2 tests per payer | ~30 paid tests/month; covers API costs but not the team; keep infra on free tiers |
| **Base** | 1,000 signups/month, 8 % pay, 3 tests per payer | ~240 paid tests/month; worth adding Writing as the next paid module |
| **Optimistic** | 3,000 signups/month (tutor partners, TikTok/IG content), 10 % pay, 4 tests | ~1,200 paid tests/month; real-time premium and B2B become worth building |

Rule: **keep real-time hidden until its cost per test is measured** and priced (the old UI said 5 credits, which is probably right).

---

## 5. Timeline & phases

**[ASSUMPTION]** 1–2 developers part-time, starting Monday 7 Dec 2026. If you have more people, Phases 3 and 4 can run in parallel.

```
Dec 2026        Jan 2027        Feb 2027        Mar 2027   Apr 2027   May 2027   Jun 2027
|-- P0 --|
         |------ P1 ------|
                          |- P2 -|
                                 |------- P3 Writing -------|
                                                            |---- P4 Reading+Listening ----|
                                                                                           P5 →
```

### Phase 0 — Stabilize & secure · 7 Dec – 20 Dec 2026 (2 weeks)
Goal: nobody can get free credits, spend our API budget, or see wrong scores.
- JWT verification in all n8n webhooks; `user_id` from the token.
- Remove client-side `addCredits`; review RLS on `user_profiles`, `credit_transactions`, `test_sessions`, `exam_states`.
- Move the credit check + deduction into the server "start test" step.
- Key all scoring reads and writes by `session_id`; `crypto.randomUUID()`.
- Rate limiting on webhooks; remove remaining `console.log` calls.
- Move hardcoded webhook URLs into `n8n.config.js` / env vars.
- Export n8n workflows and the Supabase schema (tables, RLS, `deduct_credits`) into the repo so they're versioned.

**Exit:** the security checklist in `docs/security-review.md` is all green.

### Phase 1 — Speaking MVP complete · 21 Dec 2026 – 31 Jan 2027 (6 weeks, includes holidays)
Goal: the full S1–S4 journeys work end to end.
- Wk 1–2: result page per test (scores, feedback, transcript); test history; real dashboard data.
- Wk 2–3: scoring v1 — IELTS overall rounding, per-criterion feedback text, calibrate on 30–50 human-rated recordings.
- Wk 3–4: payments (provider + webhook + idempotent credit grant + receipts); new price packs.
- Wk 4–5: mic check, error recovery, partial-test handling, "Coming soon" for other skills, onboarding with a free first test.
- Wk 5–6: landing page, privacy/terms, analytics + error tracking, production hosting; **closed beta with 20–30 real learners**.

**Exit:** beta users complete ≥ 80 % of started tests; no critical bugs open; payment tested with real money.

### Phase 2 — Public launch · 1 Feb – 28 Feb 2027 (4 weeks)
- Fix beta feedback; tune the examiner prompt and scoring.
- Public launch + marketing (content, IELTS communities, 3–5 tutor partners).
- Track the MVP metrics in §3.5 weekly.
- Decide on real-time premium based on measured cost.

**Exit:** MVP success metrics measured for 4 weeks; go / adjust decision on Phase 3.

### Phase 3 — Writing module · Mar – Apr 2027 (8 weeks)
Writing is the cheapest skill to add with LLMs and the second-biggest pain point.
- Task 1 (chart/letter) and Task 2 (essay) prompt bank.
- Timed editor, word count, auto-save.
- Scoring on the four Writing criteria (TA/TR, CC, LR, GRA) with inline corrections.
- Calibrate on human-rated essays.

### Phase 4 — Reading & Listening · May – Jun 2027 (8 weeks)
These are content-heavy, not AI-heavy: auto-marked question types and band conversion tables.
- Question engine (MCQ, gap fill, matching, True/False/Not Given).
- Licensed or original passages and audio (budget for content creation).
- Raw score → band conversion.

### Phase 5 — Growth · from Jul 2027
- Full 4-skill mock test with one combined report.
- Personal study plan from weak criteria; daily practice and streaks.
- Teacher / course dashboard (B2B): classes, assigning tests, student reports.
- Subscription plan next to credit packs; mobile PWA.

---

## 6. Technical decisions to make

| Decision | Options | Recommendation |
|---|---|---|
| Payment provider | Stripe vs Midtrans / Xendit | If most users pay in IDR, Midtrans or Xendit (QRIS, GoPay, OVO); Stripe for international |
| Backend logic | Keep everything in n8n vs move money/credit logic to Supabase Edge Functions | Credits and payments in Supabase (RPC + Edge Functions, versioned in git); keep AI pipelines in n8n |
| Default test mode | Click-based vs real-time | Click-based for MVP; real-time as premium after cost is measured |
| Hosting | Vercel / Netlify / Cloudflare Pages | Any static host; Cloudflare Pages or Vercel |
| Testing | none today | Playwright smoke test for signup → test → result; run in CI on each push |

---

## 7. Open questions for you

1. Which market and currency first — Indonesia (IDR) or international (USD)?
2. Team size and hours per week? (This changes the timeline.)
3. Do you have access to IELTS-certified raters (or past band-scored recordings) for calibration?
4. Is real-time mode meant to be a premium product, or should it be dropped?
5. Is a B2B channel (courses, tutors) part of the plan from the start?
