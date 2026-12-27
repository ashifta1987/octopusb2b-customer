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
${readFileSync("db/store_brand_kits.sql", "utf8")}
commit;
set app.org='${org}';set app.selected='yes';set app.editor='yes';set role anon;
`);
const request = async (op, slot = 1, v = 0, kit = null) =>
  (
    await db.query("select public.ds_studio_brand_kit($1,$2,$3,$4) as kit", [
      op,
      slot,
      v,
      kit && JSON.stringify(kit),
    ])
  ).rows[0].kit;
const kit = {
  name: "Kitchen",
  symbol: "M10 10 L90 10 L20 90 Z",
  detail: "M20 20 L40 30 L20 50 Z",
  paper: "#ffffff",
  accent: "#163d29",
  highlight: "#aed465",
  font: "serif",
};
await assert.rejects(request("list"), /permission denied/);
await db.exec("set role authenticated");
await assert.rejects(request("list"), /ROLE_FORBIDDEN/);
await db.exec(`set app.user_id='${randomUUID()}';set app.editor='no'`);
await assert.rejects(request("save", 1, 0, kit), /ROLE_FORBIDDEN/);
await db.exec("set app.editor='yes';set app.selected='no'");
await assert.rejects(request("list"), /NO_PRODUCTS/);
await db.exec("set app.selected='yes'");
await assert.rejects(
  db.query("select * from store_studio.brand_kits"),
  /permission denied/,
);
for (const patch of [
  { checkout: true },
  { name: "" },
  { detail: "<script>" },
  { accent: "red" },
  { font: "other" },
  { symbol: null },
])
  await assert.rejects(
    request("save", 1, 0, { ...kit, ...patch }),
    /INVALID_INPUT/,
  );
for (let i = 1; i <= 6; i++)
  assert.deepEqual(await request("save", i, 0, kit), { version: 1 });
await assert.rejects(request("save", 7, 0, kit), /INVALID_INPUT/);
await assert.rejects(request("save", 1, 0, kit), /KIT_CHANGED/);
assert.deepEqual(await request("save", 1, 1, { ...kit, name: "New" }), {
  version: 2,
});
assert.equal((await request("list"))[0].recipe.name, "New");
await db.exec(`set app.org='${other}'`);
assert.deepEqual(await request("list"), []);
await assert.rejects(request("save", 1, 2, kit), /KIT_CHANGED/);
await db.close();
console.log(
  "PASS merchant isolation, access checks, selection, slots, recipe validation, stale changes and reuse",
);
