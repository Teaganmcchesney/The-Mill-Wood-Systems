create schema if not exists private;

-- Claims on either queue serialize by bundle so a stale Interior pick cannot
-- take a bundle after Exterior has moved its remaining work.
create function private.keep_exterior_bundle_together()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.bundle_id::text, 49231));

  if not exists (
    select 1 from public.bundle_panels bp
    join public.wall_panels w on w.id = bp.wall_panel_id
    where bp.bundle_id = new.bundle_id
      and w.production_line_id = new.production_line_id
      and w.status <> 'complete'
  ) then
    raise exception using errcode = 'PWB01', message = 'This bundle changed queues or has no walls left. Refresh and pick another bundle.';
  end if;

  if not exists (
    select 1 from public.production_lines l
    where l.id = new.production_line_id and lower(trim(l.name)) in ('sheathed', 'exterior')
  ) then
    return new;
  end if;

  if exists (
    select 1 from public.active_station_bundles s
    join public.bundle_panels bp on bp.bundle_id = s.bundle_id
    join public.wall_panels w on w.id = bp.wall_panel_id
    where s.bundle_id = new.bundle_id and s.production_line_id <> new.production_line_id
      and w.production_line_id = s.production_line_id and w.status <> 'complete'
  ) then
    raise exception using errcode = 'PWB01', message = 'The Interior crew is already working on this bundle.';
  end if;

  update public.wall_panels w
  set production_line_id = new.production_line_id
  from public.bundle_panels bp, public.production_lines source
  where bp.bundle_id = new.bundle_id and bp.wall_panel_id = w.id
    and source.id = w.production_line_id and lower(trim(source.name)) = 'interior'
    and w.status <> 'complete';

  return new;
end
$$;

revoke all on function private.keep_exterior_bundle_together() from public, anon, authenticated;

create trigger keep_station_exterior_bundle_together
after insert or update of production_line_id, bundle_id on public.active_station_bundles
for each row execute function private.keep_exterior_bundle_together();

create trigger keep_queue_exterior_bundle_together
after insert or update of production_line_id, bundle_id on public.active_production_bundles
for each row execute function private.keep_exterior_bundle_together();

-- Finish routing work for Exterior stations that selected a bundle before this release.
update public.wall_panels w
set production_line_id = s.production_line_id
from public.active_station_bundles s
join public.production_lines target on target.id = s.production_line_id
join public.bundle_panels bp on bp.bundle_id = s.bundle_id,
public.production_lines source
where bp.wall_panel_id = w.id and w.status <> 'complete'
  and lower(trim(target.name)) in ('sheathed', 'exterior')
  and source.id = w.production_line_id and lower(trim(source.name)) = 'interior'
  and not exists (
    select 1 from public.active_station_bundles other
    where other.bundle_id = s.bundle_id and other.production_line_id = w.production_line_id
  );
