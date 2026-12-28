-- À coller une seule fois dans Supabase : SQL Editor > New query > Run.
-- Une ligne par compte. "payload" est chiffré sur le Mac : Supabase ne peut pas le lire.
create table if not exists public.coffre (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  rev        bigint not null check (rev > 0),
  payload    text not null check (length(payload) < 20000000),
  updated_at timestamptz not null default now()
);

alter table public.coffre enable row level security;
revoke all on public.coffre from anon, authenticated;
grant select, insert, update on public.coffre to authenticated;

drop policy if exists "lire son coffre" on public.coffre;
create policy "lire son coffre" on public.coffre
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "créer son coffre" on public.coffre;
create policy "créer son coffre" on public.coffre
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "modifier son coffre" on public.coffre;
create policy "modifier son coffre" on public.coffre
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
