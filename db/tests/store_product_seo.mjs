import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const db = new PGlite();
const org = randomUUID(),
  handle = randomUUID(),
  id = randomUUID(),
  other = randomUUID();
await db.exec(`create schema store_studio;
create table store_studio.assets(org uuid,id uuid,kind text);
create table public.dropship_stores(org_id uuid,published jsonb);
create table public.hosted_store_links(org_id uuid,handle uuid);
create table public.organizations(id uuid,archived_at date,kyc_status text,kyc_valid_until date);
create table public.company_services(org_id uuid,service text,status text);
insert into public.hosted_store_links values('${org}','${handle}');
insert into public.organizations values('${org}',null,'verified',null);
insert into public.company_services values('${org}','dropship','on');
create function public.dropship_feature_on(text) returns boolean language sql as $$select true$$;
create function public.ds_store_offer(uuid,uuid) returns jsonb language sql as $$select case when $1='${org}' and $2='${id}' and current_setting('demo.stock')='yes' then '{"title":"Soap","description":"Kitchen","image":"photo"}'::jsonb end$$;
create function public.ds_text_problems(uuid,jsonb) returns jsonb language sql as $$select case when $2->>'title'='Blocked' then '[1]'::jsonb else '[]'::jsonb end$$;
create function public.ds_checked_design(jsonb) returns jsonb language sql as $$select $1$$;
set demo.stock='yes';
begin;
${readFileSync("db/store_product_seo.sql", "utf8")}
commit;`);
const seo = {
  title: "Soap by the sink",
  description: "Meet the dish soap dispenser.",
};
const base = {
  order: ["hero", "banner", "story", "collections", "products"],
  logo: "",
  banner: "",
  searchable: false,
  story: "",
  seoTitle: "",
  summary: "",
  copy: {},
  groups: [],
};
const check = async (x, publish = true) =>
  (
    await db.query("select store_studio.checked($1,$2,$3,$4) as c", [
      org,
      JSON.stringify(x),
      JSON.stringify([id, other]),
      publish,
    ])
  ).rows[0].c;
assert.deepEqual(await check(base), base);
for (const patch of [
  { title: "Blocked" },
  { title: "x".repeat(66) },
  { description: "a".repeat(161) },
  { title: "<x>" },
])
  await assert.rejects(
    check({ ...base, productSeo: { [id]: { ...seo, ...patch } } }),
    /INVALID_INPUT|PRODUCT_TEXT/,
  );
const studio = await check({
  ...base,
  productSeo: { [other]: seo, [id]: { ...seo, cost: 123 } },
});
assert.deepEqual(studio.productSeo, { [id]: seo });
const product = {
  title: "Soap",
  description: "Kitchen",
  image: "photo",
  priceCents: 2599,
};
await db.query("insert into public.dropship_stores values($1,$2)", [
  org,
  JSON.stringify({
    studio,
    products: [
      { ...product, id: other },
      { ...product, id },
    ],
  }),
]);
const read = async () =>
  (await db.query("select public.ds_hosted_store_public($1) as s", [handle]))
    .rows[0].s;
const result = await read();
assert.equal(result.products.length, 1);
assert.deepEqual(result.products[0].seo, seo);
assert.equal(result.products[0].index, 1);
assert.equal(result.checkoutEnabled, false);
for (const secret of [org, id, other, "cost", "productSeo"])
  assert.ok(!JSON.stringify(result).includes(secret));
await db.exec("set demo.stock='no'");
assert.deepEqual((await read()).products, []);
await db.close();
console.log(
  "PASS private product search text, moderation, projection after filtering, delisting and checkout",
);
