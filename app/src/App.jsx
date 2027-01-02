import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, AttributionControl } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./App.css";
import { useVehicles } from "./hooks/useVehicles";
import PontosLayer from "./components/PontosLayer";
import Basemap from "./components/Basemap";
import RouteLayer from "./components/RouteLayer";
import VehicleLayer from "./components/VehicleLayer";
import Painel, { alturaDaFolha } from "./components/Painel";
import Controles from "./components/Controles";
import CartaoOnibus from "./components/CartaoOnibus";
import Aparencia from "./components/Aparencia";
import AvisoUltimo from "./components/AvisoUltimo";
import { eClaro, lerAparencia, temaDoMapa } from "./map/aparencia";

const semAcento = (s) => String(s).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const chaveLinha = (v) => `${v.source}:${v.route_number || "?"}`;
// Região metropolitana coberta pelos feeds (a mesma do servidor).
const AREA_RIO = L.latLngBounds([-23.5, -44.5], [-22.5, -42.5]);

function useMovel() {
  const consulta = "(max-width: 700px)";
  const [movel, setMovel] = useState(() => window.matchMedia(consulta).matches);
  useEffect(() => {
    const m = window.matchMedia(consulta), mudar = () => setMovel(m.matches);
    m.addEventListener("change", mudar);
    return () => m.removeEventListener("change", mudar);
  }, []);
  return movel;
}

export default function App() {
  const [map, setMap] = useState(null);
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState("todos");
  const [visual, setVisual] = useState(lerAparencia);
  const [personalizando, setPersonalizando] = useState(false);
  const tema = useMemo(() => temaDoMapa(visual), [visual.mapa, visual.fundo, visual.agua, visual.ruas]); // eslint-disable-line react-hooks/exhaustive-deps
  const claro = eClaro(tema.fundo);
  const setClaro = (c) => setVisual((a) => ({ ...a, mapa: c ? "claro" : "escuro", fundo: null, agua: null, ruas: null }));
  const [verRotas, setVerRotas] = useState(true);
  const [verPontos, setVerPontos] = useState(true);
  const [linhaSel, setLinhaSel] = useState(null);
  const [busSel, setBusSel] = useState(null);   // key do veículo
  const [ultimoSel, setUltimoSel] = useState(null);
  const [nivel, setNivel] = useState("pico");
  const [recolhido, setRecolhido] = useState(false);
  const [erroLocal, setErroLocal] = useState("");
  const [localizando, setLocalizando] = useState(false);
  const movel = useMovel();
  const { atualizar, atualizando, idade, vehicles, status, erro, problemas, serverNow } = useVehicles();
  const termo = semAcento(useDeferredValue(busca).trim());

  useEffect(() => {
    try { localStorage.setItem("riobus-aparencia", JSON.stringify(visual)); } catch { /* sem armazenamento */ }
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", tema.fundo);
  }, [visual, tema]);

  const contagem = useMemo(() => {
    const brt = vehicles?.filter((v) => v.source === "BRT").length || 0;
    const total = vehicles?.length || 0;
    return { total, brt, sppo: total - brt };
  }, [vehicles]);

  const doTipo = useMemo(() => (vehicles || []).filter((v) => tipo === "todos" || v.source === tipo), [vehicles, tipo]);
  // Sem pesquisa, nada é listado nem desenhado.
  const filtrados = useMemo(() => !termo ? [] : doTipo.filter((v) =>
    semAcento(`${v.route_number || ""} ${v.route_name || ""} ${v.destino || ""} ${v.vehicle_id}`).includes(termo)
  ), [doTipo, termo]);

  const agrupar = useCallback((lista) => {
    const grupos = new Map();
    for (const v of lista) {
      const chave = chaveLinha(v);
      if (!grupos.has(chave)) grupos.set(chave, {
        chave, source: v.source, numero: v.route_number || "?",
        nome: v.route_name || "Linha não identificada", onibus: [],
      });
      grupos.get(chave).onibus.push(v);
    }
    return grupos;
  }, []);

  const linhas = useMemo(() => {
    const peso = (l) => (l.numero === "?" ? 2 : semAcento(l.numero) === termo ? 0 : 1);
    return [...agrupar(filtrados).values()].sort((a, b) => peso(a) - peso(b) ||
      String(a.numero).localeCompare(String(b.numero), "pt-BR", { numeric: true }));
  }, [filtrados, termo, agrupar]);

  const linha = useMemo(() => {
    if (!linhaSel) return null;
    return agrupar(doTipo.filter((v) => chaveLinha(v) === linhaSel)).get(linhaSel) || null;
  }, [doTipo, linhaSel, agrupar]);

  const noMapa = linha ? linha.onibus : filtrados;
  const atualSel = busSel ? vehicles?.find((v) => v.key === busSel) : null;
  if (atualSel && atualSel !== ultimoSel) setUltimoSel(atualSel);
  const cartao = busSel ? atualSel || (ultimoSel?.key === busSel ? ultimoSel : null) : null;

  // Trajetos: só da linha escolhida, do ônibus tocado ou de uma busca específica.
  const rotas = useMemo(() => {
    let base = linha ? linha.onibus : cartao ? [cartao] : termo ? filtrados : [];
    const ids = [...new Set(base.map((v) => v.route_id).filter(Boolean))].sort();
    if (!linha && !cartao && ids.length > 8) base = [];
    return {
      ids: verRotas && base.length ? ids.join(",") : "",
      pontos: verPontos && base.length && ids.length <= 4 ? ids.join(",") : "",
      brt: [...new Set(base.filter((v) => v.source === "BRT").map((v) => v.route_id))].sort().join(","),
    };
  }, [linha, cartao, termo, filtrados, verRotas, verPontos]);

  const enquadrar = useCallback((lista) => {
    if (!map || !lista.length) return;
    map.fitBounds(lista.map((v) => [v.latitude, v.longitude]), {
      maxZoom: 15,
      paddingTopLeft: movel ? [36, 70] : [recolhido ? 60 : 440, 60],
      paddingBottomRight: movel ? [70, alturaDaFolha("meio") + 20] : [100, 60],
    });
  }, [map, movel, recolhido]);

  // Se nenhum resultado da pesquisa estiver na tela, afasta o mapa até eles.
  const resultados = useRef(filtrados);
  useEffect(() => { resultados.current = filtrados; }, [filtrados]);
  useEffect(() => {
    if (!map || !termo) return;
    const t = setTimeout(() => {
      const area = map.getBounds();
      const lista = resultados.current;
      if (lista.length && !lista.some((v) => area.contains([v.latitude, v.longitude]))) enquadrar(lista);
    }, 900);
    return () => clearTimeout(t);
  }, [map, termo, enquadrar]);

  const escolherLinha = (l) => {
    setLinhaSel(l.chave);
    setBusSel(null);
    if (movel) setNivel("meio");
    else setRecolhido(false);
    enquadrar(l.onibus);
  };

  // Ao abrir o cartão, garante que o ônibus não fique escondido atrás dele.
  const mostrar = useCallback((v, zoom) => {
    if (!map) return;
    const z = Math.max(map.getZoom(), zoom || 0);
    const tam = map.getSize();
    const p = map.latLngToContainerPoint([v.latitude, v.longitude]);
    const visivel = movel
      ? p.x > 30 && p.x < tam.x - 70 && p.y > 60 && p.y < tam.y - 400
      : p.x > (recolhido ? 40 : 440) && p.x < tam.x - 460 && p.y > 40 && p.y < tam.y - 60;
    if (visivel && z === map.getZoom()) return;
    const desvio = movel ? L.point(0, 190) : L.point(recolhido ? 180 : -20, 0);
    map.setView(map.unproject(map.project([v.latitude, v.longitude], z).add(desvio), z), z, { animate: true });
  }, [map, movel, recolhido]);

  const tocar = useCallback((key) => {
    setBusSel(key);
    const v = key && vehicles?.find((x) => x.key === key);
    if (v) mostrar(v);
  }, [vehicles, mostrar]);
  const fechar = useCallback(() => setBusSel(null), []);

  const mudarTipo = (t) => {
    setTipo(t);
    if (t !== "todos" && linhaSel && !linhaSel.startsWith(`${t}:`)) setLinhaSel(null);
    if (t !== "todos" && cartao && cartao.source !== t) setBusSel(null);
  };

  // O mapa acompanha a pessoa até ela mexer no mapa, pesquisar ou escolher algo.
  const seguir = useRef(true);
  const posicao = useRef(null);
  useEffect(() => { if (termo || linhaSel || busSel) seguir.current = false; }, [termo, linhaSel, busSel]);

  // Localização contínua: o navegador pede a permissão uma vez e depois vai avisando cada mudança.
  const rastrear = useCallback(() => {
    if (!map) return;
    map.stopLocate();
    map.locate({ watch: true, enableHighAccuracy: true, timeout: 20000, maximumAge: 2000 });
  }, [map]);

  useEffect(() => {
    if (!map) return;
    let ponto, negado = false;
    const achou = (e) => {
      posicao.current = e.latlng;
      if (ponto) ponto.setLatLng(e.latlng);
      else ponto = L.marker(e.latlng, {
        interactive: false, keyboard: false,
        icon: L.divIcon({ className: "eu", iconSize: [22, 22] }),
      }).addTo(map);
      setLocalizando(false);
      if (!AREA_RIO.contains(e.latlng)) {
        setErroLocal("Você está fora da área atendida. O mapa continua no Rio.");
        return;
      }
      setErroLocal("");
      // Na primeira vez aproxima; depois só acompanha, sem mudar o zoom escolhido.
      if (seguir.current) map.setView(e.latlng, map.getZoom() < 14 ? 15 : map.getZoom());
    };
    const falhou = (e) => {
      setLocalizando(false);
      if (e.code === 1) { negado = true; map.stopLocate(); }
      // Uma falha passageira de sinal não apaga a posição que já temos.
      if (negado || !posicao.current) setErroLocal("Não foi possível obter sua localização. Verifique a permissão do navegador.");
    };
    const interagiu = () => { seguir.current = false; };
    // Ao voltar para o app, o celular pode ter parado o GPS: liga de novo.
    const voltou = () => { if (!document.hidden && !negado) rastrear(); };
    const area = map.getContainer();
    map.on("locationfound", achou).on("locationerror", falhou);
    area.addEventListener("pointerdown", interagiu);
    area.addEventListener("wheel", interagiu);
    document.addEventListener("visibilitychange", voltou);
    setLocalizando(true);
    rastrear();
    return () => {
      map.stopLocate();
      map.off("locationfound", achou).off("locationerror", falhou);
      area.removeEventListener("pointerdown", interagiu);
      area.removeEventListener("wheel", interagiu);
      document.removeEventListener("visibilitychange", voltou);
      ponto?.remove();
    };
  }, [map, rastrear]);

  // Botão "minha localização": volta para a pessoa e passa a acompanhar de novo.
  const localizar = () => {
    seguir.current = true;
    if (posicao.current && AREA_RIO.contains(posicao.current)) map.setView(posicao.current, Math.max(map.getZoom(), 15));
    else setLocalizando(true);
    rastrear();
  };

  const aviso = erroLocal ||
    (status === "offline" ? (contagem.total ? "Sem conexão. Mostrando as últimas posições." : erro || "Fontes indisponíveis. Tentando novamente…")
      : status === "atrasado" ? "Os dados estão desatualizados."
      : status === "parcial" ? `Falha ou atraso na fonte: ${problemas.join(", ")}.` : "");

  return (
    <div className={`app ${claro ? "claro" : ""} ${movel && nivel === "cheio" && !cartao ? "folha-cheia" : ""}`}
      style={{ "--azul": visual.destaque, "--fundo-mapa": tema.fundo, "--selo": visual.linha, "--selo-brt": visual.linhaBrt }}>
      <MapContainer ref={setMap} center={[-22.9068, -43.3]} zoom={12} minZoom={9} maxZoom={18} className="map" zoomControl={false} attributionControl={false}>
        <AttributionControl position={movel ? "topleft" : "bottomright"} prefix={false} />
        <Basemap claro={claro} tema={tema} />
        <RouteLayer ids={rotas.ids} brt={rotas.brt} forte={Boolean(linha || cartao)} claro={claro}
          cor={visual.linha} corBrt={visual.linhaBrt} espessura={visual.espessura} />
        <PontosLayer ids={rotas.pontos} onibus={vehicles} agora={serverNow} />
        <VehicleLayer vehicles={noMapa} selecionado={busSel} agrupar={!linha} onSelecionar={tocar}
          cor={visual.onibus} corBrt={visual.brt} destaque={visual.destaque} />
      </MapContainer>

      <Controles verPontos={verPontos} setVerPontos={setVerPontos} onAtualizar={atualizar} atualizando={atualizando} claro={claro} setClaro={setClaro} tipo={tipo} setTipo={mudarTipo} verRotas={verRotas} setVerRotas={setVerRotas}
        map={map} localizando={localizando}
        onAparencia={() => { setBusSel(null); setPersonalizando((a) => !a); }}
        onLocalizar={localizar} />

      <Painel
        movel={movel} oculto={movel && Boolean(cartao || personalizando)} nivel={nivel} setNivel={setNivel}
        recolhido={recolhido} setRecolhido={setRecolhido}
        status={status} idade={idade} aviso={aviso}
        busca={busca} setBusca={(t) => { setBusca(t); setLinhaSel(null); setBusSel(null); }}
        onEnter={() => { if (movel) setNivel("meio"); enquadrar(filtrados); }}
        tipo={tipo} setTipo={mudarTipo} contagem={contagem}
        linhas={linhas} linha={linha} onLinha={escolherLinha} onVoltar={() => { setLinhaSel(null); setBusSel(null); }}
        onOnibus={(v) => { setBusSel(v.key); mostrar(v, 15); }}
      />

      <AvisoUltimo routeId={linha?.onibus[0]?.route_id} busca={termo} />

      {personalizando && <Aparencia valor={visual} onMudar={setVisual} onFechar={() => setPersonalizando(false)} />}

      {cartao && !personalizando && (
        <CartaoOnibus v={cartao} serverNow={serverNow} noFeed={!atualSel} linhaAberta={linhaSel === chaveLinha(cartao)}
          onFechar={fechar}
          onLinha={() => { setBusca(""); setLinhaSel(chaveLinha(cartao)); if (movel) setNivel("meio"); else setRecolhido(false); setBusSel(null); enquadrar(doTipo.filter((v) => chaveLinha(v) === chaveLinha(cartao))); }} />
      )}
    </div>
  );
}
