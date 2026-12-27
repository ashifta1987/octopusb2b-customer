// Standalone PGlite test. No hosted connections or merchant data.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const db = new PGlite();
const org = randomUUID(),
  other = randomUUID(),
  id = randomUUID();
const draft = {
  productIds: [id],
  prices: { [id]: 2599 },
  feeBp: 300,
  name: "Sample",
  email: "help@example.test",
  returns: "Same policy",
  theme: "sea",
  country: "GB",
  design: { preset: "harbour" },
};
const fixture = JSON.stringify(draft);
await db.exec(`
create role authenticated;create role anon;create schema auth;create schema store_studio;
create table public.dropship_stores(org_id uuid primary key,revision bigint,draft jsonb,saved_at timestamptz,published jsonb);
insert into public.dropship_stores values ('${org}',1,'${fixture}',now(),'{"checkoutEnabled":false}'),('${other}',1,'${fixture}',now(),null);
create table store_studio.history(org uuid,revision bigint,snapshot jsonb,saved_at timestamptz,primary key(org,revision));
alter table store_studio.history enable row level security;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.user_id',true),'')::uuid$$;
create function public.ds_org_read() returns uuid language sql as $$select current_setting('app.org')::uuid$$;
create function public.ds_assert_role(uuid,text) returns void language plpgsql as $$begin if current_setting('app.editor')<>'yes' then raise exception 'ROLE_FORBIDDEN';end if;end$$;
create function public.ds_feature_guard(text) returns void language plpgsql as $$begin end$$;
create function public.assert_dropship_new_activity(uuid) returns void language plpgsql as $$begin end$$;
create function public.ds_store_offer(uuid,uuid) returns jsonb language sql as $$select case when $2='${id}' and current_setting('app.selected')='yes' then '{}'::jsonb end$$;
create function store_studio.snapshot(doc jsonb) returns jsonb language sql as $$select jsonb_strip_nulls(jsonb_build_object('name',doc->'name','headline',doc->'headline','theme',doc->'theme','design',doc->'design','studio',doc->'studio'))$$;
create function public.ds_studio_versions() returns jsonb language sql as $$select coalesce(jsonb_agg(jsonb_build_object('revision',revision,'snapshot',snapshot)),'[]') from store_studio.history where org=public.ds_org_read()$$;
create function public.ds_store_save(d jsonb,r bigint) returns jsonb language plpgsql as $$begin
 update public.dropship_stores set draft=d,revision=r+1 where org_id=public.ds_org_read() and revision=r;
 if not found then raise exception 'STORE_CHANGED';end if;
 return jsonb_build_object('revision',r+1);end$$;
begin;
${readFileSync("db/store_design_versions.sql", "utf8")}
commit;
create trigger studio_version before update of draft on public.dropship_stores for each row execute function store_studio.capture();
set app.org='${org}';set app.editor='yes';set app.selected='yes';set role anon;`);
const call = async (op, rev, target = null, label = null, previous = null) =>
  (
    await db.query(
      "select public.ds_studio_version_action($1,$2,$3,$4,$5) as data",
      [op, rev, target, label, previous],
    )
  ).rows[0].data;
await assert.rejects(call("list", 1), /permission denied/);
await db.exec("set role authenticated");
await assert.rejects(call("list", 1), /ROLE_FORBIDDEN/);
await db.exec(`set app.user_id='${randomUUID()}';set app.editor='no'`);
await assert.rejects(call("name", 1, 1, "Mine"), /ROLE_FORBIDDEN/);
await db.exec("set app.editor='yes'");
await assert.rejects(
  db.query("select * from store_studio.history"),
  /permission denied/,
);
await assert.rejects(call("name", 1, 1, "<img>"), /INVALID_INPUT/);
await call("name", 1, 1, "First");
await assert.rejects(call("name", 1, 1, "Overwrite"), /STORE_CHANGED/);
await call("name", 1, 1, "Harbour", "First");
assert.deepEqual((await call("list", 1)).names, { 1: "Harbour" });
await db.exec(`set app.org='${other}'`);
assert.deepEqual((await call("list", 1)).versions, []);
await db.exec(`set app.org='${org}';reset role;
 do $$ begin for i in 2..18 loop update public.dropship_stores set revision=i,
 draft=draft||jsonb_build_object('name','Edit '||i,'prices',jsonb_build_object('${id}',3299),'design',jsonb_build_object('preset','pearl')) where org_id='${org}';end loop;end$$;
 set role authenticated;`);
const saved = await call("list", 18);
assert.equal(saved.versions.length, 13);
assert.equal(
  saved.versions.find((v) => v.revision === 1).snapshot.prices,
  undefined,
);
await assert.rejects(call("restore", 18, 2), /STORE_CHANGED/);
await db.exec("set app.selected='no'");
await assert.rejects(call("restore", 18, 1, null, "Harbour"), /NO_PRODUCTS/);
await db.exec("set app.selected='yes'");
assert.equal((await call("restore", 18, 1, null, "Harbour")).revision, 19);
await assert.rejects(call("restore", 18, 1, null, "Harbour"), /STORE_CHANGED/);
assert.ok((await call("list", 19)).versions.some((v) => v.revision === 18));
await db.exec("reset role");
const current = (
  await db.query(`select * from public.dropship_stores where org_id='${org}'`)
).rows[0];
assert.deepEqual(current.draft, { ...draft, prices: { [id]: 3299 } });
assert.deepEqual(current.published, { checkoutEnabled: false });
await db.exec("set role authenticated");
for (let i = 8; i <= 18; i++) await call("name", 19, i, "Version " + i);
await assert.rejects(call("name", 19, 19, "Full"), /VERSION_LIMIT/);
await call("unpin", 19, 1, null, "Harbour");
await call("name", 19, 19, "Restored");
assert.equal((await call("list", 19)).names[19], "Restored");
await db.close();
console.log(
  "PASS: isolation, permission checks, pinning, retention, restore, stale writes, product selection, publication and limits",
);
