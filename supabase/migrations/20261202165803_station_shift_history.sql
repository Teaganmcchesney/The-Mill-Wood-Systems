create function public.shop_work_date()
returns date language sql stable security invoker set search_path = '' as $$
  select (now() at time zone 'America/Edmonton')::date
$$;
revoke all on function public.shop_work_date() from public, anon, authenticated;
grant execute on function public.shop_work_date() to authenticated;

create table public.station_shifts (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.profiles(id) on delete restrict,
  work_date date not null,
  shift_name text not null check (shift_name in ('Day', 'Night')),
  auth_session_id uuid not null unique,
  crew_count integer check (crew_count between 0 and 100),
  shift_hours numeric(5,2) check (shift_hours between 0 and 24),
  unique (operator_id, work_date, shift_name)
);

create index station_shifts_work_date_idx on public.station_shifts(work_date, id);

alter table public.station_shifts enable row level security;
revoke all on public.station_shifts from public, anon, authenticated;
grant select on public.station_shifts to authenticated;
grant insert(operator_id, work_date, shift_name, auth_session_id) on public.station_shifts to authenticated;
grant update(auth_session_id, crew_count, shift_hours) on public.station_shifts to authenticated;

create policy "work tabs read station shifts" on public.station_shifts
for select to authenticated using (
  (select auth.uid()) is not null and ((select public.is_manager()) or (select auth.jwt()->'app_metadata'->>'app_access') = 'line_operator')
);
create policy "operators start dated shifts" on public.station_shifts
for insert to authenticated with check (
  operator_id = (select auth.uid()) and (select auth.jwt()->'app_metadata'->>'app_access') = 'line_operator'
  and auth_session_id = nullif((select auth.jwt()->>'session_id'), '')::uuid
  and work_date between (now() at time zone 'America/Edmonton')::date - 1 and (now() at time zone 'America/Edmonton')::date
);
create policy "operators resume own shift" on public.station_shifts
for update to authenticated using (
  operator_id = (select auth.uid()) and (select auth.jwt()->'app_metadata'->>'app_access') = 'line_operator'
  and work_date between (now() at time zone 'America/Edmonton')::date - 1 and (now() at time zone 'America/Edmonton')::date
) with check (
  operator_id = (select auth.uid()) and (select auth.jwt()->'app_metadata'->>'app_access') = 'line_operator'
  and auth_session_id = nullif((select auth.jwt()->>'session_id'), '')::uuid
);
create policy "managers record station shift hours" on public.station_shifts
for update to authenticated using ((select public.is_manager()))
with check ((select public.is_manager()));

create function public.current_station_shift()
returns uuid language sql stable security invoker set search_path = '' as $$
  select s.id from public.station_shifts s
  where s.operator_id = (select auth.uid())
    and s.auth_session_id = nullif((select auth.jwt()->>'session_id'), '')::uuid
$$;

create function public.start_station_shift(p_work_date date, p_shift_name text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  current_id uuid;
  session_id uuid := nullif((select auth.jwt()->>'session_id'), '')::uuid;
begin
  if session_id is null or (select auth.jwt()->'app_metadata'->>'app_access') = 'line_operator' is not true then
    raise exception 'Sign in with your line account to start a shift';
  end if;
  current_id := public.current_station_shift();
  if current_id is not null then return current_id; end if;
  insert into public.station_shifts (operator_id, work_date, shift_name, auth_session_id)
  values (auth.uid(), p_work_date, p_shift_name, session_id)
  on conflict (operator_id, work_date, shift_name)
  do update set auth_session_id = excluded.auth_session_id
  returning id into current_id;
  return current_id;
end
$$;

revoke all on function public.current_station_shift(), public.start_station_shift(date,text) from public, anon, authenticated;
grant execute on function public.current_station_shift(), public.start_station_shift(date,text) to authenticated;

alter table public.completion_logs
  add column station_shift_id uuid references public.station_shifts(id) on delete restrict,
  add column project_code text,
  add column project_name text;

create index completion_logs_station_shift_idx on public.completion_logs(station_shift_id, id);

-- Retain the completed event if the admin later removes its drawing package.
alter table public.completion_logs
  alter column wall_panel_id drop not null,
  drop constraint completion_logs_wall_panel_id_fkey,
  add constraint completion_logs_wall_panel_id_fkey foreign key (wall_panel_id)
    references public.wall_panels(id) on delete set null;

update public.completion_logs c
set project_code = p.code, project_name = p.name
from public.wall_panels w join public.projects p on p.id = w.project_id
where w.id = c.wall_panel_id;

create function public.capture_station_shift_completion()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  select p.code, p.name into new.project_code, new.project_name
  from public.wall_panels w join public.projects p on p.id = w.project_id
  where w.id = new.wall_panel_id;

  new.station_shift_id := null;
  if new.completed_by = (select auth.uid()) then
    new.station_shift_id := public.current_station_shift();
  end if;
  return new;
end
$$;

create trigger capture_station_shift_completion before insert on public.completion_logs
for each row execute function public.capture_station_shift_completion();

revoke all on function public.capture_station_shift_completion() from public, anon, authenticated;

create function public.unshifted_completions(p_from date, p_through date)
returns setof public.completion_logs
language sql stable security invoker set search_path = '' as $$
  select c.*
  from public.completion_logs c
  where c.station_shift_id is null
    and c.completed_at >= (p_from::timestamp at time zone 'America/Edmonton')
    and c.completed_at < ((p_through + 1)::timestamp at time zone 'America/Edmonton')
  order by c.completed_at desc, c.id
$$;

revoke all on function public.unshifted_completions(date,date) from public, anon, authenticated;
grant execute on function public.unshifted_completions(date,date) to authenticated;

notify pgrst, 'reload schema';
