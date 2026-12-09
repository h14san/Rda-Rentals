-- Two fixes from the security review of 2026-12-04.
--
-- 1. Listing photos could be listed by anyone.
--    `listing-images` is a public bucket, so a photo is served by its URL
--    without any policy. The select policy on storage.objects was therefore
--    never needed to show photos; all it added was the ability to *list* the
--    bucket, with the public key that ships in the app. That listed the photos
--    of drafts, refused and suspended listings, and, through the
--    {user_id}/{listing_id}/ folder names, which account owns which listing.
--    Listing is now the owner's own folder only. Storage needs select as well
--    as delete to remove a file, so the owner keeps that.
--
-- 2. Nothing limited how often one person could call the AI.
--    Sign-up is open, so anyone could loop "Ask about this place" or smart
--    search until the shared Gemini quota ran out, and then the AI would stop
--    for everybody. Each signed-in person now gets AI_DAILY_LIMIT calls a day
--    (Kigali time), counted here and checked by both Edge Functions before
--    they call the model.

drop policy if exists listing_images_public_read on storage.objects;

create policy listing_images_read_own_folder on storage.objects
  for select to authenticated
  using (
    bucket_id = 'listing-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- One row per person per day. RLS on with no policy at all: nobody reads or
-- writes it except consume_ai_call(). It goes with the account (cascade).
create table public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  calls integer not null default 0,
  primary key (user_id, day)
);

alter table public.ai_usage enable row level security;

-- Counts one AI call for the caller and says whether it is within today's
-- allowance. A refused call is counted too, which is harmless: it only keeps
-- the answer "no" for the rest of the day. Calling this directly can only use
-- up the caller's own allowance.
create function public.consume_ai_call()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  ai_daily_limit constant integer := 50;
  uid uuid := auth.uid();
  today date := (now() at time zone 'Africa/Kigali')::date;
  used integer;
begin
  if uid is null then
    raise exception 'Sign in to use this.' using errcode = 'insufficient_privilege';
  end if;

  insert into ai_usage (user_id, day, calls)
  values (uid, today, 1)
  on conflict (user_id, day) do update set calls = ai_usage.calls + 1
  returning calls into used;

  -- Only today's count matters; older rows are cleared as we go.
  delete from ai_usage where user_id = uid and day < today - 1;

  return used <= ai_daily_limit;
end;
$$;

revoke execute on function public.consume_ai_call() from public, anon;
grant execute on function public.consume_ai_call() to authenticated;
