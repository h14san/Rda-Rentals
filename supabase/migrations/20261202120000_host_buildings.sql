-- Buildings a landlord groups their listings by, and how often each listing
-- has been saved.
--
-- The grouping is private to the landlord and is NOT a column on listings.
-- That row is public. Each listing's public point is its real one moved by a
-- random offset, so a stranger who knew five listings shared a building could
-- average the five points and get close to the real address.

create table public.buildings (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  name       text not null check (char_length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (owner_id, name)
);

create table public.listing_buildings (
  listing_id  uuid primary key references public.listings (id) on delete cascade,
  building_id uuid not null references public.buildings (id) on delete cascade
);

create index listing_buildings_building_idx on public.listing_buildings (building_id);

alter table public.buildings enable row level security;
alter table public.listing_buildings enable row level security;

create policy buildings_own on public.buildings
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Both ends must be the caller's, or a landlord could file someone else's
-- listing under their own building.
create policy listing_buildings_own on public.listing_buildings
  for all to authenticated
  using (
    exists (select 1 from public.buildings b
            where b.id = building_id and b.owner_id = auth.uid())
  )
  with check (
    exists (select 1 from public.buildings b
            where b.id = building_id and b.owner_id = auth.uid())
    and exists (select 1 from public.listings l
                where l.id = listing_id and l.owner_id = auth.uid())
  );

revoke all on public.buildings from anon;
revoke all on public.listing_buildings from anon;

-- A favorite is readable only by the renter who made it. The landlord gets a
-- count per listing and never who.
create function public.my_listing_saves()
returns table (listing_id uuid, saves integer)
language sql
stable
security definer
set search_path = public
as $fn$
  select l.id, count(f.user_id)::integer
  from public.listings l
  left join public.favorites f on f.listing_id = l.id
  where l.owner_id = auth.uid()
  group by l.id;
$fn$;

revoke execute on function public.my_listing_saves() from public, anon;
grant execute on function public.my_listing_saves() to authenticated;

-- cancel_booking, unchanged except that its message says Hano Homes.
create or replace function public.cancel_booking(p_booking_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  b      public.bookings%rowtype;
  v_uid  uuid := auth.uid();
  v_role text;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Booking not found.' using errcode = 'insufficient_privilege';
  end if;

  v_role := case
    when v_uid = b.renter_id then 'renter'
    when v_uid = b.landlord_id then 'landlord'
    when public.has_role('verifier') then 'staff'
  end;
  if v_role is null then
    raise exception 'This is not your booking.' using errcode = 'insufficient_privilege';
  end if;

  if b.status not in ('requested', 'accepted', 'confirmed')
     or (v_role = 'landlord' and b.status = 'requested') then
    raise exception 'This booking cannot be cancelled now.'
      using errcode = 'object_not_in_prerequisite_state';
  end if;

  if v_role = 'staff' and v_note is null then
    raise exception 'Add a note. Both people will see it.'
      using errcode = 'invalid_parameter_value';
  end if;

  update public.bookings set status = 'cancelled', cancelled_by = v_role where id = b.id;

  if b.status in ('accepted', 'confirmed') then
    perform public.booking_release_listing(b.listing_id);
  end if;

  perform public.booking_announce(b.id, case v_role
    when 'renter' then 'The renter cancelled the booking.'
    when 'landlord' then 'The landlord cancelled the booking.'
    -- A staff note is written by staff for both readers, so it may be shown.
    else 'Hano Homes cancelled this booking: ' || v_note
  end || case when b.status = 'confirmed'
              then ' The exact address is hidden again, and contact details in new messages are hidden.'
              else '' end);

  if v_role <> 'renter' then
    perform public.booking_notify(b.id, b.renter_id, 'booking_cancelled', 'Your booking was cancelled');
  end if;
  if v_role <> 'landlord' then
    perform public.booking_notify(b.id, b.landlord_id, 'booking_cancelled', 'A booking was cancelled');
  end if;

  if v_role = 'staff' then
    insert into public.moderation_events (action, subject_type, subject_id, note)
    values ('booking_cancelled', 'listing', coalesce(b.listing_id, b.id), v_note);
  end if;
end;
$fn$;
