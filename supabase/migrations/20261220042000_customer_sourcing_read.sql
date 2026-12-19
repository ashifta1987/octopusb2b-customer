-- Both reads run as the caller. No copied permission logic or cross-user cache.
create function public.customer_sourcing_page_v1(
  p_words text[], p_category uuid, p_ready boolean, p_moq integer,
  p_lead integer, p_sort text, p_offset integer
) returns jsonb language sql stable security invoker set search_path = '' as $$
  with matches as materialized (
    select id, slug, title, image_url, moq, unit, lead_time_days, incoterm,
           min_price_usd_cents, currency, ready_to_ship, featured, category_id, created_at
    from public.products p
    where (p_category is null or p.category_id=p_category)
      and (not p_ready or p.ready_to_ship)
      and (p_moq is null or p.moq<=p_moq)
      and (p_lead is null or p.lead_time_days<=p_lead)
      and not exists (
        select 1 from unnest(p_words[1:10]) as words(word)
        where not coalesce(p.title ilike '%'||left(word,80)||'%' or p.slug ilike '%'||left(word,80)||'%',false)
      )
  ), cards as (
    select * from matches order by
      case when p_sort='price' then min_price_usd_cents end nulls last,
      case when p_sort='moq' then moq end nulls last,
      case when p_sort='lead' then lead_time_days end nulls last,
      case when p_sort='best' then featured end desc, created_at desc, id
    offset greatest(0,p_offset) limit 24
  )
  select jsonb_build_object('total',(select count(*) from matches),
    'rows',coalesce((select jsonb_agg(to_jsonb(c)-'created_at') from cards c),'[]'::jsonb))
$$;
create function public.customer_shipping_counts_v1() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('exw',count(*) filter(where incoterm='EXW'),
                            'fob',count(*) filter(where incoterm='FOB'))
  from public.products where incoterm in ('EXW','FOB')
$$;
revoke all on function public.customer_sourcing_page_v1(text[],uuid,boolean,integer,integer,text,integer), public.customer_shipping_counts_v1() from public;
grant execute on function public.customer_sourcing_page_v1(text[],uuid,boolean,integer,integer,text,integer), public.customer_shipping_counts_v1() to anon, authenticated;
notify pgrst, 'reload schema';
