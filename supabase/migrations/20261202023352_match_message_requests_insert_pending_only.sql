-- Prevent the requester from pre-accepting or pre-rejecting their own request.
drop policy if exists "Requester can create a request for their match" on public.match_message_requests;

create policy "Requester can create a pending request for their match"
on public.match_message_requests
for insert
to authenticated
with check (
  requester_id = (select auth.uid())
  and status = 'pending'
  and responded_at is null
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
