import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";
const code = ts.transpileModule(
  readFileSync(new URL("../lib/production-queue.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.ES2022 } },
).outputText;
const { sortProductionWalls } = await import(
  "data:text/javascript;base64," + Buffer.from(code).toString("base64")
);
const id = (n) => "00000000-0000-0000-0000-" + String(n).padStart(12, "0");
test("B6 moves as a whole ahead of B1 on both lines; immutable bottom-to-top order, undo, and security", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.user',true),'')::uuid$$;
 create function public.is_manager() returns boolean language sql stable as $$select auth.uid()='${id(100)}'::uuid$$;
 grant usage on schema auth to authenticated;
 create table bundles(id uuid primary key,bundle_id text,imported_at timestamptz default now(),stacked_at timestamptz);
 create table wall_panels(id uuid primary key,sort_order int,status text,production_line_id uuid,page int);
 create table bundle_panels(bundle_id uuid references bundles(id),wall_panel_id uuid references wall_panels(id));
 alter table bundles enable row level security;
 create policy read_bundles on bundles for select to authenticated using(true);
 grant select on bundles,bundle_panels,wall_panels to authenticated;
 insert into bundles(id,bundle_id) values('${id(1)}','B1'),('${id(2)}','B2'),('${id(6)}','B6');
 insert into wall_panels values('${id(11)}',10,'queued','${id(9001)}',1),('${id(12)}',20,'queued','${id(9001)}',2),('${id(21)}',30,'queued','${id(9002)}',3),('${id(60)}',600,'queued','${id(9001)}',60),('${id(61)}',610,'queued','${id(9002)}',61),('${id(62)}',620,'queued','${id(9001)}',62),('${id(99)}',25,'queued','${id(9001)}',99);
 insert into bundle_panels values('${id(1)}','${id(11)}'),('${id(1)}','${id(12)}'),('${id(2)}','${id(21)}'),('${id(6)}','${id(60)}'),('${id(6)}','${id(61)}'),('${id(6)}','${id(62)}');`);
    await db.exec(`create table pdf_pages(id uuid primary key,page_number int);
 alter table wall_panels add column pdf_page_id uuid;
 alter table wall_panels add column project_id uuid default '${id(200)}';
 insert into pdf_pages select id,page from wall_panels;
 update wall_panels set pdf_page_id=id;
 grant select on pdf_pages to authenticated;`);
    await db.exec(
      readFileSync(
        new URL(
          "../supabase/migrations/20261105183838_bundle_production_order.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const snapshot = (await db.query("select * from wall_panels order by id"))
      .rows;
    await db.exec(
      `select set_config('app.user','${id(100)}',false);set role authenticated;`,
    );
    await db.query("select move_production_bundle($1,$2)", [id(6), id(1)]);
    const readQueue = async () => {
      const rows = (
        await db.query(
          "select w.*,b.id bid,b.bundle_id,b.production_order from wall_panels w left join bundle_panels bp on bp.wall_panel_id=w.id left join bundles b on b.id=bp.bundle_id",
        )
      ).rows;
      return sortProductionWalls(
        rows
          .filter((w) => w.status !== "complete")
          .map((w) => ({
            ...w,
            pdf_pages: { page_number: w.page },
            bundle_panels: w.bid
              ? [
                  {
                    bundles: {
                      id: w.bid,
                      bundle_id: w.bundle_id,
                      production_order: w.production_order,
                    },
                  },
                ]
              : [],
          })),
      );
    };
    assert.equal(
      (
        await db.query("select page from production_queue($1,null) limit 1", [
          id(9001),
        ])
      ).rows[0].page,
      60,
    );
    assert.equal(
      (
        await db.query("select page from production_queue($1,null) limit 1", [
          id(9002),
        ])
      ).rows[0].page,
      61,
    );
    assert.equal(
      (
        await db.query("select count(*)::int n from production_queue($1,$2)", [
          id(9001),
          id(201),
        ])
      ).rows[0].n,
      0,
    );
    let queue = await readQueue();
    assert.deepEqual(
      queue.filter((w) => w.production_line_id === id(9001)).map((w) => w.page),
      [60, 62, 99, 1, 2],
    );
    assert.deepEqual(
      queue.filter((w) => w.production_line_id === id(9002)).map((w) => w.page),
      [61, 3],
    );
    // No completion, physical stack, LF, or wall sort fields are changed to schedule a bundle.
    assert.deepEqual(
      (await db.query("select * from wall_panels order by id")).rows,
      snapshot,
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from bundles where stacked_at is not null",
        )
      ).rows[0].n,
      0,
    );
    const before = (
      await db.query("select id,production_order from bundles order by id")
    ).rows;
    await assert.rejects(
      db.query("select move_production_bundle($1,$2)", [id(6), id(777)]),
      /destination bundle changed/i,
    );
    assert.deepEqual(
      (await db.query("select id,production_order from bundles order by id"))
        .rows,
      before,
    );
    await assert.rejects(
      db.query("update bundles set stacked_at=now() where id=$1", [id(6)]),
      /permission denied/i,
    );
    await db.exec(
      `reset role;update wall_panels set status='complete' where id='${id(60)}';set role authenticated;`,
    );
    queue = await readQueue();
    assert.equal(
      queue.filter((w) => w.production_line_id === id(9001))[0].page,
      62,
    );
    await db.exec(
      `reset role;update wall_panels set status='queued' where id='${id(60)}';set role authenticated;`,
    );
    queue = await readQueue();
    assert.equal(
      queue.filter((w) => w.production_line_id === id(9001))[0].page,
      60,
    );
    await db.query("select move_production_bundle($1,null)", [id(6)]);
    queue = await readQueue();
    assert.deepEqual(
      queue.filter((w) => w.bid === id(6)).map((w) => w.page),
      [60, 61, 62],
    );
    await db.exec(
      `reset role;insert into bundles(id,bundle_id) values('${id(7)}','B7');`,
    );
    assert.equal(
      (
        await db.query(
          "select bundle_id from bundles order by production_order desc limit 1",
        )
      ).rows[0].bundle_id,
      "B7",
    );
    await db.exec(
      `select set_config('app.user','${id(101)}',false);set role authenticated;`,
    );
    await assert.rejects(
      db.query("select move_production_bundle($1,$2)", [id(6), id(1)]),
      /supervisor required/i,
    );
    await db.exec("reset role;set role anon;");
    await assert.rejects(
      db.query("select move_production_bundle($1,$2)", [id(6), id(1)]),
      /permission denied/i,
    );

    await db.exec(`reset role;
      create function auth.jwt() returns jsonb language sql stable as
        $$ select coalesce(nullif(current_setting('app.jwt', true), ''), '{}')::jsonb $$;
      create table public.production_lines(id uuid primary key);
      insert into public.production_lines values ('${id(9001)}'), ('${id(9002)}');
      create table public.profiles(id uuid primary key, production_line_id uuid);
      insert into public.profiles values ('${id(101)}', '${id(9001)}');
      grant select on public.profiles to authenticated;
      update wall_panels set project_id='${id(201)}' where id in ('${id(11)}','${id(12)}');`);
    await db.exec(readFileSync(new URL(
      "../supabase/migrations/20261201172429_shop_yard_active_bundle.sql", import.meta.url,
    ), "utf8"));

    const pages = async (line, project = null) =>
      (await db.query("select page from production_queue($1,$2)", [line, project]))
        .rows.map((row) => row.page);
    const pick = (line, bundle) => db.query(
      "insert into active_production_bundles values ($1,$2) on conflict (production_line_id) do update set bundle_id=excluded.bundle_id",
      [line, bundle],
    );
    await db.exec(`select set_config('app.user','${id(101)}',false);set role authenticated;`);
    const originalOtherLine = await pages(id(9002));
    assert.notEqual((await pages(id(9001)))[0], 60);
    await pick(id(9001), id(6));
    assert.deepEqual((await pages(id(9001))).slice(0, 2), [60, 62]);
    assert.deepEqual(await pages(id(9002)), originalOtherLine);
    assert.deepEqual(await pages(id(9001), id(201)), [1, 2]);
    await assert.rejects(pick(id(9002), id(6)), /row-level security/i);
    await assert.rejects(pick(id(9001), id(2)), /row-level security/i);
    await db.exec(`select set_config('app.jwt','{"app_metadata":{"app_access":"assembly"}}',false);`);
    await assert.rejects(pick(id(9001), id(1)), /row-level security/i);
    await db.exec(`reset role;select set_config('app.jwt','{}',false);
      update wall_panels set status='complete' where id in ('${id(60)}','${id(62)}');
      set role authenticated;`);
    assert.notEqual((await pages(id(9001)))[0], 60);
    await db.exec(`reset role;update wall_panels set status='queued' where id='${id(60)}';
      select set_config('app.user','${id(100)}',false);set role authenticated;`);
    await db.query("select move_production_bundle($1,null)", [id(6)]);
    assert.notEqual((await pages(id(9001)))[0], 60);

    await db.exec(`reset role;
      alter table profiles add column role text not null default 'shop_user';
      alter table wall_panels add column wall_id text, add column wall_type text, add column lineal_feet numeric;
      alter table wall_panels enable row level security;
      create policy "read walls" on wall_panels for select to authenticated using (true);
      create policy "shop can mark assigned walls" on wall_panels for update to authenticated using (false);
      create table completion_logs (
        wall_panel_id uuid, wall_id text, wall_type text, lineal_feet numeric,
        production_line_id uuid, completed_by uuid
      );`);
    await db.exec(readFileSync(new URL(
      "../supabase/migrations/20261202164530_line_operator_logins.sql", import.meta.url,
    ), "utf8"));

    await db.exec(`select set_config('app.user','${id(101)}',false);set role authenticated;`);
    const complete = (wall, operator) => db.query("select complete_wall_panel($1,$2)", [wall, operator]);
    await assert.rejects(pick(id(9002), id(6)), /row-level security/i);
    await assert.rejects(complete(id(61), id(101)), /production line you can operate/i);
    await db.exec(`select set_config('app.jwt','{"app_metadata":{"app_access":"line_operator"}}',false);`);
    await pick(id(9002), id(6));
    assert.equal((await pages(id(9002)))[0], 61);
    await assert.rejects(complete(id(61), id(100)), /signed-in user/i);
    await complete(id(61), id(101));
    assert.notEqual((await pages(id(9002)))[0], 61);
    await db.exec(`select set_config('app.jwt','{"app_metadata":{"app_access":"assembly"}}',false);`);
    await assert.rejects(complete(id(60), id(101)), /production line you can operate/i);
    await db.exec("reset role");
    assert.deepEqual((await db.query("select production_line_id, completed_by from completion_logs")).rows, [
      { production_line_id: id(9002), completed_by: id(101) },
    ]);

    await db.exec(`insert into profiles values ('${id(102)}', '${id(9002)}', 'shop_user');`);
    await db.exec(readFileSync(new URL("../supabase/migrations/20261202165143_active_station_bundles.sql", import.meta.url), "utf8"));
    const becomeOperator = async (user) => {
      await db.exec("reset role");
      await db.query("select set_config('app.user',$1,false), set_config('app.jwt',$2,false)", [
        user, JSON.stringify({ app_metadata: { app_access: "line_operator" } }),
      ]);
      await db.exec("set role authenticated");
    };
    const choose = (operator, bundle) => db.query(
      "insert into active_station_bundles values ($1,$2,$3) on conflict (operator_id) do update set production_line_id=excluded.production_line_id, bundle_id=excluded.bundle_id",
      [operator, id(9001), bundle],
    );
    await becomeOperator(id(101));
    await choose(id(101), id(1));
    await becomeOperator(id(102));
    await assert.rejects(choose(id(102), id(1)), /duplicate key/i);
    await assert.rejects(choose(id(101), id(6)), /row-level security/i);
    await choose(id(102), id(6));
    assert.deepEqual((await db.query("select operator_id, bundle_id from active_station_bundles order by operator_id")).rows, [
      { operator_id: id(101), bundle_id: id(1) },
      { operator_id: id(102), bundle_id: id(6) },
    ]);
    await assert.rejects(complete(id(11), id(102)), /select this bundle/i);
    await complete(id(60), id(102));
    assert.equal((await pages(id(9001))).includes(60), false);

    await db.exec(`reset role;
      create table projects(id uuid primary key, code text, name text);
      insert into projects values ('${id(200)}', 'R-200', 'Rohit Test'), ('${id(201)}', 'R-201', 'Rohit Next');
      alter table completion_logs add column id uuid default gen_random_uuid(),
        add column completed_at timestamptz not null default now(),
        add constraint completion_logs_wall_panel_id_fkey foreign key(wall_panel_id) references wall_panels(id) on delete cascade;`);
    await db.exec(readFileSync(new URL("../supabase/migrations/20261202165803_station_shift_history.sql", import.meta.url), "utf8"));
    await becomeOperator(id(101));
    const setSession = (session) => db.query("select set_config('app.jwt',$1,false)", [
      JSON.stringify({ session_id: session, app_metadata: { app_access: "line_operator" } }),
    ]);
    await setSession(id(401));
    const start = (shift) => db.query(
      "select start_station_shift((now() at time zone 'America/Edmonton')::date - 1, $1) as id", [shift],
    ).then((result) => result.rows[0].id);
    const night = await start("Night");
    assert.equal(await start("Day"), night);
    await complete(id(11), id(101));
    await db.exec("reset role");
    await db.query("delete from bundle_panels where wall_panel_id=$1", [id(11)]);
    await db.query("delete from wall_panels where id=$1", [id(11)]);
    assert.deepEqual((await db.query(
      "select c.project_code, c.project_name, s.shift_name, c.wall_panel_id from completion_logs c join station_shifts s on s.id=c.station_shift_id",
    )).rows, [{ project_code: "R-201", project_name: "Rohit Next", shift_name: "Night", wall_panel_id: null }]);
    await becomeOperator(id(101));
    await setSession(id(402));
    assert.equal(await start("Night"), night);
    assert.notEqual(await db.query(
      "select current_station_shift() as id",
    ).then((result) => result.rows[0].id), null);

    await db.exec(`reset role;
      create table shift_manpower(
        production_line_id uuid, shift_date date, shift_name text, crew_count integer, shift_hours numeric,
        primary key (production_line_id, shift_date, shift_name)
      );
      grant select, insert, update on shift_manpower to authenticated;`);
    await db.exec(readFileSync(new URL("../supabase/migrations/20261204193147_shared_shift_manpower.sql", import.meta.url), "utf8"));
    await becomeOperator(id(101));
    const save = (crew, count = null, hours = null) => db.query(
      "select save_shop_manpower(shop_work_date(), 'Day', $1::jsonb, $2, $3)",
      [JSON.stringify([{ production_line_id: id(9001), crew_count: crew, shift_hours: 8 }]), count, hours],
    );
    await save(4, 2, 8);
    await save(5);
    await assert.rejects(save(6, 101, 8), /check constraint/i);
    assert.equal((await db.query("select crew_count from shared_shift_manpower")).rows[0].crew_count, 2);
    assert.equal((await db.query("select crew_count from shift_manpower")).rows[0].crew_count, 5);
    await db.exec(`select set_config('app.jwt','{"app_metadata":{"app_access":"assembly"}}',false);`);
    await assert.rejects(save(4, 1, 8), /operations login/i);

    await db.exec(`reset role;
      alter table production_lines add column name text;
      update production_lines set name = case when id = '${id(9001)}' then 'Sheathed' else 'Interior' end;
      update wall_panels set status = 'queued', production_line_id = '${id(9002)}' where id = '${id(62)}';
      insert into bundles(id,bundle_id) values ('${id(8)}','B8');
      insert into wall_panels(id,sort_order,status,production_line_id,page,wall_type) values
        ('${id(81)}',810,'queued','${id(9001)}',81,'Sheathed'),
        ('${id(82)}',820,'queued','${id(9002)}',82,'Interior'),
        ('${id(83)}',830,'complete','${id(9002)}',83,'Interior');
      insert into bundle_panels values ('${id(8)}','${id(81)}'), ('${id(8)}','${id(82)}'), ('${id(8)}','${id(83)}');`);
    await db.exec(readFileSync(new URL("../supabase/migrations/20261216214518_exterior_mixed_bundles.sql", import.meta.url), "utf8"));
    assert.ok((await pages(id(9001))).includes(62));
    await becomeOperator(id(101));
    await db.query("update active_station_bundles set production_line_id=$1,bundle_id=$2 where operator_id=$3",
      [id(9002), id(8), id(101)]);
    assert.ok((await pages(id(9002))).includes(82));
    await becomeOperator(id(102));
    await assert.rejects(choose(id(102), id(8)), /Interior crew is already working/i);
    await becomeOperator(id(101));
    await db.query("delete from active_station_bundles where operator_id=$1", [id(101)]);
    await becomeOperator(id(102));
    await choose(id(102), id(8));
    assert.deepEqual((await pages(id(9001))).filter((page) => page >= 81 && page <= 83), [81, 82]);
    assert.equal((await pages(id(9002))).includes(82), false);
    await complete(id(82), id(102));
    await db.exec("reset role");
    assert.deepEqual((await db.query("select wall_type, production_line_id from completion_logs where wall_panel_id=$1", [id(82)])).rows,
      [{ wall_type: "Interior", production_line_id: id(9001) }]);
    assert.equal((await db.query("select production_line_id from wall_panels where id=$1", [id(83)])).rows[0].production_line_id, id(9002));
  } finally {
    await db.close();
  }
});
test("wall order uses source pages even when old per-wall priority is reversed, including joined data shapes", () => {
  const bundle = { id: "B6", bundle_id: "B6", production_order: 1 };
  const walls = [
    {
      id: "top",
      sort_order: 1,
      pdf_pages: [{ page_number: 62 }],
      bundle_panels: [{ bundles: [bundle] }],
    },
    {
      id: "bottom",
      sort_order: 999,
      pdf_pages: { page_number: 60 },
      bundle_panels: { bundles: bundle },
    },
  ];
  assert.deepEqual(
    sortProductionWalls(walls).map((w) => w.id),
    ["bottom", "top"],
  );
  assert.deepEqual(
    sortProductionWalls([
      { id: "legacy2", sort_order: 20 },
      { id: "legacy1", sort_order: 10 },
    ]).map((w) => w.id),
    ["legacy1", "legacy2"],
  );
});
