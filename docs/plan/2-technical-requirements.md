# 2 · Technical requirements

| Area | Choice | Why, in plain English |
|---|---|---|
| The app | Expo (React Native), SDK 58 | One codebase for Android and iPhone |
| Store builds | EAS Build and Submit, package `rw.hanohomes.app` | Builds and uploads to the stores without a Mac; the package name can never change after release |
| Database, logins, files | Supabase (Postgres), Frankfurt (eu-central-1) | One service for data, sign-in, photos and the rules about who sees what |
| Who sees what | Database row rules (RLS), checked by `npm run db:rls-check` | The app can be taken apart; the rules live where it can't reach |
| Signing in | Emailed 8-digit code; staff add an authenticator app | No passwords to forget or leak |
| AI (search, "Ask about this place") | Google Gemini, called only from server functions | Free tier; the key never ships inside the app |
| Maps | Google Maps | Needs a Maps key restricted to `rw.hanohomes.app` (left off for now, 2026-12-03) |
| Push notifications | Expo Push + Firebase (Android) | Built; waits for the EAS project id and FCM key |
| Text messages (future sign-in) | Pindo | Rwandan sender; built and switched off |
| Scheduled jobs | Postgres `pg_cron` | Booking expiry, stale listings, nightly deletion of old ID photos |
| Tests | Jest unit tests + the RLS check, run in GitHub CI | Every push is typechecked, linted and tested |
| Backups | **Not decided. Decide at launch** (owner, 2026-12-04) | While only demo data exists nothing is lost; see below |

## Connects to

Google (Gemini, Maps, Firebase), Expo (push and builds), Pindo (SMS, later),
an email sender (SMTP, not set up yet). No payment provider in this version.

## Decisions still needed before real users

1. **Backups.** The free Supabase plan keeps no restorable backup and pauses
   idle projects. Recommendation at launch: Supabase Pro (about $25/month,
   daily backups kept 7 days). Must be settled before the first real listing.
2. **Email sender.** The built-in sender manages a couple of emails an hour
   and still says "Rwanda Rentals". Real sign-ups need custom SMTP (e.g. a
   transactional email service) under a Hano Homes address.
3. **Support inbox.** Appeals and deletion requests need a monitored address
   (`EXPO_PUBLIC_SUPPORT_EMAIL`).
4. **Data residency.** Rwandan law needs authorisation to store personal data
   abroad. Data is in Frankfurt; Gemini runs outside Rwanda. No real ID may be
   uploaded until this is settled.
5. **Credentials only the owner can create**: EAS/FCM for push, the Maps key,
   Pindo for SMS.
