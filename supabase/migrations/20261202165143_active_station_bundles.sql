create table public.active_station_bundles (
  operator_id uuid primary key references public.profiles(id) on delete cascade,
  production_line_id uuid not null references public.production_lines(id) on delete cascade,
  bundle_id uuid not null references public.bundles(id) on delete cascade,
  unique (production_line_id, bundle_id)
);

create index active_station_bundles_bundle_idx on public.active_station_bundles(bundle_id);

alter table public.active_station_bundles enable row level security;
revoke all on public.active_station_bundles from public, anon, authenticated;
grant select, insert, update, delete on public.active_station_bundles to authenticated;

create policy "shop and yard read active stations" on public.active_station_bundles
for select to authenticated using (
  (select auth.uid()) is not null
  and (
    (select public.is_manager())
    or (select auth.jwt()->'app_metadata'->>'app_access') = 'line_operator'
  )
);

create policy "operator starts own station" on public.active_station_bundles
for insert to authenticated with check (
  operator_id = (select auth.uid())
  and (select auth.jwt()->'app_metadata'->>'app_access') = 'line_operator'
  and public.can_operate_production_line(production_line_id)
  and exists (
    select 1
    from public.bundle_panels bp
    join public.wall_panels w on w.id = bp.wall_panel_id
    where bp.bundle_id = active_station_bundles.bundle_id
      and w.production_line_id = active_station_bundles.production_line_id
      and w.status <> 'complete'
  )
);

create policy "operator switches own station" on public.active_station_bundles
for update to authenticated using (
  operator_id = (select auth.uid())
  and (select auth.jwt()->'app_metadata'->>'app_access') = 'line_operator'
  and public.can_operate_production_line(production_line_id)
) with check (
  operator_id = (select auth.uid())
  and (select auth.jwt()->'app_metadata'->>'app_access') = 'line_operator'
  and public.can_operate_production_line(production_line_id)
  and exists (
    select 1
    from public.bundle_panels bp
    join public.wall_panels w on w.id = bp.wall_panel_id
    where bp.bundle_id = active_station_bundles.bundle_id
      and w.production_line_id = active_station_bundles.production_line_id
      and w.status <> 'complete'
  )
);

create policy "operator clears own station" on public.active_station_bundles
for delete to authenticated using (
  operator_id = (select auth.uid())
  and (select auth.jwt()->'app_metadata'->>'app_access') = 'line_operator'
  and public.can_operate_production_line(production_line_id)
);

CREATE OR REPLACE FUNCTION public.complete_wall_panel(p_wall_panel_id uuid, p_completed_by uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  wall record;
begin
  select * into wall from public.wall_panels where id = p_wall_panel_id for update;
  if wall.id is null then
    raise exception 'Wall panel not found';
  end if;

  if auth.uid() is null or p_completed_by is distinct from auth.uid() then
    raise exception 'Completion user must match the signed-in user';
  end if;

  if not public.can_operate_production_line(wall.production_line_id) then
    raise exception 'Wall is not assigned to a production line you can operate';
  end if;

  if wall.status = 'complete' then
    return;
  end if;

  if auth.jwt()->'app_metadata'->>'app_access' = 'line_operator'
    and exists (select 1 from public.bundle_panels bp where bp.wall_panel_id = wall.id)
    and (
      exists (select 1 from public.active_station_bundles s where s.operator_id = auth.uid())
      or exists (
        select 1 from public.active_station_bundles s
        join public.bundle_panels bp on bp.bundle_id = s.bundle_id
        where s.production_line_id = wall.production_line_id and bp.wall_panel_id = wall.id
      )
    ) then
    perform s.operator_id
    from public.active_station_bundles s
    join public.bundle_panels bp on bp.bundle_id = s.bundle_id
    where s.operator_id = auth.uid() and s.production_line_id = wall.production_line_id
      and bp.wall_panel_id = wall.id
    for share of s;
    if not found then
      raise exception 'Select this bundle for your line before completing walls';
    end if;
  end if;

  update public.wall_panels
  set status = 'complete'
  where id = p_wall_panel_id;

  insert into public.completion_logs (
    wall_panel_id,
    wall_id,
    wall_type,
    lineal_feet,
    production_line_id,
    completed_by
  )
  values (
    wall.id,
    wall.wall_id,
    wall.wall_type,
    wall.lineal_feet,
    wall.production_line_id,
    p_completed_by
  );
end;
$function$;

notify pgrst, 'reload schema';
