create table public.active_production_bundles (
  production_line_id uuid primary key references public.production_lines(id) on delete cascade,
  bundle_id uuid not null references public.bundles(id) on delete cascade
);

create index active_production_bundles_bundle_idx on public.active_production_bundles(bundle_id);

alter table public.active_production_bundles enable row level security;
revoke all on public.active_production_bundles from public, anon, authenticated;
grant select, insert, update, delete on public.active_production_bundles to authenticated;

create policy "read active production bundles" on public.active_production_bundles
for select to authenticated
using ((select auth.uid()) is not null);

create policy "select active production bundle" on public.active_production_bundles
for insert to authenticated
with check (
  (select auth.uid()) is not null
  and (select auth.jwt()->'app_metadata'->>'app_access') is distinct from 'assembly'
  and (
    (select public.is_manager())
    or production_line_id = (
      select p.production_line_id from public.profiles p where p.id = (select auth.uid())
    )
  )
  and exists (
    select 1
    from public.bundle_panels bp
    join public.wall_panels w on w.id = bp.wall_panel_id
    where bp.bundle_id = active_production_bundles.bundle_id
      and w.production_line_id = active_production_bundles.production_line_id
      and w.status <> 'complete'
  )
);

create policy "switch active production bundle" on public.active_production_bundles
for update to authenticated
using (
  (select auth.uid()) is not null
  and (select auth.jwt()->'app_metadata'->>'app_access') is distinct from 'assembly'
  and (
    (select public.is_manager())
    or production_line_id = (
      select p.production_line_id from public.profiles p where p.id = (select auth.uid())
    )
  )
)
with check (
  (select auth.uid()) is not null
  and (select auth.jwt()->'app_metadata'->>'app_access') is distinct from 'assembly'
  and (
    (select public.is_manager())
    or production_line_id = (
      select p.production_line_id from public.profiles p where p.id = (select auth.uid())
    )
  )
  and exists (
    select 1
    from public.bundle_panels bp
    join public.wall_panels w on w.id = bp.wall_panel_id
    where bp.bundle_id = active_production_bundles.bundle_id
      and w.production_line_id = active_production_bundles.production_line_id
      and w.status <> 'complete'
  )
);

create policy "managers clear active production bundle" on public.active_production_bundles
for delete to authenticated
using ((select auth.uid()) is not null and (select public.is_manager()));

-- A selection only takes priority for unfinished walls in this view's line and project.
create or replace function public.production_queue(p_line uuid, p_project uuid default null)
returns setof public.wall_panels
language sql stable security invoker set search_path = '' as $$
  select w.*
  from public.wall_panels w
  left join public.bundle_panels bp on bp.wall_panel_id = w.id
  left join public.bundles b on b.id = bp.bundle_id
  left join public.pdf_pages p on p.id = w.pdf_page_id
  left join public.active_production_bundles active on active.production_line_id = p_line
  where w.production_line_id = p_line and w.status <> 'complete'
    and (p_project is null or w.project_id = p_project)
  order by case when b.id = active.bundle_id then 0 else 1 end,
    coalesce(b.production_order, w.sort_order::bigint * 100000),
    coalesce(b.id,w.id), coalesce(p.page_number,w.sort_order), w.id
$$;

-- Deferring a bundle must release it from the active display as part of the same operation.
create or replace function public.move_production_bundle(p_bundle uuid,p_before uuid default null) returns void
language plpgsql security invoker set search_path='' as $$
declare ids uuid[]; slots bigint[]; remaining uuid[]; ordered uuid[]; target int;
begin
 if auth.uid() is null or not public.is_manager() then raise exception 'Supervisor required to change the production plan'; end if;
 perform pg_catalog.pg_advisory_xact_lock(72751601);
 perform b.id from public.bundles b order by b.id for update;
 if not exists(select 1 from public.bundle_panels bp join public.wall_panels w on w.id=bp.wall_panel_id where bp.bundle_id=p_bundle and w.status<>'complete') then
  raise exception 'This bundle has no remaining walls. Refresh the plan.';
 end if;
 if p_before=p_bundle then return; end if;
 if p_before is not null and not exists(select 1 from public.bundle_panels bp join public.wall_panels w on w.id=bp.wall_panel_id where bp.bundle_id=p_before and w.status<>'complete') then
  raise exception 'The destination bundle changed. Refresh the plan.';
 end if;
 select array_agg(b.id order by b.production_order,b.id),array_agg(b.production_order order by b.production_order,b.id)
 into ids,slots from public.bundles b;
 remaining:=array_remove(ids,p_bundle);
 if p_before is null then ordered:=remaining||array[p_bundle];
 else
  target:=array_position(remaining,p_before);
  ordered:=coalesce(remaining[1:target-1],'{}'::uuid[])||array[p_bundle]||coalesce(remaining[target:array_length(remaining,1)],'{}'::uuid[]);
 end if;
 -- Reuse existing priority slots: unrelated legacy wall positions stay unchanged.
 update public.bundles b set production_order=slots[q.n]
 from unnest(ordered) with ordinality q(id,n) where b.id=q.id and b.production_order is distinct from slots[q.n];
 if p_before is null then
  delete from public.active_production_bundles where bundle_id=p_bundle;
 end if;
end $$;

notify pgrst, 'reload schema';
