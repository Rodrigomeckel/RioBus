# RioBus — implantação somente no Supabase

## Arquitetura desta versão
- O Supabase Edge Function consulta os feeds GTFS-RT SPPO e BRT.
- O snapshot consolidado é gravado em `public.vehicle_snapshot`.
- O frontend consulta o snapshot a cada 5 segundos.
- Traçados e metadados estáticos do GTFS são publicados no Storage.
- O site compilado também é publicado em um bucket público do Storage.

## Limite importante de atualização
O `pg_cron` do Supabase usa agendamento em minutos. Portanto, esta arquitetura Supabase-only coleta a cada **1 minuto**, não a cada 15 segundos. A interface consulta a cada 5 segundos, mas só verá dados novos quando a coleta terminar. Não prometa atualização real a cada 15 segundos com esta arquitetura.

## 1. Configurar o projeto
No Supabase Dashboard, abra SQL Editor e execute `supabase/setup.sql`.
Antes, substitua `COLOQUE_UM_SEGREDO_LONGO_E_ALEATORIO_AQUI` por uma senha aleatória longa. Guarde esse valor; ele ficará no Vault, não no frontend.

## 2. Publicar os assets e o site
Na pasta `riobus-app`:
1. Copie `.env.example` para `.env.production`.
2. Preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Execute `npm ci`.
4. Execute `npm run build`.
5. Defina temporariamente no terminal as variáveis `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` usando a service-role key do projeto (Dashboard > Project Settings > API Keys). Não envie essa chave em chats nem a grave em arquivos versionados.
6. Execute `npm run publicar:supabase`.

O script envia `dist/` para o bucket `riobus-site` e o arquivo GTFS pré-processado para `riobus-assets`. A service-role key só é usada pelo script local de publicação; nunca vai para o bundle do navegador.

URL pública do site:
`https://qmzfeuoasyhbolluqkvn.supabase.co/storage/v1/object/public/riobus-site/index.html`

## 3. Publicar a Edge Function
Instale e autentique o Supabase CLI. Na raiz que contém a pasta `supabase/`, vincule o projeto e publique:
```bash
supabase login
supabase link --project-ref qmzfeuoasyhbolluqkvn
supabase functions deploy collect-vehicles --no-verify-jwt
```
O runtime da Edge Function recebe `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` automaticamente.

## 4. Conferir
- Em Edge Functions > collect-vehicles > Logs, confira execuções.
- Em Cron > Jobs, confira `riobus-collector`.
- Em Table Editor, `vehicle_snapshot` deve conter uma linha com `id = 1`.
- Abra a URL pública do site e verifique o mapa.

## Segurança
- Publishable key pode ficar no frontend, desde que RLS esteja ativo.
- Service-role key é secreta e nunca pode ser incluída em `.env.production`, `VITE_*`, GitHub ou código do navegador.
- O endpoint da função é protegido por segredo validado no Vault.
- A política RLS permite leitura pública somente do snapshot; clientes não podem escrever nele.

## Limitações e validação
- O plano gratuito tem cotas e limites de execução/armazenamento; acompanhe Usage no painel.
- A coleta ocorre uma vez por minuto pelo Cron. A consulta do frontend a cada 5 segundos não acelera a coleta.
- O projeto original consulta feeds independentemente e mantém memória de rumo. A Edge Function calcula rumo usando a posição anterior disponível no snapshot, então o rumo pode ser menos estável se a posição anterior estiver ausente.
- A implantação não foi executada no seu projeto Supabase: requer sua ação no Dashboard/CLI. Faça um teste real após publicar e acompanhe logs antes de divulgar o endereço.
