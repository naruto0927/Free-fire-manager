create or replace function public.validate_match_result() returns trigger language plpgsql set search_path='' as $$
declare r jsonb; seen uuid[] := array[]::uuid[]; pid uuid; k integer; n text;
begin
 if jsonb_array_length(new.player_stats)>4 then raise exception 'Maximum four registered players'; end if;
 new.team_kills:=new.guest_kills;
 for r in select value from jsonb_array_elements(new.player_stats) loop
  pid:=(r->>'player_id')::uuid;
  if pid is null or pid=any(seen) or not exists(select 1 from public.players where id=pid) then raise exception 'Invalid or duplicate registered player'; end if;
  seen:=array_append(seen,pid);
  if r->>'kills' is null or (r->>'kills') !~ '^[0-9]{1,3}$' or (r->>'kills')::numeric>100 then raise exception 'Invalid kills'; end if;
  foreach n in array array['assists','damage','revivals','survival_seconds'] loop
   if r ? n and (r->>n is null or (r->>n) !~ '^[0-9]{1,7}$' or (r->>n)::numeric>1000000) then raise exception 'Invalid historical statistic: %',n; end if;
  end loop;
  k:=(r->>'kills')::integer;
  new.team_kills:=new.team_kills+k;
 end loop;
 return new;
end $$;
revoke all on function public.validate_match_result() from public,anon,authenticated;