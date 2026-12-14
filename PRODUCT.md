# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

FinJob is a two-sided jobs and services marketplace for Uzbekistan. One account can act on either side.

- **Clients** need a task done. They post a job (title, description, price, location, service type, up to 5 photos, a deadline), compare the offers they receive, pick one, pay through the platform, and rate the result.
- **Professionals (workers)** look for work that fits their skills. They browse and filter postings, send offers with their own price, deadline and note, agree on details in chat, do the work, and build a rating and track record.
- **Admins** run the platform: they review reports, refunds and appeals, moderate users and postings, set the platform commission, and watch finances.

The work is both local in-person tasks (where location and the map matter) and remote freelance work, in equal measure. Visitors can browse without an account; posting, sending offers, chatting and paying need one.

## Product Purpose

FinJob brings clients and service providers together and keeps the whole agreement in one place: posting, offers, chat, payment, completion and rating. Success is a job that goes from posting to a confirmed result with both sides paid or refunded fairly and both sides rated honestly.

## Positioning

FinJob competes with the informal ways people find work and workers today: Telegram groups, OLX listings and word of mouth. What those cannot offer, and FinJob must keep true:

1. **Protected payment.** The client pays from their FinJob wallet; the money is held on the platform until the job is completed, then released to the worker. If a problem comes up while it is held, a report leads to admin review and a refund if needed.
2. **Ratings and track record.** Both sides rate each other after every completed job. Public profiles, work history, completed-job statistics, badges and a leaderboard show who is reliable.
3. **Built for Uzbekistan.** Uzbek-first interface, Payme wallet top-ups, local locations.
4. **Moderation and fair rules.** Reports, admin review, appeals and clear community rules (honesty, respect, safety, fairness).

## Operating Context

- Used on desktop and on phones; narrow-screen layouts are an active concern (job details sit below the job list on phones).
- Money flows through a FinJob wallet topped up via Payme hosted checkout. FinJob does not store card details.
- Sign-up is free, by email confirmation code or Google account.
- Deadlines drive reminders; an expired posting stops accepting offers.
- Development follows `PROJECT_ROADMAP.md`, with a full stabilization and regression pass after every phase.

## Capabilities and Constraints

- **Languages:** Uzbek (default), Russian, English. Every user-facing string goes through the i18n catalogs in all three languages (`frontend/src/i18n/locales/`, `backend/locales/`).
- **Shipped:** job posting and editing, offers/proposals, search and filters (category, price, rating, location, status), favorites and saved searches, recommendations, professional profiles with portfolio and badges, conversations with unread counts and attachments, wallet and protected payments, ratings, leaderboard, reports, appeals, admin panel, legal pages and FAQ.
- **Stack in place:** React 18 + Vite frontend (deployed on Vercel), Python backend (deployed on Railway), Leaflet map picker.
- **Pricing model:** the platform keeps a commission (set by admins as a percentage) taken from the payment when a job is completed. It is not added on top. Wallet top-ups and withdrawals carry no fee.
- **Terminology:** client, professional/worker, job/posting, offer, protected payment, wallet, report, appeal, leaderboard, "Edited", "Expired".
- **Not yet real:** Payme runs in test mode (verified only against mocks); withdrawals are requests that an admin pays out by hand (no automatic card payout); Payme reversals are not handled automatically; legal approval of stored balances and escrow is pending. Do not present these as live.

## Brand Commitments

- Name: **FinJob**. Logo mark: `frontend/src/assets/logo-mark.png`; favicons and app icons in `frontend/public/`.
- Voice, as shipped in the current copy: plain, friendly and direct; addresses the user as "you"; short sentences; explains rules and money clearly without legal jargon.

## Evidence on Hand

- Real product copy in three languages, including landing, FAQ, terms, privacy and community rules.
- No real users, testimonials, reviews, usage numbers, case studies or press yet. The product is pre-launch, in testing. Do not invent any of these.

## Product Principles

1. **Money safety is visible.** Wherever money moves, the user can see where it is, who holds it, what the fee is, and what happens next.
2. **Trust is earned in the open.** Reputation comes from real completed jobs and two-way ratings; never fake or inflate it.
3. **Uzbek first, never Uzbek only.** Design and copy work in Uzbek first and hold up in Russian and English.
4. **One account, both sides.** Switching between hiring and working stays simple.
5. **Honest about what is live.** Test-mode features say so; nothing claims more than the product does.
