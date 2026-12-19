create table public.customer_rfq_files (
 id uuid primary key default gen_random_uuid(),
 rfq_id uuid not null references public.rfqs(id) on delete cascade,
 author uuid not null, attempt uuid not null, position smallint not null check(position between 1 and 4),
 filename text not null check(length(filename) between 1 and 160),
 payload bytea not null check(octet_length(payload) between 8 and 2097152),
 created_at timestamptz not null default now(),
 unique(author,attempt,position), unique(rfq_id,position)
);
alter table public.customer_rfq_files enable row level security;
revoke all on public.customer_rfq_files from public,anon,authenticated;
grant select(id,rfq_id,filename) on public.customer_rfq_files to authenticated;
create policy read_rfq_file_list on public.customer_rfq_files for select to authenticated
 using (public.rfq_in_my_org(rfq_id) or (select public.is_admin()));

create function public.customer_rfq_download(p_file uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('name',filename,'content',encode(payload,'base64'))
 from public.customer_rfq_files where id=p_file and auth.uid() is not null
 and (public.rfq_in_my_org(rfq_id) or public.is_admin())
$$;
revoke all on function public.customer_rfq_download(uuid) from public,anon;
grant execute on function public.customer_rfq_download(uuid) to authenticated;

create function public.customer_rfq_with_files(p_form jsonb, p_files jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); request_id uuid; token uuid:=(p_form->>'idem')::uuid;
 product uuid:=nullif(p_form->>'product','')::uuid;
 item jsonb; raw bytea; n int:=0; bytes int:=0; fname text;
 spec text:=p_form->>'spec'; notice text; existing uuid;
begin
 if actor is null or token is null or not coalesce(jsonb_array_length(p_files) between 1 and 4,false)
 or octet_length(p_files::text)>2820000 or octet_length(p_form::text)>25000
 then raise exception 'INVALID_FILES'; end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text||token::text,0));
 select rfq_id into existing from public.customer_rfq_files where author=actor and attempt=token limit 1;
 if existing is not null then
   if not public.rfq_in_my_org(existing) then raise exception 'FORBIDDEN'; end if;
   return existing;
 end if;
 if (select count(*) from public.org_members where user_id=actor)<>1 then raise exception 'SINGLE_ORG_REQUIRED'; end if;
 if (public.auth_rate_hit('rfq-files:'||actor,12,60)->>'allowed')::boolean is not true then raise exception 'RATE_LIMIT'; end if;
 notice:=format('Attachments in customer portal (%s)',jsonb_array_length(p_files));
 if product is not null then
   request_id:=(public.shop_submit_rfq(p_product=>product,p_quantity=>(p_form->>'qty')::int,
    p_destination_country=>p_form->>'country',p_destination_city=>nullif(p_form->>'city',''),
    p_target_price_cents=>(p_form->>'target')::bigint,p_incoterm=>nullif(p_form->>'incoterm',''),
    p_customisation=>case when coalesce(spec,'')='' then '{}'::text[] else array[spec] end,
    p_notes=>concat_ws(E'\n',notice,'Needed by: '||nullif(p_form->>'neededBy','')),p_idem=>token::text)->>'id')::uuid;
 else
   request_id:=public.submit_rfq(p_title=>p_form->>'title',p_quantity=>(p_form->>'qty')::int,
    p_details=>concat_ws(E'\n',coalesce(nullif(spec,''),p_form->>'title'),notice),
    p_destination_country=>p_form->>'country',p_destination_city=>nullif(p_form->>'city',''),
    p_target_price_cents=>(p_form->>'target')::bigint,p_incoterm=>nullif(p_form->>'incoterm',''),
    p_needed_by=>nullif(p_form->>'neededBy','')::date,p_idem=>token::text);
 end if;
 if not exists(select 1 from public.rfqs where id=request_id and created_by=actor and org_id=public.my_org_id()
   and created_at>=transaction_timestamp()) then raise exception 'RFQ_OWNER_MISMATCH'; end if;
 for item in select value from jsonb_array_elements(p_files) loop
   n:=n+1; fname:=item->>'name'; raw:=decode(item->>'content','base64'); bytes:=bytes+octet_length(raw);
   if bytes>2097152 or fname ~ '[[:cntrl:]/\\]' or not (
     (lower(fname) like '%.pdf' and substring(raw,1,5)=decode('255044462d','hex')) or
     (lower(fname) ~ '[.]jpe?g$' and substring(raw,1,3)=decode('ffd8ff','hex')) or
     (lower(fname) like '%.png' and substring(raw,1,8)=decode('89504e470d0a1a0a','hex'))
   ) then raise exception 'INVALID_FILES'; end if;
   insert into public.customer_rfq_files(rfq_id,author,attempt,position,filename,payload)
    values(request_id,actor,token,n,fname,raw);
 end loop;
 return request_id;
end $$;
revoke all on function public.customer_rfq_with_files(jsonb,jsonb) from public,anon;
grant execute on function public.customer_rfq_with_files(jsonb,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.start_sample_sandbox(p_attempt uuid, p_variant uuid, p_qty integer, p_quote uuid, p_country text, p_postcode text, p_service text, p_total integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
 t uuid:=gen_random_uuid(); org uuid:=public.dropship_merchant_org(); prices jsonb; cents int; binding uuid;
begin
 if public.sample_sandbox_access(null) is not true
 or p_variant is null or p_country is null or p_country !~ '^[A-Z]{2}$'
 or p_qty is null or p_qty not between 1 and 3 or p_attempt is null then return null; end if;
 if (public.auth_rate_hit('sample-sandbox:'||auth.uid(),8,60)->>'allowed')::boolean is not true then return null; end if;
 prices:=public.sample_checkout_prices(p_variant,p_qty,p_quote,p_country,p_postcode);
 select (x->>'total')::integer into cents from jsonb_array_elements(prices->'options') x where x->>'serviceCode'=p_service limit 1;
 if cents is null or cents is distinct from p_total or cents not between 1 and 100000 then return null; end if;
 insert into public.sample_sandbox_sessions as a (attempt,owner_id,org_id,variant,qty,country,service,amount,digest,ticket_expires)
 values(p_attempt,auth.uid(),org,p_variant,p_qty,p_country,p_service,cents,sha256(uuid_send(t)),now()+interval '2 minutes')
 on conflict(attempt) do update set digest=excluded.digest,ticket_expires=excluded.ticket_expires
 where a.owner_id=auth.uid() and a.org_id=excluded.org_id and a.variant=excluded.variant and a.qty=excluded.qty
 and a.country=excluded.country and a.service=excluded.service and a.amount=excluded.amount and a.created_at>now()-interval '23 hours'
 returning ref into binding;
 if binding is null then return null; end if;
 return jsonb_build_object('ticket',t,'ref',binding,'amount',cents);
end $function$
;
notify pgrst, 'reload schema';