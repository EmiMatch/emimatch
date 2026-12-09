create schema if not exists private;

alter table public.profiles
  add column if not exists provincia text;

create table if not exists private.profile_locations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  latitude_coarse numeric(4,2) not null,
  longitude_coarse numeric(5,2) not null,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint profile_locations_latitude_range check (latitude_coarse between -90 and 90),
  constraint profile_locations_longitude_range check (longitude_coarse between -180 and 180)
);

alter table private.profile_locations enable row level security;
revoke all on table private.profile_locations from public, anon, authenticated;

create or replace function public.set_my_approx_location(
  p_lat double precision,
  p_lon double precision,
  p_enabled boolean default true
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'authentication required';
  end if;

  if p_enabled is not true then
    delete from private.profile_locations where user_id = v_user_id;
    return;
  end if;

  if p_lat is null or p_lon is null or p_lat < -90 or p_lat > 90 or p_lon < -180 or p_lon > 180 then
    raise exception 'invalid coordinates';
  end if;

  insert into private.profile_locations (user_id, latitude_coarse, longitude_coarse, enabled, updated_at)
  values (v_user_id, round(p_lat::numeric, 2), round(p_lon::numeric, 2), true, now())
  on conflict (user_id) do update
    set latitude_coarse = excluded.latitude_coarse,
        longitude_coarse = excluded.longitude_coarse,
        enabled = true,
        updated_at = now();
end;
$function$;

create or replace function public.has_my_approx_location()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from private.profile_locations l
    where l.user_id = (select auth.uid()) and l.enabled = true
  );
$function$;

create or replace function public.get_nearby_profiles(p_radius_km integer default 50)
returns table (
  id uuid,
  nombre text,
  edad integer,
  ciudad text,
  provincia text,
  foto_url text,
  intereses text,
  gender_identity text,
  distancia_km integer
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    p.id,
    p.nombre,
    p.edad,
    p.ciudad,
    p.provincia,
    p.foto_url,
    p.intereses,
    p.gender_identity,
    round(6371.0 * acos(least(1.0, greatest(-1.0,
      sin(radians(me.latitude_coarse::double precision)) *
      sin(radians(other_loc.latitude_coarse::double precision)) +
      cos(radians(me.latitude_coarse::double precision)) *
      cos(radians(other_loc.latitude_coarse::double precision)) *
      cos(radians(other_loc.longitude_coarse::double precision - me.longitude_coarse::double precision))
    ))))::integer as distancia_km
  from private.profile_locations me
  join private.profile_locations other_loc
    on other_loc.user_id <> me.user_id
   and other_loc.enabled = true
  join public.profiles p on p.id = other_loc.user_id
  where me.user_id = (select auth.uid())
    and me.enabled = true
    and 6371.0 * acos(least(1.0, greatest(-1.0,
      sin(radians(me.latitude_coarse::double precision)) *
      sin(radians(other_loc.latitude_coarse::double precision)) +
      cos(radians(me.latitude_coarse::double precision)) *
      cos(radians(other_loc.latitude_coarse::double precision)) *
      cos(radians(other_loc.longitude_coarse::double precision - me.longitude_coarse::double precision))
    ))) <= least(greatest(coalesce(p_radius_km, 50), 1), 200)
  order by distancia_km asc
  limit 100;
$function$;

revoke all on function public.set_my_approx_location(double precision, double precision, boolean) from public, anon;
revoke all on function public.has_my_approx_location() from public, anon;
revoke all on function public.get_nearby_profiles(integer) from public, anon;
grant execute on function public.set_my_approx_location(double precision, double precision, boolean) to authenticated;
grant execute on function public.has_my_approx_location() to authenticated;
grant execute on function public.get_nearby_profiles(integer) to authenticated;

comment on table private.profile_locations is
  'Private coarse location used only for the opt-in nearby people feature; coordinates are rounded to two decimal places and never returned by the API.';
