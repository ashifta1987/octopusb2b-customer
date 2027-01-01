-- Apply only to a separate sandbox Supabase project.
begin;
create table public.store_test_connections (
  owner_id uuid not null, org_id uuid not null, store_id uuid not null,
  provider text not null check(provider in ('stripe','airwallex','paypal','razorpay','bank','cod')),
  sealed text, pending text, expires_at timestamptz,
  primary key(owner_id,org_id,store_id,provider)
);
alter table public.store_test_connections enable row level security;
revoke all on public.store_test_connections from public,anon,authenticated;
grant select,insert,update,delete on public.store_test_connections to service_role;
commit;
