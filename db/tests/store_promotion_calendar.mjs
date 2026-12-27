import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const db = new PGlite();
const org = randomUUID(),
  other = randomUUID(),
  product = randomUUID();
await db.exec(`
create schema auth;create schema store_studio;create role authenticated; create role anon;
create table public.organizations(id uuid primary key);
insert into public.organizations values ('${org}'),('${other}');
create table public.dropship_stores(org_id uuid,draft jsonb);
insert into public.dropship_stores select id,jsonb_build_object('productIds',jsonb_build_array('${product}')) from public.organizations;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.user_id',true),'')::uuid$$;
create function public.ds_org_read() returns uuid language sql as $$select current_setting('app.org')::uuid$$;
create function public.ds_assert_role(uuid,text) returns void language plpgsql as $$begin if current_setting('app.editor')<>'yes' then raise exception 'ROLE_FORBIDDEN';end if;end$$;
create function public.ds_feature_guard(text) returns void language plpgsql as $$begin end$$;
create function public.assert_dropship_new_activity(uuid) returns void language plpgsql as $$begin end$$;
create function public.ds_store_offer(uuid,uuid) returns jsonb language sql as $$select case when $2='${product}' and current_setting('app.selected')='yes' then '{}'::jsonb end$$;
begin;
${readFileSync("db/store_promotion_calendar.sql", "utf8")}
commit;
set app.org='${org}';set app.selected='yes';set app.editor='yes';set role anon;
`);
const post = {
  channel: "story",
  heading: "Hello",
  label: "Kitchen",
  caption: "Discover",
  style: "editorial",
  motif: "arch",
};
const rows = [1, 3, 5, 7].map((n) => ({ ...post, date: "2027-01-0" + n }));
const rpc = async (posts = null, v = 0, item = product, season = "New Year") =>
  (
    await db.query("select public.ds_studio_calendar($1,$2,$3,$4) as plan", [
      item,
      season,
      v,
      posts && JSON.stringify(posts),
    ])
  ).rows[0].plan;
await assert.rejects(rpc(), /permission denied/);
await db.exec("set role authenticated");
await assert.rejects(rpc(), /ROLE_FORBIDDEN/);
await db.exec(`set app.user_id='${randomUUID()}';set app.editor='no'`);
await assert.rejects(rpc(rows), /ROLE_FORBIDDEN/);
await db.exec("set app.editor='yes'");
await assert.rejects(
  db.query("select * from store_studio.promotion_calendars"),
  /permission denied/,
);
await assert.rejects(rpc(rows, 0, randomUUID()), /NO_PRODUCTS/);
for (const patch of [
  { url: "abc" },
  { heading: "<html>" },
  { channel: "checkout" },
  { date: "2027-01-09" },
  { caption: "$999" },
  { style: "any" },
  { motif: null },
])
  await assert.rejects(
    rpc([{ ...rows[0], ...patch }, ...rows.slice(1)]),
    /INVALID/,
  );
assert.deepEqual(await rpc(), { version: 0, posts: null });
assert.deepEqual(await rpc(rows), { version: 1 });
await assert.rejects(rpc(rows), /CALENDAR_CHANGED/);
assert.deepEqual(await rpc(rows, 1), { version: 2 });
await assert.rejects(rpc(rows, 1), /CALENDAR_CHANGED/);
assert.deepEqual(await rpc(), { version: 2, posts: rows });
assert.equal((await rpc(null, 0, product, "Winter")).version, 0);
await db.exec(`set app.org='${other}'`);
assert.equal((await rpc()).version, 0);
await assert.rejects(rpc(rows, 2), /CALENDAR_CHANGED/);
await db.exec(`set app.org='${org}';set app.selected='no'`);
await assert.rejects(rpc(), /NO_PRODUCTS/);
await assert.rejects(rpc(rows, 2), /NO_PRODUCTS/);
await db.close();
console.log(
  "PASS private calendar isolation, permissions, dates, selection and optimistic writes",
);
