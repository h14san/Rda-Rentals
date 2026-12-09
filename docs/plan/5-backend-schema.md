# 5 · Who sees what (backend schema, in plain English)

The rules below are enforced inside the database, not by the app, and are
tested by `npm run db:rls-check` on every change. "Staff" means a verifier
or admin who has entered their authenticator code.

| Record | What's stored | Who can see it | Who can change or delete it |
|---|---|---|---|
| Account (login) | Email (or phone later) | The person only | The person (delete account) |
| Profile | Name, language, join date. **No phone, no email** | Every signed-in user | The person |
| Listing | Title, rent, deposit, terms, area, rooms, description, an approximate point | Anyone, once published; the host always | The host (within the status rules); staff approve, refuse, suspend |
| Exact location ⚠ | Address, real map pin | The host; the renter of a **confirmed** booking; staff only while reviewing, logged each time | The host (a change sends it back to review) |
| Photos | Listing pictures | Same as the listing | The host |
| Building ⚠ | Which units share a building | The host only. Not staff | The host |
| ID documents ⚠⚠ | Photos of a landlord's ID | The uploader; staff, through 5-minute links | Nobody can replace one; deleted automatically 30 days after a decision (90 if unanswered) |
| Badges | What was checked ("ID checked", "Details reviewed") | Anyone | Staff decisions only |
| Conversation and messages | Text as stored (contacts masked before booking) | The two people in it | The sender sends; nobody edits |
| Original message text ⚠ | What was typed before masking | Nobody, except staff reading a reported conversation (logged) | Nobody |
| Booking | Dates, length, status. No free text | Renter, host, staff | Only through the booking steps; staff can cancel with a note |
| Reviews of places | Rating, text (masked), one reply | Anyone | Written once by the renter; staff can hide, logged |
| Reviews of renters | Rating, text | The renter, its author, staff, a host the renter is booking with | Written once by the host |
| Favourites, saved searches | What the person saved | The person only. Hosts see save **counts**, never who | The person |
| Reports | What was reported, why, the outcome | The reporter and staff. **Never the person reported** | Staff resolve |
| Suspensions and restrictions | When, and the note to the affected person | The affected person, staff. The acting staff member is not named to them | Staff |
| Notifications, push tokens | Event text, device token | The person only | The system writes them |
| Staff roles | Who is verifier or admin | The person; admins | Admins only; the last admin cannot be removed |
| Audit logs | Every staff decision and look | Staff only | Nobody; written automatically |

## How records link

A person has one profile and can host many listings. A listing has photos,
one exact location, and many bookings and conversations. A conversation is
one renter and one listing. A review belongs to one completed booking.

## Rules

- ⚠ marks sensitive data. ⚠⚠ marks identity documents.
- **Never stored:** card or bank details (no payments yet), landlord phone
  numbers, national ID numbers as text.
- **Deleting an account** removes the profile, files and listings; the other
  person in a conversation loses it too. Refused while a booking is live.
- **Open:** all of this is in Frankfurt, which Rwandan law requires
  authorisation for (doc 2, decision 4). No real ID uploads until settled.
- **Open:** no backups yet (doc 2, decision 1).
