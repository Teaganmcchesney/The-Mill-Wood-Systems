create function public.can_operate_production_line(p_line uuid)
returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (select auth.jwt()->'app_metadata'->>'app_access') is distinct from 'assembly'
      and (
        p.role in ('admin', 'supervisor')
        or (p.role = 'shop_user' and (
          p.production_line_id = p_line
          or (select auth.jwt()->'app_metadata'->>'app_access') = 'line_operator'
        ))
      )
  )
$$;

revoke all on function public.can_operate_production_line(uuid) from public, anon, authenticated;
grant execute on function public.can_operate_production_line(uuid) to authenticated;

alter policy "shop can mark assigned walls" on public.wall_panels
using (public.can_operate_production_line(production_line_id))
with check (public.can_operate_production_line(production_line_id));

alter policy "select active production bundle" on public.active_production_bundles
with check (
  public.can_operate_production_line(production_line_id)
  and exists (
    select 1
    from public.bundle_panels bp
    join public.wall_panels w on w.id = bp.wall_panel_id
    where bp.bundle_id = active_production_bundles.bundle_id
      and w.production_line_id = active_production_bundles.production_line_id
      and w.status <> 'complete'
  )
);

alter policy "switch active production bundle" on public.active_production_bundles
using (public.can_operate_production_line(production_line_id))
with check (
  public.can_operate_production_line(production_line_id)
  and exists (
    select 1
    from public.bundle_panels bp
    join public.wall_panels w on w.id = bp.wall_panel_id
    where bp.bundle_id = active_production_bundles.bundle_id
      and w.production_line_id = active_production_bundles.production_line_id
      and w.status <> 'complete'
  )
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

revoke all on function public.complete_wall_panel(uuid, uuid) from public, anon, authenticated;
grant execute on function public.complete_wall_panel(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
