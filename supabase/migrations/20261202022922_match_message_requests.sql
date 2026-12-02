-- Match message requests: a newly created mutual match starts as a request.
-- Existing matches and conversations are intentionally left unchanged.

create table public.match_message_requests (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null unique references public.matches(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint match_message_requests_distinct_users
    check (requester_id <> recipient_id)
);

alter table public.match_message_requests enable row level security;

revoke all on public.match_message_requests from anon, authenticated;
grant select, insert on public.match_message_requests to authenticated;
grant update (status, responded_at) on public.match_message_requests to authenticated;

create policy "Participants can view their match message requests"
on public.match_message_requests
for select
to authenticated
using (requester_id = (select auth.uid()) or recipient_id = (select auth.uid()));

create policy "Requester can create a request for their match"
on public.match_message_requests
for insert
to authenticated
with check (
  requester_id = (select auth.uid())
  and exists (
    select 1
    from public.matches m
    where m.id = match_message_requests.match_id
      and (
        (m.user1_id = match_message_requests.requester_id
          and m.user2_id = match_message_requests.recipient_id)
        or
        (m.user2_id = match_message_requests.requester_id
          and m.user1_id = match_message_requests.recipient_id)
      )
  )
);

create policy "Recipient can respond to pending request"
on public.match_message_requests
for update
to authenticated
using (
  recipient_id = (select auth.uid())
  and status = 'pending'
)
with check (
  recipient_id = (select auth.uid())
  and status in ('accepted', 'rejected')
);

create or replace function public.prevent_messages_before_match_request_acceptance()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  request_status text;
begin
  select r.status
    into request_status
  from public.match_message_requests r
  where r.match_id = new.match_id;

  if request_status = 'pending' then
    raise exception using
      errcode = 'P0001',
      message = 'MATCH_REQUEST_PENDING';
  elsif request_status = 'rejected' then
    raise exception using
      errcode = 'P0001',
      message = 'MATCH_REQUEST_REJECTED';
  end if;

  return new;
end;
$$;

revoke execute on function public.prevent_messages_before_match_request_acceptance() from public, anon, authenticated;

create trigger prevent_messages_before_match_request_acceptance
before insert on public.messages
for each row
execute function public.prevent_messages_before_match_request_acceptance();
