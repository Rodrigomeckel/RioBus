-- Uma única linha com o último estado dos ônibus.
create table if not exists public.riobus_estado (
  id smallint primary key default 1 check (id = 1),
  estado jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default '1970-01-01',
  bloqueado_ate timestamptz not null default '1970-01-01'
);
-- RLS ligado e sem políticas: só a Edge Function (chave secreta) lê e escreve.
alter table public.riobus_estado enable row level security;
revoke all on public.riobus_estado from anon, authenticated;
grant select, update on public.riobus_estado to service_role;
insert into public.riobus_estado (id) values (1) on conflict do nothing;
