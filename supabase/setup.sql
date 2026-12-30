-- RioBus: infraestrutura Supabase
-- Execute no SQL Editor do projeto qmzfeuoasyhbolluqkvn.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

create table if not exists public.vehicle_snapshot (
  id integer primary key check (id = 1),
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.vehicle_snapshot enable row level security;
drop policy if exists "RioBus: leitura pública do snapshot" on public.vehicle_snapshot;
create policy "RioBus: leitura pública do snapshot"
on public.vehicle_snapshot for select to anon, authenticated using (true);

grant select on public.vehicle_snapshot to anon, authenticated;
revoke insert, update, delete on public.vehicle_snapshot from anon, authenticated;

-- Segredo compartilhado apenas entre Cron e Edge Function.
-- Gere uma senha longa aleatória e substitua o valor abaixo antes de executar.
select vault.create_secret('COLOQUE_UM_SEGREDO_LONGO_E_ALEATORIO_AQUI', 'riobus_cron_secret');

create or replace function public.validate_riobus_cron_secret(p_secret text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'riobus_cron_secret'
      and decrypted_secret = p_secret
  );
$$;
revoke all on function public.validate_riobus_cron_secret(text) from public, anon, authenticated;
grant execute on function public.validate_riobus_cron_secret(text) to service_role;

-- Buckets públicos: site compilado e dados GTFS estáticos.
insert into storage.buckets (id, name, public)
values ('riobus-site', 'riobus-site', true), ('riobus-assets', 'riobus-assets', true)
on conflict (id) do update set public = excluded.public;

-- Leitura pública dos arquivos dos dois buckets.
drop policy if exists "RioBus assets public read" on storage.objects;
create policy "RioBus assets public read"
on storage.objects for select to anon, authenticated
using (bucket_id in ('riobus-site', 'riobus-assets'));

-- Agendamento de coleta: pg_cron usa granularidade mínima de 1 minuto.
-- Reexecute apenas depois de substituir o segredo no Vault.
select cron.unschedule(jobid)
from cron.job where jobname = 'riobus-collector';

select cron.schedule(
  'riobus-collector',
  '* * * * *',
  $job$
  select net.http_post(
    url := 'https://qmzfeuoasyhbolluqkvn.supabase.co/functions/v1/collect-vehicles',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'riobus_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $job$
);
