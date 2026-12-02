-- Keep request changes in sync with the inbox's existing Realtime subscription.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'match_message_requests'
  ) then
    alter publication supabase_realtime add table public.match_message_requests;
  end if;
end
$$;
