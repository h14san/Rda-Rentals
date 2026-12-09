# 6 · Implementation plan: from here to launch

Phases 0–4 and redesign stages 1–4 are built. Launch is without payments
(owner, 2026-12-04). Each stage ends with a **phone test the owner runs**;
the next stage starts only after the owner ticks it (owner, 2026-12-04).

| Stage | What you get | You provide | You sign off when |
|---|---|---|---|
| **0. Plan** | These six documents | Read them; pick the accent colour (doc 4) | All six boxes in `README.md` ticked |
| **1. Phone check of what's built** | Fixes from walking every screen in `PAGE_REVIEW.md` on a real Android phone (SDK 58 has not been checked screen by screen) | A phone with the dev build; 2 test accounts | Every screen in sections 1–3 of `PAGE_REVIEW.md` is `[x]` |
| **2. End-to-end on two phones** ⚠ riskiest | The full loop proved: post › ID › staff approve › search › chat › request › accept › confirm › address shown › rented › both reviews | Two phones, a staff account with an authenticator | You did the whole loop without help, and the address appeared only after Confirm |
| **3. Brand and staff screens** | Accent colour and logo applied; redesign stage 5 (staff console) | The logo | Ten screens look the same family; staff console reviewed |
| **4. Launch plumbing** | Custom email sender, support inbox, push working, Maps key, backups switched on | SMTP account, inbox, FCM/EAS credentials, Maps key, Supabase Pro | A sign-up email comes from Hano Homes; a message buzzes a locked phone; a backup is listed in Supabase |
| **5. Legal gate** | Privacy text updated to the final data-residency answer | Data-residency decision; NCSA registration | Written approval exists; first real ID upload allowed |
| **6. Pilot** | A store test track (Play internal testing / TestFlight) for a named group | 10 landlords and 10 renters in one area (gap analysis priority 1) | 5 real listings live and 1 real booking confirmed |
| **7. Store launch** | Public Play Store (then App Store) release | Store listings, screenshots, the privacy policy URL | The app installs from the store on a phone that never had the dev build |

## Why this order

- **Stage 2 is the riskiest part and comes first** among the building work:
  booking is where the address is released and masking ends. If that is
  wrong, private data reaches the wrong person, which the guide calls the
  one mistake you can't fix in an afternoon.
- **Brand before launch plumbing** so store screenshots are made once.
- **The legal gate comes before the pilot**, because the pilot is the first
  time a real ID is uploaded.
- **Payments come after launch** (Blueprint Phase 6). The booking confirm
  step is where they will slot in.

## Open, outside the build

From the gap analysis: the beachhead area, the first named users, pricing
and the revenue model. Stage 6 needs the first of these.
