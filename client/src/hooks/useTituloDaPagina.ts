import { useEffect } from "react";
import { useLocation } from "wouter";

const MARCA = "Gomes & Silva";
const TITULO_PADRAO = "Gomes & Silva — Cobrança e jurídico";

/**
 * Título da aba = cabeçalho principal (h1) da tela + marca, por exemplo
 * "Devedores · Gomes & Silva". Assim cada aba aberta é identificável sem
 * editar cada página. A Central de Atendimento mantém o título próprio
 * (contador de conversas pendentes).
 */
export function useTituloDaPagina() {
  const [location] = useLocation();

  useEffect(() => {
    if (location.startsWith("/atendimento")) return;
    let agendado = 0;
    const atualizar = () => {
      agendado = 0;
      const cabecalho = document.querySelector("h1")?.textContent?.replace(/\s+/g, " ").trim();
      const titulo = cabecalho ? `${cabecalho} · ${MARCA}` : TITULO_PADRAO;
      if (document.title !== titulo) document.title = titulo;
    };
    atualizar();
    // O h1 pode aparecer depois que os dados carregam (ex.: nome do devedor).
    const observador = new MutationObserver(() => {
      if (!agendado) agendado = window.requestAnimationFrame(atualizar);
    });
    observador.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => {
      observador.disconnect();
      if (agendado) window.cancelAnimationFrame(agendado);
    };
  }, [location]);
}
