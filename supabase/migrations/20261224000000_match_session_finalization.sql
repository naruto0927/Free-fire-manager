create table public.match_sessions (
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(trim(title)) between 1 and 120),
 match_date date not null,
 status text not null default 'in_progress' check(status in ('in_progress','awaiting_results','completed')),
 earning_id uuid unique references public.earnings(id),
 created_by uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 check((status='completed')=(earning_id is not null))
);
alter table public.match_sessions enable row level security;
revoke all on public.match_sessions from public,anon,authenticated;
grant select,insert on public.match_sessions to authenticated;
grant update(status) on public.match_sessions to authenticated;
create policy session_read on public.match_sessions for select to authenticated using(public.is_authorized_admin() or public.is_authorized_viewer());
create policy session_insert on public.match_sessions for insert to authenticated with check(public.is_authorized_admin() and created_by=auth.uid() and status='in_progress' and earning_id is null);
create policy session_status on public.match_sessions for update to authenticated using(public.is_authorized_admin() and earning_id is null) with check(public.is_authorized_admin() and earning_id is null and status in ('in_progress','awaiting_results'));
alter table public.match_results add column session_id uuid references public.match_sessions(id);
create index match_results_session_idx on public.match_results(session_id);
create function public.match_session_attach() returns trigger language plpgsql set search_path='' as $$
declare s public.match_sessions%rowtype;
begin
 if new.session_id is not null then
 select * into s from public.match_sessions where id=new.session_id for share;
 if not found then raise exception 'Unknown match session'; end if;
 if new.earning_id is not null and new.earning_id is distinct from s.earning_id then raise exception 'Tournament mismatch'; end if;
 new.earning_id:=s.earning_id;
 new.tournament_label:=s.title;
 new.match_date:=s.match_date;
 end if;
 return new;
end $$;
create trigger attach_match_session before insert on public.match_results for each row execute function public.match_session_attach();
revoke all on function public.match_session_attach() from public,anon,authenticated;
create function public.finalize_match_session(
 p_session_id uuid,p_prize_money_paise bigint,p_entry_fee_paise bigint,p_tournament_result text,
 p_position integer default null,p_standings_path text default null,p_certificate_path text default null,
 p_tournament_type text default null,p_description text default null,p_earned_at timestamptz default now(),p_is_outside_session boolean default false
) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.match_sessions%rowtype; result jsonb; eid uuid;
begin
 if auth.uid() is null or not public.is_authorized_admin() then raise exception 'Administrator required'; end if;
 select * into s from public.match_sessions where id=p_session_id for update;
 if not found then raise exception 'Session not found'; end if;
 if s.earning_id is not null then return jsonb_build_object('earning_id',s.earning_id,'idempotent_replay',true); end if;
 if (p_earned_at at time zone 'Asia/Kolkata')::date is distinct from s.match_date then raise exception 'Tournament date must match session date'; end if;
 result:=public.record_tournament(p_prize_money_paise,p_entry_fee_paise,p_tournament_result,p_position,p_standings_path,p_certificate_path,s.title,p_tournament_type,p_description,p_earned_at,p_is_outside_session,'match-session:'||s.id::text);
 eid:=(result->>'earning_id')::uuid;
 if eid is null then raise exception 'Missing tournament ID'; end if;
 update public.match_sessions set earning_id=eid,status='completed' where id=s.id;
 update public.match_results set earning_id=eid where session_id=s.id;
 return result;
end $$;
revoke all on function public.finalize_match_session(uuid,bigint,bigint,text,integer,text,text,text,text,timestamptz,boolean) from public,anon;
grant execute on function public.finalize_match_session(uuid,bigint,bigint,text,integer,text,text,text,text,timestamptz,boolean) to authenticated;
