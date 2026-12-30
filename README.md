# RioBus

Feeds oficiais (SPPO e BRT) -> backend Node (a cada 15 s, GTFS lido uma vez) -> GET /api/vehicles -> React (consulta a cada 15 s).

## Rodar (Node 20+)
    npm run setup
    npm run server   # terminal 1, porta 3001
    npm run dev      # terminal 2, http://localhost:5173

## Testar
    npm test         # feeds simulados só no teste: atualização, falha, recuperação, duplicatas
Manual: abra http://localhost:3001/api/health; `lastSuccess` deve avançar a cada ~15 s. Ao desligar o backend, o mapa mantém as posições e mostra SEM CONEXÃO.

## Variáveis (backend, definidas no ambiente do sistema ou da hospedagem)
PORT, POLL_MS, TIMEOUT_MS, SPPO_URL, BRT_URL, GTFS_PATH, CORS_ORIGIN
Frontend: VITE_API_URL em riobus-app/.env (ver .env.example), lida no build.

## Publicar
Mais simples (um único serviço Node, mesma origem): build `npm run setup && npm run build`, start `npm start`.
Separado: `riobus-app/dist` em hospedagem estática (VITE_API_URL apontando para o backend) e o backend com CORS_ORIGIN igual ao domínio do site.
O backend precisa ficar sempre ligado; planos gratuitos que "dormem" param a coleta. Falta escolher a hospedagem, usar HTTPS e um domínio.
O gtfs.zip deve ir junto; atualize-o quando a prefeitura publicar uma nova versão e reinicie o backend.
O servidor público do OpenStreetMap tem política de uso restritiva: com muito tráfego, use um provedor de mapas.

## Limitações
- Posições dependem do envio de cada veículo; algumas podem estar antigas (veja o popup).
- Veículos sem correspondência no GTFS aparecem como "Não identificada".
- A animação é uma transição em linha reta entre duas leituras, não o trajeto pelas ruas.
- O sentido do ônibus vem do deslocamento entre leituras (mínimo de 20 m, para ignorar ruído do GPS). Antes disso, usa o rumo da API, se houver; senão o ônibus aparece levemente apagado e o cartão informa "Ainda não definido".
- O destino vem do GTFS (trip_headsign) e só aparece quando a viagem do feed existe no gtfs.zip.


## Interface
- Mapa vetorial do OpenFreeMap (sem chave de API) com estilo próprio em `riobus-app/src/map/estilo.js`. Precisa de WebGL; sem ele, ou se os dados não carregarem em 12 s, usa as imagens Esri Gray Canvas. Mantenha a atribuição visível.
- Ônibus: modelos 3D pré-renderizados em 72 direções (`public/onibus/*.webp`), desenhados em um único canvas. Para alterar o modelo: `pip install bpy pillow` e, na pasta riobus-app, `python tools/render-onibus.py` (leva cerca de 15 min em 2 núcleos).
- Sentido e movimento são calculados em `server/rumo.js`.
