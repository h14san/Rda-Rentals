# 1 · Product requirements: Hano Homes, launch version

## Goal

People in Kigali find a long-term rental, talk to the landlord and book it,
inside one app, without a broker and without their phone number being
passed around.

## Who uses it

- **Renters** looking for a place to live.
- **Landlords (hosts)** with one place or several.
- **Hano staff**, who check IDs and listings and handle reports.

One account can rent and host. Switching sides is a button, not a second
account.

## Features in the launch version

All of these are built. "Done when" is what you check on the phone.

| Feature | Who uses it | Done when |
|---|---|---|
| Sign in with an emailed code | Everyone | A new email gets an 8-digit code and lands in the app; no password exists |
| Set up a profile | Everyone | Name entered, "rent / host / both" chosen, the right tabs appear |
| Browse and search | Renter | Explore shows live listings as a grid, large cards or a map; typing "2 bedroom in Kimihurura under 300k" sets the filters |
| Filters and sort | Renter | Price, type, bedrooms, area, furnished and more narrow the list; the count matches |
| Listing page | Renter | Photos, rent, deposit, availability, facts and badges show; the map shows a 500 m circle, never the exact pin |
| Ask about this place | Renter | A question about the listing is answered only from its details, or says "message the landlord" |
| Save and compare | Renter | A saved listing stays on Saved, shows a price drop; 2–4 can be compared on one screen |
| Saved searches with alerts | Renter | A new listing matching a saved search sends a notification |
| Chat | Both | Messages arrive; a phone number or email typed before booking shows as `•••` |
| Block and report | Both | A blocked person cannot message; a report reaches staff and the reporter sees the outcome |
| Post a listing | Host | One question per screen; a half-finished listing survives closing the app; it arrives in review |
| ID verification | Host | ID photos uploaded (to move to the end of posting, agreed 2026-12-02, not built yet); nothing goes public until staff approve |
| Listing workspace and editing | Host | Rent, terms and description change at once; changing location or photos sends it back to review |
| Buildings | Host (several places) | Units can be grouped by building; only the host sees the grouping |
| Today dashboard | Host | Waiting requests, expiring items and incomplete listings appear, most urgent first |
| Request to Book and Instant Book | Both | Landlord picks the mode; a request expires after 72 h; confirming reveals the exact address to that renter only |
| Reviews both ways | Both | After a completed stay the renter reviews the place, the landlord reviews the renter, the landlord can reply once |
| Notifications | Everyone | Every event appears in the in-app list (push to the phone needs the owner's credentials, see doc 2) |
| French | Everyone | Switching language in Edit profile turns the screens French |
| Help and safety pages | Everyone | Every page describes what the app actually does |
| Delete my account | Everyone | Account and its files are gone; refused while a booking is in progress |
| Staff console | Staff | Staff (with a second-factor code) review IDs and listings, handle reports, suspend, look up users and bookings |
| Stale listings pause | Host | A listing not confirmed for 30 days is paused, with a warning at day 23 |

## Not in this version (owner, 2026-12-04)

- **Payments.** Renter and landlord settle rent and deposit between
  themselves after booking. Designed for, built later (Blueprint Phase 6).
- Paid placement ("Featured"), agencies, digital rental contracts,
  property management.
- AI matching and AI-written descriptions. The general Ask assistant tab.
- A viewing scheduler. Viewings are arranged in chat.
- Phone-number sign-in (built, switched off until Pindo is set up).
- A website. Hano Homes is a phone app (Android and iPhone).
- Anywhere outside Kigali.

## Rules that every feature keeps

No landlord phone or email on a listing. No exact address or pin before a
confirmed booking. Badges say exactly what was checked. A landlord's ID is
checked before anything goes public. The AI never invents facts or makes
decisions. Reviews only follow a real completed stay. (Blueprint §68, all 16
in `CLAUDE.md`.)
