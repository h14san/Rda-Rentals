# 3 · App flow

Every screen, and the order people meet them. `PAGE_REVIEW.md` is the
screen-by-screen checklist; this is the journeys. Walk each one on the phone.

## Getting in (everyone)

Open app › Sign in (email) › Enter the 8-digit code › Name, and "rent, host
or both" › (hosts) one place or several › Explore (renting) or Today
(hosting).

**When it goes wrong**
- Wrong code › an error under the box › type again, or Resend (after 60 s).
- Email doesn't arrive › Resend › (today, the test sender's hourly limit can
  block this; fixed by custom SMTP, doc 2).
- No connection › a round "offline" mark with Try again, on every list.

## Renting side: Explore · Saved · Messages · Profile

- **Find** › Explore › type in the search pill or open Filters › Show
  results › tap a card › Listing page.
- **Listing page** › Save · photos open the gallery · Ask about this place ›
  answer, or "Message the landlord" · landlord's name › their public page ·
  Report.
- **Book** › Request to book (or Book now) › move-in date, length, optional
  note › Sent › the conversation opens with the booking bar.
  - Request: landlord accepts within 72 h › you Confirm within 72 h ›
    exact address appears on the listing and in chat, numbers unmask.
  - Instant: confirmed at once if your profile and dates fit.
- **After the stay** › Bookings › Rate your stay.
- **Saved** › tap › listing · select 2–4 › Compare · saved searches › run
  one on Explore.
- **Profile** › Edit profile (name, language, delete account) · Bookings ·
  Notifications and their settings · My reports · Help · Switch to hosting.

**When it goes wrong**
- Listing taken while booking › "Could not book" with the reason › back to
  the listing; it has already left the feed, so Explore shows others.
- Request not answered in 72 h › expires, both told, the listing returns.
- Ask can't answer › says so, offers "Message the landlord".
- Typed a phone number in chat › it shows `•••` with "Why?" › help page.
- Blocked › sending is refused, with the same wording for both sides.

## Hosting side: Today · Listings · Bookings · Messages · Menu

- **Switch** › Profile › Switch to hosting › the door closes and opens on
  Today.
- **Post** › Listings › Post › one question per screen (type, area, rooms,
  rent, terms, photos, description, booking mode) › **verify ID** (first
  listing only; moving here from Today is agreed in `PAGE_REVIEW.md`, not
  built yet) › Send › In review.
- **Manage** › Listings › a listing › workspace › edit one section › Save ·
  pause · mark rented · building.
- **Respond** › Today or Bookings › a request › Accept or Decline · or open
  the chat first to ask questions.
- **Menu** › one place or several · notifications · help · switch to
  renting.

**When it goes wrong**
- App closed mid-post › the draft reopens where you stopped.
- Send fails (connection) › "Try again" re-sends only what didn't arrive.
- Photos cleared by the phone › dropped from the draft with a notice,
  before sending.
- Listing refused or changes requested › notification › workspace shows
  staff's note › edit › resubmit.
- Not confirmed for 23 days › warning › day 30 › paused › "Still available"
  republishes.
- Listing suspended › notification with staff's note › Help explains appeal
  (needs the support inbox, doc 2).

## Staff

Profile › Staff console › authenticator code › Review queue (IDs, listings)
· Reports · Users · Listings · Bookings · Audit · Roles (admin).

## Dead ends to check on the phone

- The appeal path ends at a support email that does not exist yet.
- Push notifications don't arrive until doc 2's credentials exist; the
  in-app list does work.
- Without a Maps key the map view and the listing map are hidden.
