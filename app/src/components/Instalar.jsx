import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import Marca from "./Marca";
import "./Instalar.css";

// O navegador pode avisar antes de o React montar, então o aviso é guardado aqui fora.
let convite = null;
const ouvintes = new Set();
const avisar = () => ouvintes.forEach((f) => f(convite));
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); convite = e; avisar(); });
window.addEventListener("appinstalled", () => { convite = null; avisar(); });

const instalado = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
// iPhone e iPad não têm botão de instalar: só dá para explicar o caminho.
const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const ADIAR = 3 * 24 * 60 * 60 * 1000; // quem fechar só vê de novo depois de 3 dias

export default function Instalar() {
  const [evento, setEvento] = useState(convite);
  const [fechado, setFechado] = useState(() => {
    try { return Date.now() - Number(localStorage.getItem("riobus-instalar") || 0) < ADIAR; } catch { return false; }
  });

  useEffect(() => {
    ouvintes.add(setEvento);
    setEvento(convite);
    return () => { ouvintes.delete(setEvento); };
  }, []);

  if (fechado || instalado() || (!evento && !ios())) return null;

  const fechar = () => {
    try { localStorage.setItem("riobus-instalar", String(Date.now())); } catch { /* sem armazenamento */ }
    setFechado(true);
  };
  const instalar = async () => {
    evento.prompt();
    const { outcome } = await evento.userChoice;
    convite = null;
    avisar();
    if (outcome !== "accepted") fechar();
  };

  return (
    <div className="instalar" role="dialog" aria-label="Instalar o RioBus">
      <Marca />
      <div className="texto">
        <strong>Instalar o RioBus</strong>
        {evento
          ? <small>Abra direto da tela inicial, como um app.</small>
          : <small>Toque em <Share size={13} aria-label="Compartilhar" /> e depois em “Adicionar à Tela de Início”.</small>}
      </div>
      {evento && <button className="baixar" onClick={instalar}><Download size={15} /> Instalar</button>}
      <button className="fechar" aria-label="Agora não" onClick={fechar}><X size={16} /></button>
    </div>
  );
}
