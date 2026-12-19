-- create leads
create table public.leads (
  lead_id         text primary key,
  owner_id        text not null default auth.uid(),
  name            text,
  area            text,
  niche           text,
  gap             text,
  whatsapp_draft  text,
  whatsapp_number text,
  run_tag         text,
  imported_at     timestamptz not null default now()
);
create index leads_owner_idx on public.leads (owner_id);

alter table public.leads enable row level security;

create policy "leads_select_own" on public.leads for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "leads_insert_own" on public.leads for insert
  to authenticated with check ((select auth.uid()) = owner_id);
create policy "leads_update_own" on public.leads for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "leads_delete_own" on public.leads for delete
  to authenticated using ((select auth.uid()) = owner_id);

-- authenticated only; no grant to anon
grant select, insert, update, delete on public.leads to authenticated;