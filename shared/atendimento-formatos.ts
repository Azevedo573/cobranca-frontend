/**
 * Formatos usados na tela de atendimento do WhatsApp:
 * - texto com a formatação do WhatsApp (*negrito*, _itálico_, ~riscado~, ```mono```) e links;
 * - rótulo do dia nas mensagens (Hoje, Ontem, …);
 * - telefone legível e tempo de espera curto.
 */

export type TrechoTexto =
  | { t: "texto"; v: string }
  | { t: "link"; v: string }
  | { t: "mono"; v: string }
  | { t: "negrito" | "italico" | "riscado"; filhos: TrechoTexto[] };

const MARCADORES: Record<string, "negrito" | "italico" | "riscado"> = { "*": "negrito", _: "italico", "~": "riscado" };

// Marcador no começo de palavra, conteúdo sem espaço nas pontas, na mesma linha, e marcador no fim de palavra
// Letras e números (com acentos), sem depender da flag u
const LETRA = "A-Za-z0-9\\u00C0-\\u024F";
const RE_FORMATO = new RegExp(`(^|[^${LETRA}*_~])([*_~])(\\S(?:[^\\n]*?\\S)?)\\2(?![${LETRA}])`);
const RE_LINK = /https?:\/\/[^\s<>"]+/g;
const RE_MONO = /```([\s\S]+?)```/g;

function formatar(texto: string, profundidade: number): TrechoTexto[] {
  const saida: TrechoTexto[] = [];
  let resto = texto;
  while (resto) {
    const m = profundidade < 4 ? RE_FORMATO.exec(resto) : null;
    if (!m) {
      saida.push({ t: "texto", v: resto });
      break;
    }
    const antes = resto.slice(0, m.index) + m[1];
    if (antes) saida.push({ t: "texto", v: antes });
    saida.push({ t: MARCADORES[m[2]], filhos: formatar(m[3], profundidade + 1) });
    resto = resto.slice(m.index + m[0].length);
  }
  return saida;
}

function comLinks(texto: string): TrechoTexto[] {
  const saida: TrechoTexto[] = [];
  let ultimo = 0;
  for (const m of Array.from(texto.matchAll(RE_LINK))) {
    // Pontuação no fim normalmente não faz parte do link
    const link = m[0].replace(/[.,;:!?)\]]+$/, "");
    const inicio = m.index ?? 0;
    if (inicio > ultimo) saida.push(...formatar(texto.slice(ultimo, inicio), 0));
    saida.push({ t: "link", v: link });
    ultimo = inicio + link.length;
  }
  if (ultimo < texto.length) saida.push(...formatar(texto.slice(ultimo), 0));
  return saida;
}

/** Quebra o texto de uma mensagem em trechos para exibir (sem HTML: o React escapa tudo). */
export function trechosWhatsApp(texto: string | null | undefined): TrechoTexto[] {
  if (!texto) return [];
  const saida: TrechoTexto[] = [];
  let ultimo = 0;
  for (const m of Array.from(texto.matchAll(RE_MONO))) {
    const inicio = m.index ?? 0;
    if (inicio > ultimo) saida.push(...comLinks(texto.slice(ultimo, inicio)));
    saida.push({ t: "mono", v: m[1] });
    ultimo = inicio + m[0].length;
  }
  if (ultimo < texto.length) saida.push(...comLinks(texto.slice(ultimo)));
  return saida;
}

/** Texto sem os marcadores do WhatsApp (para prévias de uma linha). */
export function textoSemFormatacao(texto: string | null | undefined): string {
  const plano = (ts: TrechoTexto[]): string =>
    ts.map((t) => ("filhos" in t ? plano(t.filhos) : t.v)).join("");
  return plano(trechosWhatsApp(texto));
}

// ─── Datas ────────────────────────────────────────────────────────────────────

const FUSO = "America/Sao_Paulo";

/** Data (aaaa-mm-dd) no horário de Brasília. */
export function diaLocal(data: Date | string | number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(data));
}

/** "Hoje", "Ontem", dia da semana (até 6 dias) ou "12 de dezembro" (com o ano se for outro). */
export function rotuloDia(data: Date | string | number, agora: Date = new Date()): string {
  const d = new Date(data);
  const dia = diaLocal(d);
  const hoje = diaLocal(agora);
  if (dia === hoje) return "Hoje";
  const diffDias = Math.round((Date.parse(`${hoje}T00:00:00Z`) - Date.parse(`${dia}T00:00:00Z`)) / 86_400_000);
  if (diffDias === 1) return "Ontem";
  if (diffDias > 1 && diffDias < 7) {
    const semana = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, weekday: "long" }).format(d);
    return semana.charAt(0).toUpperCase() + semana.slice(1);
  }
  const mesmoAno = dia.slice(0, 4) === hoje.slice(0, 4);
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "numeric", month: "long", ...(mesmoAno ? {} : { year: "numeric" }) }).format(d);
}

/** Hora (hh:mm) no horário de Brasília. */
export function horaLocal(data: Date | string | number): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }).format(new Date(data));
}

/** Para a lista de conversas: hora se for hoje, "Ontem", dia da semana ou dd/mm. */
export function quandoCurto(data: Date | string | number | null | undefined, agora: Date = new Date()): string {
  if (data == null) return "";
  const r = rotuloDia(data, agora);
  if (r === "Hoje") return horaLocal(data);
  if (r === "Ontem") return r;
  const d = new Date(data);
  const diffDias = (agora.getTime() - d.getTime()) / 86_400_000;
  if (diffDias < 7) return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, weekday: "short" }).format(d).replace(".", "");
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit" }).format(d);
}

/** "agora", "5 min", "2 h 10 min", "3 dias". */
export function duracaoCurta(desde: Date | string | number | null | undefined, agora: number = Date.now()): string {
  if (desde == null) return "";
  const min = Math.max(0, Math.floor((agora - new Date(desde).getTime()) / 60_000));
  if (min < 1) return "agora";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "1 dia" : `${d} dias`;
}

// ─── Telefone ─────────────────────────────────────────────────────────────────

/** 5511987654321 → +55 (11) 98765-4321. Outros formatos voltam como vieram. */
export function telefoneLegivel(telefone: string | null | undefined): string {
  if (!telefone) return "";
  const n = telefone.replace(/@.*$/, "").replace(/\D/g, "");
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(n);
  if (m) return `+55 (${m[1]}) ${m[2]}-${m[3]}`;
  return telefone.replace(/@.*$/, "");
}
