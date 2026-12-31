# RioBus

Site no **GitHub Pages** (`app/`) + consulta dos ônibus em uma **Edge Function do Supabase** (`supabase/`).

```
navegador -> função "onibus" (a cada 10 s) -> feeds SPPO e BRT da prefeitura
                  |
            tabela riobus_estado (último estado, para calcular o sentido)
```

A função só consulta os feeds quando alguém está com o site aberto.

## Publicar

Projeto Supabase: `ebqasggrkodemmsusudz`. O site já está configurado para usar a função dele.

### 1. Criar a tabela
No painel do Supabase, abra **SQL Editor > New query**, cole todo o conteúdo de
`supabase/migrations/20261231000000_riobus_estado.sql` e clique em **Run**. Deve aparecer "Success".

### 2. Ativar a Edge Function (pelo seu computador)
Precisa do Node.js 20 ou mais novo (nodejs.org). Abra a pasta `riobus`, clique na barra de endereço do
Explorador de Arquivos, digite `cmd` e tecle Enter. Depois rode, um de cada vez:

```
npx supabase@latest login
npx supabase@latest functions deploy onibus --project-ref ebqasggrkodemmsusudz --use-api
```

No primeiro, confirme com `y` se ele pedir para instalar e autorize no navegador.
No fim do segundo deve aparecer a mensagem de que a função foi publicada (Deployed).
Não precisa de Docker. A verificação de JWT já vai desligada (`supabase/config.toml`).

### 3. Conferir
Abra https://ebqasggrkodemmsusudz.supabase.co/functions/v1/onibus
Em `sources`, `SPPO` e `BRT` devem ter `"ok": true` e `count` maior que zero.
Se o primeiro acesso vier vazio, espere uns segundos e atualize a página.
Se aparecer `error`, copie a mensagem (os logs ficam em Edge Functions > onibus > Logs).

### 4. Site no GitHub Pages
1. Crie um repositório **público** e vazio no GitHub.
2. Em **Settings > Pages > Source**, escolha **GitHub Actions**.
3. Na pasta `riobus`, rode (troque SEU_USUARIO e o nome do repositório):

```
git init -b main
git add .
git commit -m "RioBus"
git remote add origin https://github.com/SEU_USUARIO/riobus.git
git push -u origin main
```

4. Acompanhe em **Actions**. Quando ficar verde, o site está em `https://SEU_USUARIO.github.io/riobus/`.

Use o `git` (ou o GitHub Desktop). O envio pelo navegador costuma deixar a pasta `.github` para trás.
Se o primeiro envio tiver sido antes do passo 2, abra **Actions** e use **Run workflow**.

## Atualizar as linhas (GTFS)
Quando a prefeitura publicar um `gtfs.zip` novo, coloque-o nesta pasta e rode:

```
npm install
npm run gtfs
git add . && git commit -m "Atualiza GTFS" && git push
```

## Testar no computador, sem Supabase
No Windows, execute `INICIAR.bat`. Ou: `npm run setup`, depois `npm run server` e, em outro terminal, `npm run dev`.
Testes: `npm test`.

## Plano gratuito do Supabase
- Cada visitante com o site aberto gasta cerca de 13 MB por hora (estimativa). Os 5 GB mensais dão perto de 350 horas de uso, somando todos.
- Projetos gratuitos são pausados após 1 semana sem uso; reative no painel.
- Depois de um tempo sem visitantes, o sentido dos ônibus leva de 10 a 20 segundos para aparecer.
- Para aceitar chamadas só do seu site: Edge Functions > Secrets, `CORS_ORIGIN=https://SEU_USUARIO.github.io`.
