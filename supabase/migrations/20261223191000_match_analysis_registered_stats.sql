begin;
update public.players set free_fire_ign=case when name='EG-ASUS' then 'VPN Krishna' else name end where free_fire_ign is null;
create table public.match_results (
 id uuid primary key default gen_random_uuid(),
 earning_id uuid references public.earnings(id) on delete set null,
 tournament_label text not null check(length(trim(tournament_label)) between 1 and 120),
 match_date date not null,
 screenshot_hash text not null unique check(screenshot_hash ~ '^[0-9a-f]{64}$'),
 placement integer not null check(placement between 1 and 12),
 placement_points integer not null check(placement_points between 0 and 1000),
 guest_kills integer not null check(guest_kills between 0 and 200),
 player_stats jsonb not null check(jsonb_typeof(player_stats)='array'),
 team_kills integer not null check(team_kills between 0 and 200),
 total_points integer generated always as (team_kills+placement_points) stored,
 created_at timestamptz not null default now(),
 created_by uuid not null default auth.uid()
);
alter table public.match_results enable row level security;
revoke all on public.match_results from public,anon,authenticated;
grant select,insert,delete on public.match_results to authenticated;
create policy match_read on public.match_results for select to authenticated using(public.is_authorized_admin() or public.is_authorized_viewer());
create policy match_insert on public.match_results for insert to authenticated with check(public.is_authorized_admin() and created_by=auth.uid());
create policy match_delete on public.match_results for delete to authenticated using(public.is_authorized_admin());
create function public.validate_match_result() returns trigger language plpgsql set search_path='' as $$
declare r jsonb; seen uuid[] := array[]::uuid[]; pid uuid; k integer; n text;
begin
 if jsonb_array_length(new.player_stats)>4 then raise exception 'Maximum four registered players'; end if;
 new.team_kills:=new.guest_kills;
 for r in select value from jsonb_array_elements(new.player_stats) loop
  pid:=(r->>'player_id')::uuid;
  if pid is null or pid=any(seen) or not exists(select 1 from public.players where id=pid) then raise exception 'Invalid or duplicate registered player'; end if;
  seen:=array_append(seen,pid);
  foreach n in array array['kills','assists','damage','revivals','survival_seconds'] loop
   if r->>n is null or (r->>n) !~ '^[0-9]+$' or (r->>n)::numeric>1000000 then raise exception 'Invalid player statistic: %',n; end if;
  end loop;
  k:=(r->>'kills')::integer;
  if k>100 then raise exception 'Invalid kills'; end if;
  new.team_kills:=new.team_kills+k;
 end loop;
 return new;
end $$;
create trigger validate_match before insert on public.match_results for each row execute function public.validate_match_result();
revoke all on function public.validate_match_result() from public,anon,authenticated;
create index match_results_tournament_idx on public.match_results(earning_id,match_date);
commit;