-- RLS verification.
--
-- The anon key ships inside the mobile bundle, so RLS is the only thing
-- standing between one landlord and another's data. This script proves the
-- policies actually hold by impersonating each user via request.jwt.claims,
-- exactly as PostgREST does.
--
-- Requires supabase/seed.sql to have been run first.
--   psql "$DATABASE_URL" -f supabase/rls_check.sql
--
-- Every check raises an exception on failure, so a clean run means all passed.
-- Wrapped in a transaction that always rolls back: it writes nothing.

begin;

-- Contact masking fixtures. Pure functions, so no impersonation is needed.
-- The traps are the false positives: a price or a date read as a phone number
-- would make every conversation about rent unreadable.
do $mask$
declare
  s text;
  must_mask text[] := array[
    '0788123456',
    'Call me on 0788123456 please',
    '078 812 3456',
    '0788 123 456',
    '07.88.12.34.56',
    '0722-123-456',
    '+250788123456',
    '+250 788 123 456',
    '250788123456',
    '250 788 123 456',
    'my number is 788123456',
    'or 788 123 456 after six',
    '788-123-456',
    '+254 712 345 678',
    'write to me.name+rent@example.co.rw',
    'dial *182*1*1*0788123456*5000# now',
    'use *182# to pay'
  ];
  must_keep text[] := array[
    '250,000 RWF',
    '250 000 RWF',
    'Rent is 250000 RWF per month',
    'The deposit is 780000',
    'Available from 2026-11-15',
    'I can visit on 15/07/2026',
    '15-07-2026 at 10:30',
    '2 bedrooms, 3 bathrooms, 120 m2',
    'between 300000 and 350000',
    '730000 or 800000',
    'KG 123 St, near the market',
    'Call me after 7',
    'Is 7 pm ok? I finish at 6:30',
    'the room is 3 * 4 metres',
    'Rent is 780000 800 for security',
    '780 000 or 800 000'
  ];
  must_flag text[] := array[
    'see https://example.com/house',
    'www.cheap-houses.rw has more',
    'look at myhouse.com',
    'Please send money first',
    'Pay first and I will send the address',
    'whatsapp me',
    'ohereza amafaranga kuri momo',
    'Banza wishyure',
    'il faut payer d''abord',
    'envoyer l''argent par virement'
  ];
  must_not_flag text[] := array[
    'Is the house still available?',
    'How much is the deposit?',
    'I can come on Monday at 10.',
    'Rent is 250.000 per month',
    'Murakoze, nzaza ejo'
  ];
begin
  foreach s in array must_mask loop
    if public.mask_contact_details(s) !~ '•••'
       or public.mask_contact_details(s) ~ '\d{3}'
       or public.mask_contact_details(s) ~ '@' then
      raise exception 'FAIL: contact details survived masking: "%" -> "%"',
        s, public.mask_contact_details(s);
    end if;
  end loop;

  foreach s in array must_keep loop
    if public.mask_contact_details(s) <> s then
      raise exception 'FAIL: masking changed an innocent message: "%" -> "%"',
        s, public.mask_contact_details(s);
    end if;
  end loop;

  foreach s in array must_flag loop
    if not public.message_is_suspicious(s) then
      raise exception 'FAIL: not flagged: "%"', s;
    end if;
  end loop;

  foreach s in array must_not_flag loop
    if public.message_is_suspicious(s) then
      raise exception 'FAIL: an innocent message was flagged: "%"', s;
    end if;
  end loop;
end;
$mask$;

do $check$
declare
  user_a uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  user_b uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
  -- Verification staff. Created below and rolled back with everything else,
  -- so the check does not depend on the seed having a staff account.
  user_c uuid := 'aaaaaaaa-0000-4000-8000-0000000000c3';
  a_case uuid;
  b_case uuid;
  b_listing uuid;
  a_report uuid;
  b_report uuid;
  v_status text;
  conv uuid;
  a_message uuid;
  b_message uuid;
  m_report uuid;
  transcript jsonb;
  user_d uuid := 'aaaaaaaa-0000-4000-8000-0000000000d4';
  booking uuid;
  completed_booking uuid;
  the_review uuid;
  a_active_listing uuid;
  a_draft_listing uuid;
  visible int;
  affected int;
  approx_lat double precision;
begin
  -- Look these up as the table owner, before dropping into a restricted role.
  select id into a_active_listing
  from public.listings
  where owner_id = user_a and status = 'published'
  limit 1;

  select id into a_draft_listing
  from public.listings
  where owner_id = user_a and status = 'draft'
  limit 1;

  if a_active_listing is null or a_draft_listing is null then
    raise exception 'Seed data missing. Run supabase/seed.sql first.';
  end if;

  if not exists (
    select 1 from public.listing_locations where listing_id = a_active_listing
  ) then
    raise exception 'Seed data missing a location for listing %.', a_active_listing;
  end if;

  -- The approximate point must exist and must not equal the real one. Checked
  -- as owner: a trigger that silently copied the exact pin would pass every
  -- visibility check below.
  if exists (
    select 1 from public.listings l
    join public.listing_locations p on p.listing_id = l.id
    where l.id = a_active_listing
      and (l.approx_latitude is null
           or (l.approx_latitude = p.latitude and l.approx_longitude = p.longitude))
  ) then
    raise exception 'FAIL: approximate point missing or identical to the exact pin.';
  end if;

  -- Verification fixtures, as the table owner: a staff account, and an open
  -- identity case for A with one evidence row and its storage object. B starts
  -- with no identity badge, whatever the seed did.
  insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', user_c,
          'authenticated', 'authenticated', 'rls.check.staff@example.com', now(), now())
  on conflict (id) do nothing;
  insert into public.user_roles (user_id, role) values (user_c, 'verifier')
  on conflict do nothing;

  -- An admin, for the role checks. Rolled back like the verifier.
  insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', user_d,
          'authenticated', 'authenticated', 'rls.check.admin@example.com', now(), now())
  on conflict (id) do nothing;
  insert into public.user_roles (user_id, role) values (user_d, 'admin')
  on conflict do nothing;

  delete from public.profile_badges where profile_id = user_b;
  delete from public.verification_cases where profile_id in (user_a, user_b)
    and status in ('submitted', 'changes_requested');

  insert into public.verification_cases (subject_type, profile_id)
  values ('landlord', user_a) returning id into a_case;
  insert into public.verification_evidence (case_id, kind, storage_path)
  values (a_case, 'id_document', user_a || '/' || a_case || '/rls-check.jpg');
  insert into storage.objects (bucket_id, name, owner)
  values ('verification-evidence', user_a || '/' || a_case || '/rls-check.jpg', user_a);
  -- A listing photo of A's. The bucket is public, so the photo itself is
  -- served by URL; what must not work is listing the bucket.
  insert into storage.objects (bucket_id, name, owner)
  values ('listing-images', user_a || '/rls-check/photo.jpg', user_a);

  -- Become user B.
  set local role authenticated;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  -- B, signed in, cannot touch the evidence purge either.
  begin
    perform public.mark_evidence_purged(array[gen_random_uuid()]);
    raise exception 'FAIL: a signed-in user can mark documents as deleted.';
  exception
    when insufficient_privilege then null;
  end;

  -- 1. B can see A's PUBLISHED listing (the feed must work across landlords).
  select count(*) into visible from public.listings where id = a_active_listing;
  if visible <> 1 then
    raise exception 'FAIL: user B cannot see user A''s published listing.';
  end if;

  -- 2. B must NOT see A's DRAFT listing.
  select count(*) into visible from public.listings where id = a_draft_listing;
  if visible <> 0 then
    raise exception 'FAIL: user B can see user A''s draft listing.';
  end if;

  -- 3. B must NOT be able to update A's listing. RLS filters the rows rather
  --    than raising, so the proof is that zero rows were affected.
  update public.listings set price_rwf = 1 where id = a_active_listing;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: user B updated user A''s listing (% rows).', affected;
  end if;

  -- 4. B must NOT be able to delete A's listing.
  delete from public.listings where id = a_active_listing;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: user B deleted user A''s listing (% rows).', affected;
  end if;

  -- 5. B must NOT be able to write to A's profile.
  update public.profiles set full_name = 'hijacked' where id = user_a;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: user B modified user A''s profile.';
  end if;

  -- 5b. B must NOT see A's exact location (Blueprint rules 3/4), but MUST
  --     see the approximate point the map draws.
  select count(*) into visible
  from public.listing_locations where listing_id = a_active_listing;
  if visible <> 0 then
    raise exception 'FAIL: user B can read user A''s exact location.';
  end if;

  select approx_latitude into approx_lat
  from public.listings where id = a_active_listing;
  if approx_lat is null then
    raise exception 'FAIL: user B cannot see the approximate point.';
  end if;

  -- 5c. B must NOT be able to plant a location on A's listing.
  update public.listing_locations set latitude = 0 where listing_id = a_active_listing;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: user B moved user A''s pin.';
  end if;

  -- 6. B must NOT be able to insert a listing owned by A.
  begin
    insert into public.listings (owner_id, title, price_rwf, property_type, status)
    values (user_a, 'Forged listing', 100000, 'studio', 'draft');
    raise exception 'FAIL: user B inserted a listing owned by user A.';
  exception
    when insufficient_privilege then null;  -- expected: with-check violation
  end;

  -- 7. B CAN write its own listing (the policies must not be so tight that the
  --    app stops working).
  insert into public.listings (owner_id, title, price_rwf, property_type, status)
  values (user_b, 'B own listing', 100000, 'studio', 'draft');

  update public.listings set price_rwf = 120000
  where owner_id = user_b and title = 'B own listing';
  get diagnostics affected = row_count;
  if affected <> 1 then
    raise exception 'FAIL: user B cannot update its own listing.';
  end if;

  -- Give it an exact location while it is still a draft, for the booking
  -- checks in step 21: the address must stay private until a booking is
  -- confirmed, and there has to be an address for that to mean anything.
  insert into public.listing_locations (listing_id, address, latitude, longitude)
  select id, 'KG 1 Ave, house 12', -1.9500, 30.0600
  from public.listings where owner_id = user_b and title = 'B own listing';

  -- 7b. A landlord cannot skip moderation (rule 9). A draft goes to review,
  --     never straight to published; suspending or approving is staff-only.
  begin
    update public.listings set status = 'published'
    where owner_id = user_b and title = 'B own listing';
    raise exception 'FAIL: user B published a draft without review.';
  exception
    when insufficient_privilege then null;
  end;

  update public.listings set status = 'pending_review'
  where owner_id = user_b and title = 'B own listing'
  returning id into b_listing;

  if b_listing is null then
    raise exception 'FAIL: user B cannot submit its own draft for review.';
  end if;

  select count(*) into visible
  from public.verification_cases
  where listing_id = b_listing and subject_type = 'listing' and status = 'submitted';
  if visible <> 1 then
    raise exception 'FAIL: submitting for review opened % cases, expected 1.', visible;
  end if;

  begin
    update public.listings set status = 'suspended'
    where owner_id = user_b and title = 'B own listing';
    raise exception 'FAIL: user B set its own listing to suspended.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.listings (owner_id, title, price_rwf, property_type, status)
    values (user_b, 'Born published', 100000, 'studio', 'published');
    raise exception 'FAIL: user B inserted a listing that skipped draft.';
  exception
    when insufficient_privilege then null;
  end;

  -- 7c. Availability confirmation is stamped with the server clock.
  update public.listings set availability_confirmed_at = '2100-01-01'
  where owner_id = user_b and title = 'B own listing';
  if exists (
    select 1 from public.listings
    where owner_id = user_b and title = 'B own listing'
      and availability_confirmed_at > now() + interval '1 minute'
  ) then
    raise exception 'FAIL: a client-supplied availability date was stored.';
  end if;

  -- 7d. Status history: B reads its own, never A's.
  select count(*) into visible
  from public.listing_status_history h
  join public.listings l on l.id = h.listing_id
  where l.owner_id = user_b and l.title = 'B own listing';
  if visible < 2 then
    raise exception 'FAIL: user B cannot read its own status history (% rows).', visible;
  end if;

  select count(*) into visible
  from public.listing_status_history where listing_id = a_active_listing;
  if visible <> 0 then
    raise exception 'FAIL: user B can read user A''s status history.';
  end if;

  -- 7e. Favorites: B saves A's published listing and still sees it after A
  --     marks it rented; B cannot save a listing that is not published, and
  --     cannot read anyone else's favorites.
  insert into public.favorites (user_id, listing_id) values (user_b, a_active_listing);

  if not exists (
    select 1 from public.favorites
    where user_id = user_b and listing_id = a_active_listing and price_at_save is not null
  ) then
    raise exception 'FAIL: favorite was not saved with its price.';
  end if;

  begin
    insert into public.favorites (user_id, listing_id) values (user_b, a_draft_listing);
    raise exception 'FAIL: user B favorited a draft listing.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.favorites (user_id, listing_id) values (user_a, a_active_listing);
    raise exception 'FAIL: user B created a favorite for user A.';
  exception
    when insufficient_privilege then null;
  end;

  -- Become A for a moment to mark the listing rented, then back to B.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );
  update public.listings set status = 'rented' where id = a_active_listing;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  select count(*) into visible from public.listings where id = a_active_listing;
  if visible <> 1 then
    raise exception 'FAIL: a favorited listing vanished once it was rented.';
  end if;

  -- 10. Verification, as B: another landlord's case, documents and roles are
  --     invisible; badges, roles and decisions cannot be forged.
  select count(*) into visible from public.verification_cases where profile_id = user_a;
  if visible <> 0 then
    raise exception 'FAIL: user B can read user A''s verification case.';
  end if;

  select count(*) into visible from public.verification_evidence where case_id = a_case;
  if visible <> 0 then
    raise exception 'FAIL: user B can read user A''s evidence rows.';
  end if;

  select count(*) into visible from storage.objects
  where bucket_id = 'verification-evidence' and name like user_a || '/%';
  if visible <> 0 then
    raise exception 'FAIL: user B can read user A''s identity documents.';
  end if;

  select count(*) into visible from storage.objects
  where bucket_id = 'listing-images' and name like user_a || '/%';
  if visible <> 0 then
    raise exception 'FAIL: user B can list user A''s listing photos.';
  end if;

  -- The daily AI allowance: 50 calls, then refused. All rolled back.
  for i in 1..50 loop
    if not public.consume_ai_call() then
      raise exception 'FAIL: AI call % of 50 was refused.', i;
    end if;
  end loop;
  if public.consume_ai_call() then
    raise exception 'FAIL: the 51st AI call of the day was allowed.';
  end if;
  select count(*) into visible from public.ai_usage;
  if visible <> 0 then
    raise exception 'FAIL: user B can read the AI usage table.';
  end if;

  select count(*) into visible from public.user_roles where user_id = user_c;
  if visible <> 0 then
    raise exception 'FAIL: user B can see who the staff are.';
  end if;

  select count(*) into visible from public.verification_cases where listing_id = b_listing;
  if visible <> 1 then
    raise exception 'FAIL: user B cannot read its own listing''s case.';
  end if;

  begin
    insert into public.profile_badges (profile_id, kind) values (user_b, 'identity_checked');
    raise exception 'FAIL: user B gave itself an identity badge.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.listing_badges (listing_id, kind) values (b_listing, 'existence_checked');
    raise exception 'FAIL: user B gave its listing a badge.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.user_roles (user_id, role) values (user_b, 'admin');
    raise exception 'FAIL: user B made itself an admin.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.verification_evidence (case_id, kind, storage_path)
    values (a_case, 'other', user_b || '/' || a_case || '/planted.jpg');
    raise exception 'FAIL: user B added evidence to user A''s case.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.decide_verification(a_case, 'approved');
    raise exception 'FAIL: user B decided a verification case.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform * from public.staff_listing_location(b_listing);
    raise exception 'FAIL: user B called the staff location function.';
  exception
    when insufficient_privilege then null;
  end;

  b_case := public.request_identity_verification();
  if b_case is null then
    raise exception 'FAIL: user B cannot open an identity case.';
  end if;

  -- 11. Verification, as C (staff).
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );

  select count(*) into visible from public.listings where id = b_listing;
  if visible <> 1 then
    raise exception 'FAIL: staff cannot see a listing waiting for review.';
  end if;

  select count(*) into visible from public.verification_evidence where case_id = a_case;
  if visible <> 1 then
    raise exception 'FAIL: staff cannot see submitted evidence.';
  end if;

  select count(*) into visible from storage.objects
  where bucket_id = 'verification-evidence' and name like user_a || '/%';
  if visible <> 1 then
    raise exception 'FAIL: staff cannot read submitted documents.';
  end if;

  -- Staff still cannot read exact locations directly; only via the function,
  -- which logs the look.
  select count(*) into visible from public.listing_locations where listing_id = b_listing;
  if visible <> 0 then
    raise exception 'FAIL: staff read listing_locations directly.';
  end if;

  perform * from public.staff_listing_location(b_listing);
  select count(*) into visible from public.verification_events e
  join public.verification_cases c on c.id = e.case_id
  where c.listing_id = b_listing and e.action = 'viewed_location';
  if visible <> 1 then
    raise exception 'FAIL: a staff look at an exact location was not logged.';
  end if;

  -- Rule 9: the listing cannot be approved before its landlord is checked.
  begin
    perform public.decide_verification(
      (select id from public.verification_cases where listing_id = b_listing),
      'approved', null, array['existence_checked']);
    raise exception 'FAIL: a listing was approved before its landlord''s identity.';
  exception
    when raise_exception then
      if sqlerrm not like '%identity before approving%' then raise; end if;
  end;

  begin
    perform public.decide_verification(b_case, 'rejected', '');
    raise exception 'FAIL: a case was refused without a note.';
  exception
    when invalid_parameter_value then null;
  end;

  perform public.decide_verification(b_case, 'approved');
  if not exists (
    select 1 from public.profile_badges where profile_id = user_b and kind = 'identity_checked'
  ) then
    raise exception 'FAIL: approving identity did not record the badge.';
  end if;

  perform public.decide_verification(
    (select id from public.verification_cases where listing_id = b_listing),
    'approved', null, array['existence_checked', 'authorization_checked']);

  if not exists (
    select 1 from public.listings where id = b_listing and status = 'published'
  ) then
    raise exception 'FAIL: an approved listing was not published.';
  end if;

  select count(*) into visible from public.listing_badges where listing_id = b_listing;
  if visible <> 2 then
    raise exception 'FAIL: approving recorded % listing badges, expected 2.', visible;
  end if;

  begin
    perform * from public.staff_listing_location(b_listing);
    raise exception 'FAIL: staff read a location with no open review.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.decide_verification(b_case, 'rejected', 'second thoughts');
    raise exception 'FAIL: a decided case was decided again.';
  exception
    when raise_exception then
      if sqlerrm not like '%already been decided%' then raise; end if;
  end;

  -- Staff cannot approve themselves.
  begin
    perform public.decide_verification(public.request_identity_verification(), 'approved');
    raise exception 'FAIL: a reviewer approved their own identity.';
  exception
    when insufficient_privilege then null;
  end;

  -- 13. Reports and moderation.
  --     As B: report A's listing (B can see it, having saved it).
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  -- Staff fields are reset whatever the client sends.
  insert into public.reports (reporter_id, target_type, target_id, reason, status, severity)
  values (user_b, 'listing', a_active_listing, 'scam', 'resolved', 'high')
  returning id into a_report;

  if not exists (
    select 1 from public.reports
    where id = a_report and status = 'open' and severity is null
  ) then
    raise exception 'FAIL: a reporter set the status or severity of their own report.';
  end if;

  begin
    insert into public.reports (reporter_id, target_type, target_id, reason)
    values (user_b, 'listing', a_active_listing, 'incorrect_price');
    raise exception 'FAIL: user B reported the same listing twice.';
  exception
    when unique_violation then null;
  end;

  begin
    insert into public.reports (reporter_id, target_type, target_id, reason)
    values (user_a, 'user', user_c, 'scam');
    raise exception 'FAIL: user B filed a report in user A''s name.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.reports (reporter_id, target_type, target_id, reason, note)
    values (user_b, 'user', user_a, 'other', '   ');
    raise exception 'FAIL: an "other" report was accepted without a note.';
  exception
    when invalid_parameter_value then null;
  end;

  begin
    insert into public.reports (reporter_id, target_type, target_id, reason)
    values (user_b, 'listing', b_listing, 'scam');
    raise exception 'FAIL: user B reported its own listing.';
  exception
    when insufficient_privilege then null;
  end;

  -- A listing B cannot see cannot be reported, so reporting is not a probe.
  begin
    insert into public.reports (reporter_id, target_type, target_id, reason)
    values (user_b, 'listing', a_draft_listing, 'scam');
    raise exception 'FAIL: user B reported a listing it cannot see.';
  exception
    when no_data_found then null;
  end;

  update public.reports set status = 'dismissed' where id = a_report;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: a reporter changed a report directly.';
  end if;

  delete from public.reports where id = a_report;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: a reporter deleted a report.';
  end if;

  begin
    perform public.triage_report(a_report, 'high');
    raise exception 'FAIL: user B triaged a report.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.resolve_report(a_report, 'resolved', 'done');
    raise exception 'FAIL: user B resolved a report.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.moderate_listing(a_active_listing, 'suspend', 'because');
    raise exception 'FAIL: user B suspended a listing.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.restrict_account(user_a, 'suspend', 'because');
    raise exception 'FAIL: user B suspended an account.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.account_restrictions (user_id, note) values (user_a, 'forged');
    raise exception 'FAIL: user B wrote an account restriction.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.moderation_events (action, subject_type, subject_id)
    values ('forged', 'user', user_a);
    raise exception 'FAIL: user B wrote to the moderation log.';
  exception
    when insufficient_privilege then null;
  end;

  --     As A: the reported party sees no trace of the report.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );

  select count(*) into visible from public.reports;
  if visible <> 0 then
    raise exception 'FAIL: user A can read a report made about its listing.';
  end if;

  --     As C (staff): triage, then suspend through the report.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );

  perform public.triage_report(a_report, 'high');
  if not exists (
    select 1 from public.reports
    where id = a_report and status = 'in_review' and severity = 'high'
  ) then
    raise exception 'FAIL: triage did not record severity and in_review.';
  end if;

  begin
    perform public.moderate_listing(a_active_listing, 'suspend', '  ', a_report);
    raise exception 'FAIL: a listing was suspended without a note.';
  exception
    when invalid_parameter_value then null;
  end;

  perform public.moderate_listing(a_active_listing, 'suspend', 'Reported as a scam.', a_report);

  if not exists (
    select 1 from public.reports
    where id = a_report and status = 'resolved' and action_taken = 'listing_suspended'
  ) then
    raise exception 'FAIL: suspending through a report did not resolve it.';
  end if;

  select count(*) into visible from public.moderation_events
  where subject_type = 'listing' and subject_id = a_active_listing
    and action = 'listing_suspend' and actor = user_c and report_id = a_report;
  if visible <> 1 then
    raise exception 'FAIL: the suspension was not logged (% rows).', visible;
  end if;

  --     As B: the saved listing is gone, and the report shows its result.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  select count(*) into visible from public.listings where id = a_active_listing;
  if visible <> 0 then
    raise exception 'FAIL: a suspended listing is still visible to someone who saved it.';
  end if;

  select count(*) into visible from public.reports
  where id = a_report and status = 'resolved';
  if visible <> 1 then
    raise exception 'FAIL: user B cannot read the result of its own report.';
  end if;

  select count(*) into visible from public.moderation_events;
  if visible <> 0 then
    raise exception 'FAIL: user B can read the moderation log.';
  end if;

  select count(*) into visible from public.listing_suspensions;
  if visible <> 0 then
    raise exception 'FAIL: user B can read why user A''s listing was suspended.';
  end if;

  --     As A: reads the reason, cannot lift it, and is not told who did it.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );

  select count(*) into visible from public.listing_suspensions
  where listing_id = a_active_listing and lifted_at is null;
  if visible <> 1 then
    raise exception 'FAIL: user A cannot read why its listing was suspended.';
  end if;

  begin
    update public.listings set status = 'published' where id = a_active_listing;
    raise exception 'FAIL: user A lifted its own suspension.';
  exception
    when insufficient_privilege then null;
  end;

  select count(*) into visible from public.listing_status_history
  where listing_id = a_active_listing and to_status = 'suspended' and changed_by is not null;
  if visible <> 0 then
    raise exception 'FAIL: the status history names the staff member who suspended.';
  end if;

  --     As C: restore returns it to what it was (rented), never to published.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );

  perform public.moderate_listing(a_active_listing, 'restore', 'Checked, it is genuine.');
  select status into v_status from public.listings where id = a_active_listing;
  if v_status <> 'rented' then
    raise exception 'FAIL: restore put the listing in %, expected rented.', v_status;
  end if;

  begin
    perform public.restrict_account(user_c, 'suspend', 'self');
    raise exception 'FAIL: staff restricted their own account.';
  exception
    when insufficient_privilege then null;
  end;

  --     Restrict B. Its published listing leaves public reads; B keeps its own.
  perform public.restrict_account(user_b, 'suspend', 'Repeated misleading listings.');

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );

  select count(*) into visible from public.listings where id = b_listing;
  if visible <> 0 then
    raise exception 'FAIL: a suspended account''s listing is still public.';
  end if;

  select count(*) into visible from public.account_restrictions;
  if visible <> 0 then
    raise exception 'FAIL: user A can read user B''s restriction.';
  end if;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  select count(*) into visible from public.listings where id = b_listing;
  if visible <> 1 then
    raise exception 'FAIL: a suspended account cannot see its own listing.';
  end if;

  select count(*) into visible from public.account_restrictions
  where user_id = user_b and lifted_at is null;
  if visible <> 1 then
    raise exception 'FAIL: a suspended account cannot read why.';
  end if;

  begin
    insert into public.listings (owner_id, title, price_rwf, property_type, status)
    values (user_b, 'Posted while suspended', 100000, 'studio', 'draft');
    raise exception 'FAIL: a suspended account posted a listing.';
  exception
    when insufficient_privilege then null;
  end;

  update public.account_restrictions set lifted_at = now() where user_id = user_b;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: a suspended account lifted its own restriction.';
  end if;

  --     B reports A as a user; staff dismiss it, and must say why.
  insert into public.reports (reporter_id, target_type, target_id, reason)
  values (user_b, 'user', user_a, 'harassment')
  returning id into b_report;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );

  begin
    perform public.resolve_report(b_report, 'dismissed', null);
    raise exception 'FAIL: a report was closed without a note to the reporter.';
  exception
    when invalid_parameter_value then null;
  end;

  perform public.resolve_report(b_report, 'dismissed', 'We found nothing against the rules.');

  begin
    perform public.resolve_report(b_report, 'resolved', 'again');
    raise exception 'FAIL: a closed report was closed again.';
  exception
    when raise_exception then
      if sqlerrm not like '%already closed%' then raise; end if;
  end;

  perform public.restrict_account(user_b, 'restore', 'Appeal accepted.');

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );

  select count(*) into visible from public.listings where id = b_listing;
  if visible <> 1 then
    raise exception 'FAIL: restoring an account did not bring its listing back.';
  end if;

  -- 15. Chat. A is the renter, B the landlord of b_listing, C is staff and a
  --     stranger to the conversation.
  --     (Still A from the step above.)
  conv := public.start_conversation(b_listing);
  if conv is null then
    raise exception 'FAIL: user A cannot start a conversation on a published listing.';
  end if;

  if public.start_conversation(b_listing) <> conv then
    raise exception 'FAIL: starting the same conversation twice made a second one.';
  end if;

  begin
    perform public.start_conversation(a_draft_listing);
    raise exception 'FAIL: a conversation was opened on a listing that is not published.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.conversations (listing_id, listing_title, renter_id, landlord_id)
    values (b_listing, 'forged', user_a, user_c);
    raise exception 'FAIL: user A inserted a conversation directly.';
  exception
    when insufficient_privilege then null;
  end;

  insert into public.messages (conversation_id, sender_id, body)
  values (conv, user_a, 'Hello, is it free? Call me on 0788 123 456 or a@example.com')
  returning id into a_message;

  if not exists (
    select 1 from public.messages
    where id = a_message and masked
      and body = 'Hello, is it free? Call me on ••• or •••'
  ) then
    raise exception 'FAIL: a phone number and an email were stored unmasked: %',
      (select body from public.messages where id = a_message);
  end if;

  -- Not even the sender reads the original back.
  begin
    select count(*) into visible from public.message_originals;
    if visible <> 0 then
      raise exception 'FAIL: the sender can read the unmasked original.';
    end if;
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.messages (conversation_id, sender_id, body)
    values (conv, user_b, 'forged');
    raise exception 'FAIL: user A sent a message as user B.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.messages (conversation_id, sender_id, kind, body)
    values (conv, user_a, 'system', 'Booking confirmed.');
    raise exception 'FAIL: user A forged a system message.';
  exception
    when insufficient_privilege then null;
  end;

  update public.messages set body = 'edited' where id = a_message;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: a sent message was edited.';
  end if;

  delete from public.messages where id = a_message;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: a sent message was deleted.';
  end if;

  --     As B: reads it masked, replies, and keeps their own read state.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  select count(*) into visible from public.messages
  where conversation_id = conv and body like '%•••%' and body not like '%0788%';
  if visible <> 1 then
    raise exception 'FAIL: the landlord cannot read the (masked) message.';
  end if;

  begin
    select count(*) into visible from public.message_originals;
    if visible <> 0 then
      raise exception 'FAIL: the recipient can read the unmasked original.';
    end if;
  exception
    when insufficient_privilege then null;
  end;

  insert into public.messages (conversation_id, sender_id, body)
  values (conv, user_b, 'Yes, it is free from next month.')
  returning id into b_message;

  if not exists (
    select 1 from public.conversations
    where id = conv and last_message_sender_id = user_b
      and last_message_preview = 'Yes, it is free from next month.'
  ) then
    raise exception 'FAIL: the conversation preview did not follow the last message.';
  end if;

  select count(*) into visible from public.conversation_participants where conversation_id = conv;
  if visible <> 1 then
    raise exception 'FAIL: user B sees % participant rows, expected only its own.', visible;
  end if;

  update public.conversation_participants set last_read_at = '2100-01-01'
  where conversation_id = conv and user_id = user_b;
  if exists (
    select 1 from public.conversation_participants
    where conversation_id = conv and user_id = user_b
      and last_read_at > now() + interval '1 minute'
  ) then
    raise exception 'FAIL: a client-supplied read time was stored.';
  end if;

  update public.conversation_participants set muted = true
  where conversation_id = conv and user_id = user_a;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: user B muted the conversation for user A.';
  end if;

  begin
    update public.conversation_participants set user_id = user_c
    where conversation_id = conv and user_id = user_b;
    raise exception 'FAIL: a participant row was re-pointed at another user.';
  exception
    when insufficient_privilege then null;
  end;

  --     As C: a stranger, even one with a staff role, reads and writes nothing.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );

  select count(*) into visible from public.conversations where id = conv;
  if visible <> 0 then
    raise exception 'FAIL: a non-participant can read the conversation.';
  end if;

  select count(*) into visible from public.messages where conversation_id = conv;
  if visible <> 0 then
    raise exception 'FAIL: a non-participant can read the messages.';
  end if;

  begin
    insert into public.messages (conversation_id, sender_id, body)
    values (conv, user_c, 'hello from outside');
    raise exception 'FAIL: a non-participant sent a message.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.reports (reporter_id, target_type, target_id, reason)
    values (user_c, 'message', a_message, 'scam');
    raise exception 'FAIL: a non-participant reported a message it cannot see.';
  exception
    when no_data_found then null;
  end;

  -- A closed report (the listing report from step 13) opens no conversation.
  begin
    perform public.staff_report_conversation(a_report);
    raise exception 'FAIL: staff read a conversation through a closed report.';
  exception
    when insufficient_privilege then null;
  end;

  --     Blocks stop both directions, and the blocked side cannot see or lift it.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  insert into public.user_blocks (blocker_id, blocked_id) values (user_b, user_a);

  begin
    insert into public.user_blocks (blocker_id, blocked_id) values (user_a, user_b);
    raise exception 'FAIL: user B created a block in user A''s name.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.messages (conversation_id, sender_id, body)
    values (conv, user_b, 'one more thing');
    raise exception 'FAIL: the blocker could still send.';
  exception
    when insufficient_privilege then null;
  end;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );

  begin
    insert into public.messages (conversation_id, sender_id, body)
    values (conv, user_a, 'are you there?');
    raise exception 'FAIL: a blocked user sent a message.';
  exception
    when insufficient_privilege then null;
  end;

  select count(*) into visible from public.user_blocks;
  if visible <> 0 then
    raise exception 'FAIL: user A can see that user B blocked them.';
  end if;

  delete from public.user_blocks where blocked_id = user_a;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: a blocked user lifted the block.';
  end if;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );
  delete from public.user_blocks where blocker_id = user_b and blocked_id = user_a;

  --     Reports on messages, and the automated flag.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );

  begin
    insert into public.reports (reporter_id, target_type, target_id, reason)
    values (user_a, 'message', a_message, 'scam');
    raise exception 'FAIL: user A reported its own message.';
  exception
    when insufficient_privilege then null;
  end;

  insert into public.reports (reporter_id, target_type, target_id, reason)
  values (user_a, 'message', b_message, 'harassment')
  returning id into m_report;

  if not exists (
    select 1 from public.reports where id = m_report and subject_user_id = user_b
  ) then
    raise exception 'FAIL: a message report does not name the sender as its subject.';
  end if;

  -- The client cannot choose who a report is about.
  insert into public.reports (reporter_id, target_type, target_id, reason, subject_user_id)
  values (user_a, 'conversation', conv, 'scam', user_c);
  if not exists (
    select 1 from public.reports
    where reporter_id = user_a and target_type = 'conversation' and subject_user_id = user_b
  ) then
    raise exception 'FAIL: a reporter chose the subject of a report.';
  end if;

  insert into public.messages (conversation_id, sender_id, body)
  values (conv, user_a, 'Please send money to my MoMo first');
  insert into public.messages (conversation_id, sender_id, body)
  values (conv, user_a, 'Pay first, see https://example.com');

  --     As C: the flag reached the queue once, and the conversation opens only
  --     through an open report, with the original text, and is logged.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );

  select count(*) into visible from public.reports
  where reporter_id is null and target_type = 'message'
    and subject_user_id = user_a and status = 'open';
  if visible <> 1 then
    raise exception 'FAIL: two flagged messages made % automated reports, expected 1.', visible;
  end if;

  transcript := public.staff_report_conversation(m_report);
  if jsonb_array_length(transcript -> 'messages') <> 4 then
    raise exception 'FAIL: staff transcript has % messages, expected 4.',
      jsonb_array_length(transcript -> 'messages');
  end if;

  if not exists (
    select 1 from jsonb_array_elements(transcript -> 'messages') m
    where m ->> 'original_body' = 'Hello, is it free? Call me on 0788 123 456 or a@example.com'
  ) then
    raise exception 'FAIL: staff transcript is missing the original text.';
  end if;

  select count(*) into visible from public.moderation_events
  where action = 'conversation_viewed' and subject_id = conv
    and actor = user_c and report_id = m_report;
  if visible <> 1 then
    raise exception 'FAIL: a staff look at a conversation was not logged.';
  end if;

  -- Still no direct read, even with a report open.
  select count(*) into visible from public.messages where conversation_id = conv;
  if visible <> 0 then
    raise exception 'FAIL: staff read messages directly.';
  end if;

  perform public.resolve_report(m_report, 'dismissed', 'Nothing against the rules.');
  begin
    perform public.staff_report_conversation(m_report);
    raise exception 'FAIL: staff read a conversation after its report was closed.';
  exception
    when insufficient_privilege then null;
  end;

  --     A suspended account cannot send or start conversations.
  perform public.restrict_account(user_a, 'suspend', 'Asking for payment off the platform.');

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );

  begin
    insert into public.messages (conversation_id, sender_id, body)
    values (conv, user_a, 'still here');
    raise exception 'FAIL: a suspended account sent a message.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.staff_report_conversation(m_report);
    raise exception 'FAIL: a non-staff user called the staff conversation function.';
  exception
    when insufficient_privilege then null;
  end;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );
  perform public.restrict_account(user_a, 'restore', 'Lifted for the rest of the check.');

  -- 17. Notifications. Everything above already caused some; this checks they
  --     reached the right person and nobody else, and that no client can write
  --     one. First one more source: a price drop on a saved listing.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );
  insert into public.favorites (user_id, listing_id) values (user_a, b_listing);

  select count(*) into visible from public.notifications
  where kind = 'message_new' and payload ->> 'conversation_id' = conv::text;
  if visible <> 1 then
    raise exception 'FAIL: user A has % message notifications for the conversation, expected 1.', visible;
  end if;

  select count(*) into visible from public.notifications
  where kind in ('listing_suspended', 'listing_restored', 'account_suspended', 'account_restored');
  if visible <> 4 then
    raise exception 'FAIL: user A has % moderation notifications, expected 4.', visible;
  end if;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );
  update public.listings set price_rwf = price_rwf - 10000 where id = b_listing;

  -- Three messages from A collapsed into one unread row, and the masked number
  -- stayed masked in the text a lock screen would show.
  select count(*) into visible from public.notifications
  where kind = 'message_new' and payload ->> 'conversation_id' = conv::text;
  if visible <> 1 then
    raise exception 'FAIL: user B has % message notifications for the conversation, expected 1.', visible;
  end if;

  if exists (select 1 from public.notifications where body like '%0788%') then
    raise exception 'FAIL: a notification carries an unmasked phone number.';
  end if;

  select count(*) into visible from public.notifications where kind = 'saved_unavailable';
  if visible <> 1 then
    raise exception 'FAIL: user B was not told a saved listing was rented (% rows).', visible;
  end if;

  select count(*) into visible from public.notifications
  where kind in ('verification_decided', 'listing_review');
  if visible <> 2 then
    raise exception 'FAIL: user B has % verification notifications, expected 2.', visible;
  end if;

  select count(*) into visible from public.notifications where kind = 'report_resolved';
  if visible <> 2 then
    raise exception 'FAIL: user B has % report notifications, expected 2.', visible;
  end if;

  select count(*) into visible from public.notifications where user_id <> user_b;
  if visible <> 0 then
    raise exception 'FAIL: user B can read someone else''s notifications.';
  end if;

  begin
    insert into public.notifications (user_id, kind, category, title)
    values (user_a, 'account_suspended', 'account', 'Forged');
    raise exception 'FAIL: user B wrote a notification.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.notify_user(user_a, 'account_suspended', 'Forged', 'by B');
    raise exception 'FAIL: user B called notify_user.';
  exception
    when insufficient_privilege then null;
  end;

  update public.notifications set read_at = '2100-01-01' where kind = 'saved_unavailable';
  if exists (
    select 1 from public.notifications
    where kind = 'saved_unavailable'
      and (read_at is null or read_at > now() + interval '1 minute')
  ) then
    raise exception 'FAIL: marking read did not use the server clock.';
  end if;

  begin
    update public.notifications set title = 'edited' where kind = 'saved_unavailable';
    raise exception 'FAIL: user B edited a notification.';
  exception
    when insufficient_privilege then null;
  end;

  select count(*) into visible from public.push_config;
  if visible <> 0 then
    raise exception 'FAIL: a client can read the push configuration.';
  end if;

  begin
    insert into public.notification_preferences (user_id, messages) values (user_a, false);
    raise exception 'FAIL: user B set user A''s notification preferences.';
  exception
    when insufficient_privilege then null;
  end;

  insert into public.notification_preferences (user_id, messages) values (user_b, false);

  --     Push tokens. Kept last, so nothing after this could queue a real push.
  begin
    insert into public.push_tokens (token, user_id, platform)
    values ('ExponentPushToken[rls-check-direct]', user_b, 'android');
    raise exception 'FAIL: user B inserted a push token directly.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.register_push_token('not-a-token', 'android');
    raise exception 'FAIL: a malformed push token was accepted.';
  exception
    when check_violation then null;
  end;

  perform public.register_push_token('ExponentPushToken[rls-check]', 'android');
  select count(*) into visible from public.push_tokens;
  if visible <> 1 then
    raise exception 'FAIL: user B cannot see its own push token.';
  end if;

  --     As A: got the price drop, and signing in on the same phone moves the
  --     token, so B stops receiving on it.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );

  select count(*) into visible from public.notifications where kind = 'saved_price_drop';
  if visible <> 1 then
    raise exception 'FAIL: user A was not told about a price drop (% rows).', visible;
  end if;

  select count(*) into visible from public.push_tokens;
  if visible <> 0 then
    raise exception 'FAIL: user A can read user B''s push token.';
  end if;

  perform public.register_push_token('ExponentPushToken[rls-check]', 'android');

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );
  select count(*) into visible from public.push_tokens;
  if visible <> 0 then
    raise exception 'FAIL: a push token stayed with the account that signed out.';
  end if;

  -- Unregistering someone else's token does nothing.
  perform public.unregister_push_token('ExponentPushToken[rls-check]');

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );
  select count(*) into visible from public.push_tokens;
  if visible <> 1 then
    raise exception 'FAIL: user B removed user A''s push token.';
  end if;
  perform public.unregister_push_token('ExponentPushToken[rls-check]');

  -- 19. The staff console's functions. B is nobody, C is a verifier, D an admin.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  begin
    perform public.staff_stats();
    raise exception 'FAIL: user B read the staff statistics.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform * from public.staff_audit_log();
    raise exception 'FAIL: user B read the audit log.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.set_staff_role(user_b, 'admin', true);
    raise exception 'FAIL: user B made itself an admin through set_staff_role.';
  exception
    when insufficient_privilege then null;
  end;

  --     As C: reads the log and the counts, but roles are an admin's call.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );

  if (public.staff_stats() -> 'listings_by_status') is null then
    raise exception 'FAIL: staff statistics came back empty.';
  end if;

  select count(*) into visible from public.staff_audit_log(user_c, null, 500)
  where source = 'moderation' and action = 'listing_suspend';
  if visible <> 1 then
    raise exception 'FAIL: the audit log shows % suspensions by C, expected 1.', visible;
  end if;

  -- A listing's review appears on its owner's timeline.
  select count(*) into visible from public.staff_audit_log(null, user_b, 500)
  where source = 'verification' and action = 'approved';
  if visible <> 2 then
    raise exception 'FAIL: user B''s timeline shows % approvals, expected 2.', visible;
  end if;

  begin
    perform public.set_staff_role(user_b, 'verifier', true);
    raise exception 'FAIL: a verifier granted a role.';
  exception
    when insufficient_privilege then null;
  end;

  select count(*) into visible from public.user_roles where user_id = user_d;
  if visible <> 0 then
    raise exception 'FAIL: a verifier can see who the admins are.';
  end if;

  --     As D: grants and revokes, sees the staff list, cannot strand the project.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_d, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );

  select count(*) into visible from public.user_roles where user_id = user_c;
  if visible <> 1 then
    raise exception 'FAIL: an admin cannot see the staff list.';
  end if;

  begin
    perform public.set_staff_role(user_b, 'owner', true);
    raise exception 'FAIL: an unknown role was granted.';
  exception
    when invalid_parameter_value then null;
  end;

  perform public.set_staff_role(user_b, 'verifier', true);
  perform public.set_staff_role(user_b, 'verifier', true);  -- twice: one row, one log line
  select count(*) into visible from public.moderation_events
  where action = 'role_granted' and subject_id = user_b and actor = user_d;
  if visible <> 1 then
    raise exception 'FAIL: granting a role logged % events, expected 1.', visible;
  end if;

  perform public.set_staff_role(user_b, 'verifier', false);
  if exists (select 1 from public.user_roles where user_id = user_b) then
    raise exception 'FAIL: revoking a role left it in place.';
  end if;

  begin
    perform public.set_staff_role(user_d, 'admin', false);
    raise exception 'FAIL: an admin removed their own admin role.';
  exception
    when insufficient_privilege then null;
  end;

  -- 20. Re-review after edits. b_listing is published with two badges
  --     (existence, authorization) from step 11.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  -- Rent and description do not send it back.
  update public.listings set price_rwf = price_rwf + 5000, description = 'Now with a gate.'
  where id = b_listing;
  select status into v_status from public.listings where id = b_listing;
  if v_status <> 'published' then
    raise exception 'FAIL: a rent or description edit sent the listing to %.', v_status;
  end if;

  begin
    perform public.listing_material_edit(b_listing, 'location');
    raise exception 'FAIL: a client called listing_material_edit.';
  exception
    when insufficient_privilege then null;
  end;

  -- A new photo does, and keeps the badges that photos do not invalidate.
  insert into public.listing_images (listing_id, storage_path, position)
  values (b_listing, user_b || '/' || b_listing || '/rls-check-new.jpg', 99);

  select status into v_status from public.listings where id = b_listing;
  if v_status <> 'pending_review' then
    raise exception 'FAIL: a photo change left the listing %, expected pending_review.', v_status;
  end if;

  select count(*) into visible from public.verification_cases
  where listing_id = b_listing and status = 'submitted' and reopen_reason = 'photos';
  if visible <> 1 then
    raise exception 'FAIL: a photo change opened % review cases with a reason, expected 1.', visible;
  end if;

  select count(*) into visible from public.listing_badges where listing_id = b_listing;
  if visible <> 2 then
    raise exception 'FAIL: a photo change left % badges, expected the 2 it does not touch.', visible;
  end if;

  -- The landlord cannot wave the reason away.
  update public.listings set review_reason = null where id = b_listing;
  if not exists (
    select 1 from public.listings where id = b_listing and review_reason = 'photos'
  ) then
    raise exception 'FAIL: a landlord cleared the reason their listing is in review.';
  end if;

  --     As C: approve again. The reason is settled.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );
  perform public.decide_verification(
    (select id from public.verification_cases
     where listing_id = b_listing and status = 'submitted'),
    'approved', null, array['information_checked']);

  if not exists (
    select 1 from public.listings
    where id = b_listing and status = 'published' and review_reason is null
  ) then
    raise exception 'FAIL: approving did not publish the listing and clear the reason.';
  end if;

  --     As B: pausing first is not a way around it.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );
  update public.listings set status = 'paused' where id = b_listing;
  update public.listings set sector = 'Somewhere else' where id = b_listing;

  if not exists (
    select 1 from public.listings
    where id = b_listing and status = 'paused' and review_reason = 'location'
  ) then
    raise exception 'FAIL: moving a paused listing did not mark it for review.';
  end if;

  select count(*) into visible from public.listing_badges where listing_id = b_listing;
  if visible <> 0 then
    raise exception 'FAIL: a moved listing kept % badges.', visible;
  end if;

  update public.listings set status = 'published' where id = b_listing;
  select status into v_status from public.listings where id = b_listing;
  if v_status <> 'pending_review' then
    raise exception 'FAIL: republishing a moved listing made it %, expected pending_review.', v_status;
  end if;

  select count(*) into visible from public.verification_cases
  where listing_id = b_listing and status = 'submitted' and reopen_reason = 'location';
  if visible <> 1 then
    raise exception 'FAIL: republishing a moved listing opened % cases, expected 1.', visible;
  end if;

  --     As C: approve it once more, so the anonymous checks below find
  --     b_listing published with two badges, as they did before this step.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );
  perform public.decide_verification(
    (select id from public.verification_cases
     where listing_id = b_listing and status = 'submitted'),
    'approved', null, array['existence_checked', 'authorization_checked']);

  -- 21. Booking. A rents, B is the landlord of b_listing (request to book).
  --     Later the roles swap on a_active_listing (instant book).
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  -- Rule 7 needs at least one way to book.
  begin
    update public.listings
    set instant_book_enabled = false, request_to_book_enabled = false
    where id = b_listing;
    raise exception 'FAIL: a listing was left with no booking mode.';
  exception
    when check_violation then null;
  end;

  begin
    perform public.request_booking(b_listing, current_date + 30, 12);
    raise exception 'FAIL: a landlord booked their own listing.';
  exception
    when insufficient_privilege then null;
  end;

  --     As A: request. The note travels as a chat message, so it is masked.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );

  booking := public.request_booking(b_listing, current_date + 30, 12, 'Reach me on 0788 999 888');

  if not exists (
    select 1 from public.bookings
    where id = booking and status = 'requested' and mode = 'request' and expires_at > now()
  ) then
    raise exception 'FAIL: a request to book did not start as requested.';
  end if;

  if exists (
    select 1 from public.messages where conversation_id = conv and body like '%0788 999 888%'
  ) then
    raise exception 'FAIL: the note sent with a booking request was not masked.';
  end if;

  select count(*) into visible from public.messages
  where conversation_id = conv and kind = 'system' and body like 'Booking requested:%';
  if visible <> 1 then
    raise exception 'FAIL: a booking request posted % system messages, expected 1.', visible;
  end if;

  begin
    perform public.request_booking(b_listing, current_date + 40, 6);
    raise exception 'FAIL: a renter made two live bookings on one listing.';
  exception
    when object_not_in_prerequisite_state then null;
  end;

  begin
    perform public.request_booking(b_listing, current_date - 1, 6);
    raise exception 'FAIL: a booking was requested for a date in the past.';
  exception
    when invalid_parameter_value then null;
    when object_not_in_prerequisite_state then null;  -- the live-booking check may win
  end;

  -- No write path except the functions.
  update public.bookings set status = 'confirmed' where id = booking;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: a renter confirmed a booking by writing the row.';
  end if;

  begin
    insert into public.bookings (listing_id, listing_title, renter_id, landlord_id, mode,
                                 move_in_date, duration_months, status)
    values (b_listing, 'forged', user_a, user_b, 'instant', current_date + 1, 1, 'confirmed');
    raise exception 'FAIL: a renter inserted a confirmed booking.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.respond_booking(booking, true);
    raise exception 'FAIL: a renter accepted their own request.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.confirm_booking(booking);
    raise exception 'FAIL: a booking was confirmed before the landlord accepted it.';
  exception
    when object_not_in_prerequisite_state then null;
  end;

  begin
    perform public.expire_bookings();
    raise exception 'FAIL: a client ran the expiry job.';
  exception
    when insufficient_privilege then null;
  end;

  -- Rules 3 and 4: a request reveals nothing.
  select count(*) into visible from public.listing_locations where listing_id = b_listing;
  if visible <> 0 then
    raise exception 'FAIL: a requested booking revealed the exact address.';
  end if;

  --     As B: accept. The listing leaves the feed; the address is still private.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  begin
    perform public.cancel_booking(booking);
    raise exception 'FAIL: a landlord cancelled a request instead of declining it.';
  exception
    when object_not_in_prerequisite_state then null;
  end;

  perform public.respond_booking(booking, true);

  select status into v_status from public.listings where id = b_listing;
  if v_status <> 'booking_pending' then
    raise exception 'FAIL: accepting left the listing %, expected booking_pending.', v_status;
  end if;

  begin
    perform public.confirm_booking(booking);
    raise exception 'FAIL: the landlord confirmed on the renter''s behalf.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    update public.listings set status = 'published' where id = b_listing;
    raise exception 'FAIL: a landlord pulled a listing out of booking_pending.';
  exception
    when insufficient_privilege then null;
  end;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );

  select count(*) into visible from public.listings where id = b_listing;
  if visible <> 1 then
    raise exception 'FAIL: the renter lost sight of the listing they are booking.';
  end if;

  select count(*) into visible from public.listing_locations where listing_id = b_listing;
  if visible <> 0 then
    raise exception 'FAIL: an accepted, unconfirmed booking revealed the exact address.';
  end if;

  --     As A: confirm. Now, and only now, the address and unmasked contact.
  perform public.confirm_booking(booking);

  select status into v_status from public.listings where id = b_listing;
  if v_status <> 'reserved' then
    raise exception 'FAIL: confirming left the listing %, expected reserved.', v_status;
  end if;

  select count(*) into visible from public.listing_locations
  where listing_id = b_listing and address is not null;
  if visible <> 1 then
    raise exception 'FAIL: a confirmed booking did not reveal the exact address.';
  end if;

  -- The release is for this listing only.
  select count(*) into visible from public.listing_locations where listing_id <> b_listing
    and listing_id not in (select id from public.listings where owner_id = user_a);
  if visible <> 0 then
    raise exception 'FAIL: a confirmed booking revealed another listing''s address.';
  end if;

  insert into public.messages (conversation_id, sender_id, body)
  values (conv, user_a, 'My number is 0788 999 888')
  returning id into a_message;
  if not exists (
    select 1 from public.messages
    where id = a_message and not masked and body = 'My number is 0788 999 888'
  ) then
    raise exception 'FAIL: contact details were still masked after a confirmed booking.';
  end if;

  -- Older messages stay as they were delivered.
  if exists (
    select 1 from public.messages
    where conversation_id = conv and masked and body like '%0788%'
  ) then
    raise exception 'FAIL: confirming a booking unmasked an earlier message.';
  end if;

  --     As B: move-in. Marking it rented completes the booking.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  select count(*) into visible from public.notifications
  where kind in ('booking_requested', 'booking_confirmed');
  if visible <> 2 then
    raise exception 'FAIL: the landlord has % booking notifications, expected 2.', visible;
  end if;

  update public.listings set status = 'rented' where id = b_listing;
  if not exists (select 1 from public.bookings where id = booking and status = 'completed') then
    raise exception 'FAIL: marking a reserved listing rented did not complete the booking.';
  end if;

  --     Instant Book, roles swapped: A's listing, B books.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );
  update public.listings
  set status = 'published', instant_book_enabled = true, request_to_book_enabled = false,
      available_from = null, min_rental_months = 6
  where id = a_active_listing;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  -- Too short a stay for instant, and requests are off: refused with a reason.
  begin
    perform public.request_booking(a_active_listing, current_date + 10, 3);
    raise exception 'FAIL: an ineligible instant booking went through.';
  exception
    when object_not_in_prerequisite_state then null;
  end;

  booking := public.request_booking(a_active_listing, current_date + 10, 12);

  if not exists (
    select 1 from public.bookings
    where id = booking and status = 'confirmed' and mode = 'instant'
  ) then
    raise exception 'FAIL: an eligible instant booking was not confirmed at once.';
  end if;

  select status into v_status from public.listings where id = a_active_listing;
  if v_status <> 'reserved' then
    raise exception 'FAIL: an instant booking left the listing %, expected reserved.', v_status;
  end if;

  select count(*) into visible from public.listing_locations where listing_id = a_active_listing;
  if visible <> 1 then
    raise exception 'FAIL: an instant booking did not reveal the exact address.';
  end if;

  --     As A (landlord): cancel. The listing returns and the address closes.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );
  perform public.cancel_booking(booking);

  select status into v_status from public.listings where id = a_active_listing;
  if v_status <> 'published' then
    raise exception 'FAIL: cancelling left the listing %, expected published.', v_status;
  end if;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  select count(*) into visible from public.listing_locations where listing_id = a_active_listing;
  if visible <> 0 then
    raise exception 'FAIL: the exact address stayed visible after the booking was cancelled.';
  end if;

  begin
    perform public.cancel_booking(booking);
    raise exception 'FAIL: a cancelled booking was cancelled again.';
  exception
    when object_not_in_prerequisite_state then null;
  end;

  --     Staff can cancel, with a note, and it is logged.
  booking := public.request_booking(a_active_listing, current_date + 10, 12);

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );

  select count(*) into visible from public.bookings where id = booking;
  if visible <> 1 then
    raise exception 'FAIL: staff cannot see a booking.';
  end if;

  begin
    perform public.cancel_booking(booking, '  ');
    raise exception 'FAIL: staff cancelled a booking without a note.';
  exception
    when invalid_parameter_value then null;
  end;

  perform public.cancel_booking(booking, 'The listing is under investigation.');

  select count(*) into visible from public.moderation_events
  where action = 'booking_cancelled' and actor = user_c;
  if visible <> 1 then
    raise exception 'FAIL: a staff cancellation was not logged.';
  end if;

  if not exists (
    select 1 from public.bookings where id = booking and cancelled_by = 'staff'
  ) then
    raise exception 'FAIL: a staff cancellation was not recorded as one.';
  end if;

  -- 23. Saved searches, reviews, account deletion check, staff second factor.
  --     Still C from step 21. First A: a saved search, private to A.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );

  insert into public.saved_searches (user_id, name, filters)
  values (user_a, 'Cheap studios', '{"maxPrice": 100000000, "propertyType": "studio"}');

  begin
    insert into public.saved_searches (user_id, name, filters)
    values (user_b, 'Forged', '{}');
    raise exception 'FAIL: user A saved a search for user B.';
  exception
    when insufficient_privilege then null;
  end;

  -- The matcher agrees with the feed's rules: unstated terms match, bounds bind.
  if not public.listing_matches_filters(
       (select l from public.listings l where l.id = b_listing),
       '{"maxPrice": 100000000, "propertyType": "studio", "maxMinRentalMonths": 1, "amenities": []}') then
    raise exception 'FAIL: a listing with no stated minimum stay did not match a lease filter.';
  end if;
  if public.listing_matches_filters(
       (select l from public.listings l where l.id = b_listing), '{"maxPrice": 1}') then
    raise exception 'FAIL: a listing matched a price cap far below its rent.';
  end if;

  -- A review needs a completed booking, and the reviewer must be its renter.
  -- A's booking on b_listing was completed in step 21; `booking` now holds a
  -- cancelled one on A's own listing.
  begin
    perform public.submit_review(booking, 5, 'Great');
    raise exception 'FAIL: a landlord reviewed a cancelled booking on their own listing.';
  exception
    when insufficient_privilege then null;
    when object_not_in_prerequisite_state then null;
  end;

  select id into completed_booking from public.bookings
  where renter_id = user_a and listing_id = b_listing and status = 'completed';

  begin
    perform public.submit_review(completed_booking, 9, 'Great');
    raise exception 'FAIL: a nine-star review was accepted.';
  exception
    when invalid_parameter_value then null;
  end;

  perform public.submit_review(completed_booking, 4, 'Good place. Call 0788 123 456 for the caretaker.');
  if not exists (
    select 1 from public.reviews
    where booking_id = completed_booking and rating = 4 and body not like '%0788%'
  ) then
    raise exception 'FAIL: a review was not stored, or kept a phone number.';
  end if;

  begin
    perform public.submit_review(completed_booking, 1, 'Changed my mind');
    raise exception 'FAIL: one rental was reviewed twice.';
  exception
    when object_not_in_prerequisite_state then null;
  end;

  begin
    insert into public.reviews (booking_id, landlord_id, author_id, rating)
    values (booking, user_b, user_a, 1);
    raise exception 'FAIL: a review was written without going through a completed rental.';
  exception
    when insufficient_privilege then null;
  end;

  if public.account_deletion_blocker() is not null then
    raise exception 'FAIL: user A has no live booking but cannot delete their account: %',
      public.account_deletion_blocker();
  end if;

  --     As B: cannot read A's saved search, cannot review A's rental, and gets
  --     the alert when a matching listing of theirs... is not theirs to get:
  --     owners are not alerted about their own listings.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );

  select count(*) into visible from public.saved_searches;
  if visible <> 0 then
    raise exception 'FAIL: user B can read user A''s saved searches.';
  end if;

  begin
    perform public.submit_review(completed_booking, 5, 'I am a wonderful landlord');
    raise exception 'FAIL: a landlord reviewed their own rental.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.expire_stale_listings();
    raise exception 'FAIL: a client ran the stale-listing job.';
  exception
    when insufficient_privilege then null;
  end;

  -- B makes the rented studio available again; A's saved search matches it.
  update public.listings set status = 'published' where id = b_listing;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );
  select count(*) into visible from public.notifications where kind = 'saved_search_match';
  if visible <> 1 then
    raise exception 'FAIL: a matching listing raised % saved-search alerts, expected 1.', visible;
  end if;

  --     Staff second factor. Once C has an authenticator enrolled, the role
  --     counts only in a session that passed it.
  execute 'reset role';
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
  values (gen_random_uuid(), user_c, 'rls-check', 'totp', 'verified', now(), now(), 'rls-check-secret');
  execute 'set local role authenticated';

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal1')::text,
    true
  );
  if public.has_role('verifier') then
    raise exception 'FAIL: enrolled staff kept their role in a session without the second factor.';
  end if;
  select count(*) into visible from public.reports;
  if visible <> 0 then
    raise exception 'FAIL: staff without the second factor can read the reports queue.';
  end if;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );
  if not public.has_role('verifier') then
    raise exception 'FAIL: staff who passed the second factor lost their role.';
  end if;

  -- 24. Follow-ups. Still C (aal2) from step 23.
  --     A staff role without the second factor counts for nothing, enrolled or not.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_d, 'role', 'authenticated')::text,
    true
  );
  if public.has_role('admin') then
    raise exception 'FAIL: an admin with no second factor in the session kept the role.';
  end if;
  begin
    perform public.staff_stats();
    raise exception 'FAIL: staff read the console without the second factor.';
  exception
    when insufficient_privilege then null;
  end;

  --     A case no longer names who decided it.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text,
    true
  );
  select count(*) into visible from public.verification_cases where decided_by is not null;
  if visible <> 0 then
    raise exception 'FAIL: user B can read which staff member decided % of its cases.', visible;
  end if;

  --     B (landlord) replies once to A's review, and reviews A as a renter.
  select id into the_review from public.reviews where booking_id = completed_booking;

  begin
    perform public.reply_to_review(the_review, '   ');
    raise exception 'FAIL: an empty reply was accepted.';
  exception
    when invalid_parameter_value then null;
  end;

  perform public.reply_to_review(the_review, 'Thank you. The caretaker is on 0788 123 456.');
  if not exists (
    select 1 from public.reviews where id = the_review and reply is not null and reply not like '%0788%'
  ) then
    raise exception 'FAIL: a reply was not stored, or kept a phone number.';
  end if;

  begin
    perform public.reply_to_review(the_review, 'One more thing');
    raise exception 'FAIL: a landlord replied to one review twice.';
  exception
    when object_not_in_prerequisite_state then null;
  end;

  begin
    perform public.remove_review(the_review, 'I do not like it');
    raise exception 'FAIL: a landlord removed a review of their own place.';
  exception
    when insufficient_privilege then null;
  end;

  perform public.submit_tenant_review(completed_booking, 5, 'Paid on time.');

  begin
    perform public.submit_tenant_review(completed_booking, 1, 'Second thoughts');
    raise exception 'FAIL: one renter was reviewed twice for one rental.';
  exception
    when object_not_in_prerequisite_state then null;
  end;

  --     As A: cannot reply to their own review or review themselves as a
  --     renter, and can read what was written about them.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );

  begin
    perform public.reply_to_review(the_review, 'Replying to myself');
    raise exception 'FAIL: the author replied to their own review as the landlord.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.submit_tenant_review(completed_booking, 5, 'I am a model tenant');
    raise exception 'FAIL: a renter wrote their own tenant review.';
  exception
    when insufficient_privilege then null;
  end;

  select count(*) into visible from public.tenant_reviews where renter_id = user_a;
  if visible <> 1 then
    raise exception 'FAIL: a renter cannot read the review written about them.';
  end if;

  --     As C: a landlord with no booking from A sees nothing of A's standing;
  --     as staff (aal2), C removes the review, with a note, and it disappears.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated')::text,
    true
  );
  select count(*) into visible from public.tenant_reviews;
  if visible <> 0 then
    raise exception 'FAIL: a stranger can read a renter''s tenant reviews.';
  end if;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );
  begin
    perform public.remove_review(the_review, null);
    raise exception 'FAIL: staff removed a review without a note.';
  exception
    when invalid_parameter_value then null;
  end;
  perform public.remove_review(the_review, 'Names a third party.');

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text,
    true
  );
  select count(*) into visible from public.reviews where id = the_review;
  if visible <> 0 then
    raise exception 'FAIL: a removed review is still public.';
  end if;

  -- Buildings: private to their owner, and both ends must be theirs.
  set local role authenticated;
  perform set_config('request.jwt.claims',
    json_build_object('sub', user_a, 'role', 'authenticated')::text, true);
  insert into public.buildings (owner_id, name) values (user_a, 'rls building')
  returning id into a_case;
  insert into public.listing_buildings (listing_id, building_id)
  values (a_draft_listing, a_case);

  begin
    insert into public.listing_buildings (listing_id, building_id)
    values (b_listing, a_case);
    raise exception 'FAIL: a landlord filed another landlord''s listing in their building.';
  exception
    when insufficient_privilege then null;
  end;

  select count(*) into visible from public.my_listing_saves() s
  join public.listings l on l.id = s.listing_id where l.owner_id <> user_a;
  if visible <> 0 then
    raise exception 'FAIL: save counts returned for another landlord''s listing.';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', user_b, 'role', 'authenticated')::text, true);
  select (select count(*) from public.buildings where id = a_case)
       + (select count(*) from public.listing_buildings where building_id = a_case)
    into visible;
  if visible <> 0 then
    raise exception 'FAIL: another landlord can read a building grouping.';
  end if;

  begin
    insert into public.buildings (owner_id, name) values (user_a, 'forged');
    raise exception 'FAIL: a building was created for another landlord.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.listing_buildings (listing_id, building_id)
    values (b_listing, a_case);
    raise exception 'FAIL: a listing was filed in another landlord''s building.';
  exception
    when insufficient_privilege then null;
  end;

  update public.buildings set name = 'hijacked' where id = a_case;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'FAIL: another landlord renamed a building.';
  end if;

  -- Staff have no path to the grouping either.
  perform set_config('request.jwt.claims',
    json_build_object('sub', user_c, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into visible from public.listing_buildings;
  if visible <> 0 then
    raise exception 'FAIL: staff can read building groupings.';
  end if;

  set local role anon;
  perform set_config('request.jwt.claims', null, true);
  begin
    select count(*) into visible from public.listing_buildings;
    raise exception 'FAIL: anonymous users can query building groupings.';
  exception
    when insufficient_privilege then null;
  end;
  begin
    perform public.my_listing_saves();
    raise exception 'FAIL: anonymous users can call my_listing_saves.';
  exception
    when insufficient_privilege then null;
  end;

  -- 8. Anonymous users see published listings only.
  set local role anon;
  perform set_config('request.jwt.claims', null, true);

  select count(*) into visible from public.listings where id = a_draft_listing;
  if visible <> 0 then
    raise exception 'FAIL: anonymous user can see a draft listing.';
  end if;

  -- 9. Anonymous users get nothing from the exact-location table.
  select count(*) into visible from public.listing_locations;
  if visible <> 0 then
    raise exception 'FAIL: anonymous user can read exact locations.';
  end if;

  -- 12. Anonymous users see badges, but no cases, documents or staff functions.
  select count(*) into visible from public.listing_badges where listing_id = b_listing;
  if visible <> 2 then
    raise exception 'FAIL: anonymous user cannot see listing badges.';
  end if;

  begin
    select count(*) into visible from public.verification_cases;
    if visible <> 0 then
      raise exception 'FAIL: anonymous user can read verification cases.';
    end if;
  exception
    when insufficient_privilege then null;  -- no grant at all is also a pass
  end;

  begin
    select count(*) into visible from public.verification_evidence;
    if visible <> 0 then
      raise exception 'FAIL: anonymous user can read evidence rows.';
    end if;
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.request_identity_verification();
    raise exception 'FAIL: anonymous user opened a verification case.';
  exception
    when insufficient_privilege then null;
  end;

  -- 14. Anonymous users see nothing of reports or moderation.
  begin
    select count(*) into visible from public.reports;
    if visible <> 0 then
      raise exception 'FAIL: anonymous user can read reports.';
    end if;
  exception
    when insufficient_privilege then null;
  end;

  begin
    select count(*) into visible from public.account_restrictions;
    if visible <> 0 then
      raise exception 'FAIL: anonymous user can read account restrictions.';
    end if;
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.moderate_listing(b_listing, 'suspend', 'anon');
    raise exception 'FAIL: anonymous user suspended a listing.';
  exception
    when insufficient_privilege then null;
  end;

  -- 16. Anonymous users see nothing of chat.
  begin
    select count(*) into visible from public.messages;
    if visible <> 0 then
      raise exception 'FAIL: anonymous user can read messages.';
    end if;
  exception
    when insufficient_privilege then null;
  end;

  begin
    select count(*) into visible from public.conversations;
    if visible <> 0 then
      raise exception 'FAIL: anonymous user can read conversations.';
    end if;
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.start_conversation(b_listing);
    raise exception 'FAIL: anonymous user started a conversation.';
  exception
    when insufficient_privilege then null;
  end;

  -- 18. Anonymous users see no notifications and register no tokens.
  begin
    select count(*) into visible from public.notifications;
    if visible <> 0 then
      raise exception 'FAIL: anonymous user can read notifications.';
    end if;
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.register_push_token('ExponentPushToken[anon]', 'android');
    raise exception 'FAIL: anonymous user registered a push token.';
  exception
    when insufficient_privilege then null;
  end;

  -- 22. Anonymous users see no bookings and make none.
  begin
    select count(*) into visible from public.bookings;
    if visible <> 0 then
      raise exception 'FAIL: anonymous user can read bookings.';
    end if;
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.request_booking(b_listing, current_date + 30, 12);
    raise exception 'FAIL: anonymous user made a booking.';
  exception
    when insufficient_privilege then null;
  end;

  -- Evidence retention: the purge functions are the service role's alone. A
  -- caller who could run mark_evidence_purged could erase a case's documents.
  begin
    perform * from public.evidence_due_for_purge(1);
    raise exception 'FAIL: anonymous user can list documents due for deletion.';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.mark_evidence_purged(array[gen_random_uuid()]);
    raise exception 'FAIL: anonymous user can mark documents as deleted.';
  exception
    when insufficient_privilege then null;
  end;

  -- Security review 2026-12-04: anonymous users cannot list photos or use AI.
  set local role anon;
  perform set_config('request.jwt.claims', null, true);
  select count(*) into visible from storage.objects where bucket_id = 'listing-images';
  if visible <> 0 then
    raise exception 'FAIL: anonymous users can list the listing photos bucket.';
  end if;
  begin
    perform public.consume_ai_call();
    raise exception 'FAIL: anonymous user spent an AI call.';
  exception
    when insufficient_privilege then null;
  end;

  raise notice 'All RLS checks passed.';
end;
$check$;

-- Nothing above should persist.
rollback;
