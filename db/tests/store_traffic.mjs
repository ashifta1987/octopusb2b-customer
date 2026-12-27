import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite(),
  org = randomUUID(),
  other = randomUUID(),
  id = randomUUID(),
  handle = randomUUID(),
  second = randomUUID();
await db.exec(`
create schema auth;create schema store_studio;create role service_role;create role authenticated;create role anon;
create table public.organizations(id uuid primary key);
insert into public.organizations values('${org}'),('${other}');
create table public.hosted_store_links(org_id uuid,handle uuid);
insert into public.hosted_store_links values('${org}','${handle}'),('${other}','${second}');
create table public.dropship_stores(org_id uuid,published jsonb);
insert into public.dropship_stores select id,'{"products":[{"id":"${id}","title":"Soap","image":"photo"}]}'::jsonb from public.organizations;
create function public.ds_store_offer(uuid,uuid) returns jsonb language sql as $$select case when $2='${id}' and current_setting('app.selected')='yes' then '{}'::jsonb end$$;
create function public.ds_hosted_store_public(uuid) returns jsonb language sql as $$select case when current_setting('app.published')='yes' then '{"checkoutEnabled":false,"design":{},"studio":{"pages":[{"enabled":true,"slug":"faq"}]},"products":[{"index":1,"available":true,"title":"Soap","image":"photo"}]}'::jsonb end$$;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.user_id',true),'')::uuid$$;
create function public.ds_org_read() returns uuid language sql as $$select current_setting('app.org')::uuid$$;
create function public.ds_assert_role(uuid,text) returns void language plpgsql as $$begin if current_setting('app.editor')<>'yes' then raise exception 'ROLE_FORBIDDEN';end if;end$$;
create function public.ds_feature_guard(text) returns void language plpgsql as $$begin end$$;
create function public.assert_dropship_new_activity(uuid) returns void language plpgsql as $$begin end$$;
begin;
${readFileSync("db/store_traffic.sql", "utf8")}
commit;
set app.org='${org}';set app.editor='yes';set app.selected='yes';set app.published='yes';set role anon;`);
const record = (
  page = "home",
  slot = 0,
  photo = null,
  source = "direct",
  engaged = false,
) =>
  db.query("select public.ds_studio_count_view($1,$2,$3,$4,$5,$6)", [
    handle,
    page,
    slot,
    photo,
    source,
    engaged,
  ]);
const report = async (days = 7) =>
  (await db.query("select public.ds_studio_insights($1) as stats", [days]))
    .rows[0].stats;
await assert.rejects(record(), /permission denied/);
await assert.rejects(report(), /permission denied/);
await db.exec("set role authenticated");
await assert.rejects(report(), /ROLE_FORBIDDEN/);
await assert.rejects(record(), /permission denied/);
await db.exec(`set app.user_id='${org}';set app.editor='no'`);
await assert.rejects(report(), /ROLE_FORBIDDEN/);
await db.exec("set app.editor='yes'");
await assert.rejects(report(8), /INVALID_INPUT/);
await assert.rejects(
  db.query("select * from store_studio.daily_traffic"),
  /permission denied/,
);
assert.deepEqual((await report()).series, []);
await db.exec("set role service_role");
await record();
await record();
await record("product", 1, "photo", "internal", true);
await record("faq", 0, null, "social", true);
await record("about");
await record("product", 1, "stale");
await record("product", 2, "photo");
await record("home", 0, null, "unknown");
await record("checkout");
await db.exec("set app.published='no'");
await record();
await db.exec("set app.published='yes';set role authenticated");
const r = await report();
assert.deepEqual(r.series, [
  { day: r.end, views: 4, visits: 3, engaged: 2, details: 1 },
]);
assert.deepEqual(r.sources, { direct: 2, social: 1 });
assert.deepEqual(r.products, [{ title: "Soap", views: 1, engaged: 1 }]);
for (const key of [id, org, handle, "photo", "email"])
  assert.ok(!JSON.stringify(r).includes(key));
await db.exec("set app.selected='no'");
assert.deepEqual((await report()).products, []);
assert.equal((await report()).series[0].details, 0);
await db.exec(`set app.selected='yes';set app.org='${other}'`);
assert.deepEqual((await report()).series, []);
await db.exec(
  `reset role;set app.org='${org}';insert into store_studio.daily_traffic values('${org}',current_date-10,'home','search',8,3),('${org}',current_date-91,'home','social',4,0);set role authenticated`,
);
assert.equal((await report(7)).series.length, 1);
assert.equal((await report(30)).series.length, 2);
assert.equal((await report(90)).series.length, 2);
await db.exec("set role service_role");
await record();
await db.exec("reset role");
assert.equal(
  (
    await db.query(
      "select count(*) n from store_studio.daily_traffic where day_<current_date-89",
    )
  ).rows[0].n,
  0,
);
await db.close();
console.log(
  "PASS traffic permissions, visitor source totals, product isolation, time windows, stale pages and retention",
);
