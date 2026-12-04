create table public.shared_shift_manpower (
  shift_date date not null,
  shift_name text not null check (shift_name in ('Day', 'Night')),
  crew_count integer not null check (crew_count between 0 and 100),
  shift_hours numeric(5,2) not null check (shift_hours between 0 and 24),
  primary key (shift_date, shift_name)
);

alter table public.shared_shift_manpower enable row level security;
revoke all on public.shared_shift_manpower from public, anon, authenticated;
grant select, insert, update on public.shared_shift_manpower to authenticated;

create function public.can_enter_shop_manpower()
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and (p.role in ('admin', 'supervisor')
        or (p.role = 'shop_user' and (select auth.jwt()->'app_metadata'->>'app_access') = 'line_operator'))
  )
$$;

revoke all on function public.can_enter_shop_manpower() from public, anon, authenticated;
grant execute on function public.can_enter_shop_manpower() to authenticated;

create policy "work tabs read shared manpower" on public.shared_shift_manpower
for select to authenticated using ((select public.can_enter_shop_manpower()));

create policy "work tabs enter shared manpower" on public.shared_shift_manpower
for insert to authenticated with check ((select public.can_enter_shop_manpower()));

create policy "work tabs update shared manpower" on public.shared_shift_manpower
for update to authenticated using ((select public.can_enter_shop_manpower()))
with check ((select public.can_enter_shop_manpower()));

-- Save the line and shared entries in the same transaction.
create function public.save_shop_manpower(
  p_date date, p_shift text, p_lines jsonb, p_shared_count integer default null, p_shared_hours numeric default null
)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not public.can_enter_shop_manpower() then raise exception 'An operations login is required'; end if;
  if p_shift is null or p_shift not in ('Day', 'Night') then raise exception 'Choose Day or Night shift'; end if;

  insert into public.shift_manpower (production_line_id, shift_date, shift_name, crew_count, shift_hours)
  select line.production_line_id, p_date, p_shift, line.crew_count, line.shift_hours
  from jsonb_to_recordset(p_lines) as line(production_line_id uuid, crew_count integer, shift_hours numeric)
  on conflict (production_line_id, shift_date, shift_name)
  do update set crew_count = excluded.crew_count, shift_hours = excluded.shift_hours;

  if p_shared_count is not null or p_shared_hours is not null then
    insert into public.shared_shift_manpower (shift_date, shift_name, crew_count, shift_hours)
    values (p_date, p_shift, p_shared_count, p_shared_hours)
    on conflict (shift_date, shift_name)
    do update set crew_count = excluded.crew_count, shift_hours = excluded.shift_hours;
  end if;
end;
$$;

revoke all on function public.save_shop_manpower(date,text,jsonb,integer,numeric) from public, anon, authenticated;
grant execute on function public.save_shop_manpower(date,text,jsonb,integer,numeric) to authenticated;

notify pgrst, 'reload schema';
