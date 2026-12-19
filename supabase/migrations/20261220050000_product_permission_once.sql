-- Evaluate only the stable, row-independent permission once per statement.
-- Supplier checks remain correlated. Preserve the existing policy roles and command.
set local lock_timeout = '2s';
do $$
begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='products'
    and policyname='products_staff' and cmd='SELECT' and roles='{authenticated}'::name[]
    and qual=$q$(can('products'::text, 'view'::text) OR is_my_supplier(supplier_id))$q$)
    or not exists(select 1 from pg_proc where oid='public.can(text,text)'::regprocedure and provolatile='s')
  then raise exception 'Review products_staff before changing it'; end if;
end $$;
alter policy products_staff on public.products using (
  (select public.can('products'::text,'view'::text)) or public.is_my_supplier(supplier_id)
);
