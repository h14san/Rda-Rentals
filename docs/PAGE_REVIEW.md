# Page-by-page review (started 2026-12-02)

The owner and Claude go through every screen on the phone, in the order a
person meets them. For each page: open it, say what should change, write it
under **Changes**, mark it reviewed. Nothing is built until a whole side is
reviewed, so related changes are made together.

Status: `[ ]` not looked at · `[~]` changes agreed · `[x]` fine as it is

## Owner direction so far

- **A host's first screen is their own dashboard** (Today), never ID
  verification. The ID check comes late: at the end of posting, before the
  listing can go live (rule 9 still holds, it is only asked for later).

## 1. Getting in (everyone)

- [ ] Sign in — `(auth)/sign-in` — email, sends an 8-digit code
- [ ] Enter your code — `(auth)/verify`
- [ ] Profile setup — `(auth)/profile-setup` — name; rent, host or both
- [ ] One place or several — `host-setup` — hosts only

## 2. Renting side

- [ ] Explore — `(tabs)/index` — search pill, filters, grid / large / map
- [ ] Filters — `filters`
- [ ] Listing page — `listing/[id]` — photos, price card, facts, badges, Ask
- [ ] Photo gallery — opened from the listing page
- [ ] Landlord's public page — `user/[id]`
- [ ] Saved — `(tabs)/saved`
- [ ] Compare — `compare`
- [ ] Saved searches — `saved-searches`
- [ ] Book — `book/[listingId]` — date, length, note
- [ ] My bookings — `bookings`
- [ ] Rate a stay — `rate/[bookingId]`
- [ ] Messages (inbox) — `(tabs)/messages`
- [ ] Conversation — `conversation/[id]`
- [ ] Profile — `(tabs)/profile`
- [ ] Edit profile — `edit-profile` — name, language, delete account
- [ ] Notifications — `notifications`
- [ ] Notification settings — `notification-settings`
- [ ] Report — `report`
- [ ] My reports — `my-reports`
- [ ] Help — `help`, `help/[topic]`

## 3. Hosting side

- [ ] Switching sides — the door animation
- [~] Today (dashboard) — `(tabs)/today` — what is waiting, most urgent first
  - Changes: must be the first screen a host sees. ID verification is not
    pushed here before a listing exists (owner, 2026-12-02).
- [ ] Listings — `(tabs)/listings`
- [ ] Post a listing — `post` — one question per screen, saved drafts
  - Expected change: the ID check becomes the last step before submitting.
- [ ] Listing workspace — `manage/[id]`
- [ ] Edit listing — `listing/edit/[id]`
- [ ] Building — `building/[listingId]`
- [ ] Bookings — `(tabs)/host-bookings`
- [ ] Messages — `(tabs)/messages` (hosting conversations)
- [ ] Menu — `(tabs)/menu`
- [ ] Verify your ID — `verify-identity`

## 4. Staff (last, redesign stage 5)

Staff console, review queue, reports, users, listings, bookings, audit,
roles. Reviewed after both sides above.
