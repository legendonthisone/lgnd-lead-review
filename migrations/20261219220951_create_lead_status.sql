-- create lead_status
create table public.lead_status (
  lead_id    text primary key references public.leads (lead_id) on delete cascade,
  owner_id   text not null default auth.uid(),
  status     text not null default 'drafted'
             check (status in ('drafted', 'sent', 'replied', 'won', 'dropped')),
  updated_at timestamptz not null default now()
);
create index lead_status_owner_idx on public.lead_status (owner_id);

alter table public.lead_status enable row level security;

create policy "lead_status_select_own" on public.lead_status for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "lead_status_insert_own" on public.lead_status for insert
  to authenticated with check ((select auth.uid()) = owner_id);
create policy "lead_status_update_own" on public.lead_status for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "lead_status_delete_own" on public.lead_status for delete
  to authenticated using ((select auth.uid()) = owner_id);

-- authenticated only; no grant to anon
grant select, insert, update, delete on public.lead_status to authenticated;