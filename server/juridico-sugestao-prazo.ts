/**
 * Sugestão de prazo e tarefas a partir do texto de uma publicação/intimação.
 *
 * Sempre roda uma leitura por regras (sem custo, sem enviar dados para fora). Se a integração
 * de IA do servidor estiver configurada, pede também à IA e usa a resposta dela quando válida.
 * O resultado é só uma sugestão: o advogado revisa e confirma antes de criar qualquer prazo.
 */
import { ENV } from "./_core/env";

export type TarefaSugerida = { titulo: string; antecedenciaDias: number };
export type SugestaoPrazo = {
  fonte: "ia" | "regras";
  encontrouPrazo: boolean;
  ato: string | null;
  titulo: string;
  dias: number | null;
  contagem: "uteis" | "corridos";
  trecho: string | null;
  justificativa: string;
  audiencia: { data: string; hora: string | null } | null;
  tarefas: TarefaSugerida[];
};

const EXTENSO: Record<string, number> = {
  um: 1, dois: 2, tres: 3, "três": 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, vinte: 20, trinta: 30,
  quarenta: 40, quarenta_e_cinco: 45, sessenta: 60, noventa: 90,
};

const ATOS: { chave: RegExp; ato: string; diasPadrao: number; tarefas: TarefaSugerida[] }[] = [
  { chave: /contesta(r|ção|cao)/i, ato: "Contestação", diasPadrao: 15,
    tarefas: [{ titulo: "Reunir documentos com o síndico", antecedenciaDias: 8 }, { titulo: "Redigir contestação", antecedenciaDias: 3 }, { titulo: "Protocolar contestação", antecedenciaDias: 1 }] },
  { chave: /embargos\s+(à|a)\s+execu/i, ato: "Impugnação aos embargos", diasPadrao: 15,
    tarefas: [{ titulo: "Redigir impugnação aos embargos", antecedenciaDias: 3 }, { titulo: "Protocolar impugnação", antecedenciaDias: 1 }] },
  { chave: /impugna(r|ção|cao)/i, ato: "Impugnação", diasPadrao: 15,
    tarefas: [{ titulo: "Redigir impugnação", antecedenciaDias: 3 }, { titulo: "Protocolar impugnação", antecedenciaDias: 1 }] },
  { chave: /r[ée]plica/i, ato: "Réplica", diasPadrao: 15,
    tarefas: [{ titulo: "Redigir réplica", antecedenciaDias: 3 }, { titulo: "Protocolar réplica", antecedenciaDias: 1 }] },
  { chave: /apela(r|ção|cao)|contrarraz/i, ato: "Recurso / contrarrazões", diasPadrao: 15,
    tarefas: [{ titulo: "Analisar a decisão e avaliar recurso", antecedenciaDias: 8 }, { titulo: "Redigir peça recursal", antecedenciaDias: 3 }, { titulo: "Protocolar peça recursal", antecedenciaDias: 1 }] },
  { chave: /embargos\s+de\s+declara/i, ato: "Embargos de declaração", diasPadrao: 5,
    tarefas: [{ titulo: "Redigir embargos de declaração", antecedenciaDias: 1 }] },
  { chave: /pagamento|pague|efetuar o pagamento|cumprimento de senten/i, ato: "Acompanhar pagamento", diasPadrao: 15,
    tarefas: [{ titulo: "Verificar pagamento e informar o síndico", antecedenciaDias: 0 }] },
  { chave: /especifi(car|quem)\s+provas|provas que pretende/i, ato: "Especificação de provas", diasPadrao: 5,
    tarefas: [{ titulo: "Definir provas com o síndico", antecedenciaDias: 2 }, { titulo: "Protocolar especificação de provas", antecedenciaDias: 0 }] },
  { chave: /manifest(e|ar|ação|acao)|diga|fale/i, ato: "Manifestação", diasPadrao: 5,
    tarefas: [{ titulo: "Redigir manifestação", antecedenciaDias: 1 }] },
];

function numeroDias(token: string): number | null {
  const limpo = token.toLowerCase().trim();
  if (/^\d+$/.test(limpo)) return Number(limpo);
  const chave = limpo.replace(/\s+e\s+/g, "_e_");
  return EXTENSO[chave] ?? null;
}

/** Leitura por regras: prazos como "no prazo de 15 (quinze) dias", "em cinco dias úteis", audiências marcadas. */
export function analisarPorRegras(texto: string, tipoComunicacao?: string | null): SugestaoPrazo {
  const t = (texto || "").replace(/\s+/g, " ");
  const prazoRe = /(?:prazo\s+(?:legal\s+)?de|no\s+prazo\s+de|em|dentro\s+de)\s+(\d{1,3}|[a-zçãéê]+(?:\s+e\s+[a-z]+)?)\s*(?:\((\d{1,3}|[a-zçãéê\s]+)\))?\s*dias?(\s+[úu]teis|\s+corridos)?/i;
  const m = t.match(prazoRe);
  let dias: number | null = null;
  let trecho: string | null = null;
  let contagem: "uteis" | "corridos" = "uteis";
  if (m) {
    dias = numeroDias(m[1]) ?? (m[2] ? numeroDias(m[2]) : null);
    if (dias !== null && (dias < 1 || dias > 365)) dias = null;
    if (m[3] && /corridos/i.test(m[3])) contagem = "corridos";
    const ini = Math.max(0, (m.index ?? 0) - 120);
    trecho = t.slice(ini, (m.index ?? 0) + m[0].length + 60).trim();
  }
  const janela = trecho ?? t.slice(0, 1500);
  const atoInfo = ATOS.find(a => a.chave.test(janela)) ?? ATOS.find(a => a.chave.test(t)) ?? null;
  if (dias === null && atoInfo && m) dias = atoInfo.diasPadrao;

  let audiencia: SugestaoPrazo["audiencia"] = null;
  const aud = t.match(/audi[êe]ncia[^.]{0,160}?(\d{2})\/(\d{2})\/(\d{4})(?:[^.]{0,30}?(\d{1,2})[:h](\d{2}))?/i);
  if (aud) audiencia = { data: `${aud[3]}-${aud[2]}-${aud[1]}`, hora: aud[4] ? `${aud[4].padStart(2, "0")}:${aud[5]}` : null };

  const ato = atoInfo?.ato ?? (audiencia ? "Audiência" : null);
  const encontrouPrazo = dias !== null;
  const tarefas = encontrouPrazo
    ? atoInfo?.tarefas ?? [{ titulo: "Preparar e protocolar a peça", antecedenciaDias: 2 }]
    : audiencia ? [{ titulo: "Preparar audiência e alinhar com o síndico", antecedenciaDias: 3 }] : [];
  return {
    fonte: "regras",
    encontrouPrazo,
    ato,
    titulo: `${ato ?? (tipoComunicacao || "Prazo")}${dias ? ` (${dias} dias${contagem === "corridos" ? " corridos" : " úteis"})` : ""}`.slice(0, 255),
    dias,
    contagem,
    trecho,
    justificativa: encontrouPrazo
      ? `Encontrado no texto: "${(m?.[0] ?? "").trim()}". Contagem em dias ${contagem === "uteis" ? "úteis (CPC art. 219)" : "corridos"}.`
      : audiencia ? "Não há prazo em dias no texto, mas há audiência designada." : "Nenhum prazo em dias foi encontrado no texto. Confira a publicação.",
    audiencia,
    tarefas,
  };
}

const SCHEMA = {
  name: "sugestao_prazo",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["encontrouPrazo", "ato", "dias", "contagem", "trecho", "justificativa", "audienciaData", "audienciaHora", "tarefas"],
    properties: {
      encontrouPrazo: { type: "boolean" },
      ato: { type: ["string", "null"], description: "Ato processual a praticar, ex.: Contestação, Réplica, Manifestação" },
      dias: { type: ["integer", "null"], description: "Quantidade de dias do prazo" },
      contagem: { type: "string", enum: ["uteis", "corridos"] },
      trecho: { type: ["string", "null"], description: "Trecho literal da publicação que fixa o prazo" },
      justificativa: { type: "string" },
      audienciaData: { type: ["string", "null"], description: "AAAA-MM-DD se houver audiência designada" },
      audienciaHora: { type: ["string", "null"], description: "HH:MM" },
      tarefas: {
        type: "array",
        items: {
          type: "object", additionalProperties: false, required: ["titulo", "antecedenciaDias"],
          properties: { titulo: { type: "string" }, antecedenciaDias: { type: "integer" } },
        },
      },
    },
  },
};

export function iaDisponivel() {
  return !!ENV.forgeApiKey;
}

async function analisarComIA(texto: string, tipoComunicacao?: string | null): Promise<SugestaoPrazo | null> {
  const { invokeLLM } = await import("./_core/llm");
  const resposta = await invokeLLM({
    messages: [
      { role: "system", content: "Você é assistente de um escritório de advocacia condominial no Rio de Janeiro. Leia a publicação judicial e identifique o prazo que o advogado do condomínio precisa cumprir. Prazos processuais do CPC contam em dias úteis. Não invente: se o texto não fixa prazo, responda encontrouPrazo=false. Sugira de 1 a 4 tarefas de preparo, com antecedência em dias úteis antes do prazo fatal. Responda em português." },
      { role: "user", content: `Tipo de comunicação: ${tipoComunicacao ?? "não informado"}\n\nTexto:\n${texto.slice(0, 12000)}` },
    ],
    outputSchema: SCHEMA,
  });
  const conteudo = resposta.choices[0]?.message.content;
  const json = typeof conteudo === "string" ? conteudo : conteudo?.map(c => (c.type === "text" ? c.text : "")).join("");
  if (!json) return null;
  const r = JSON.parse(json);
  const dias = Number.isInteger(r.dias) && r.dias >= 1 && r.dias <= 365 ? r.dias : null;
  const audiencia = typeof r.audienciaData === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.audienciaData)
    ? { data: r.audienciaData, hora: typeof r.audienciaHora === "string" && /^\d{2}:\d{2}$/.test(r.audienciaHora) ? r.audienciaHora : null } : null;
  const contagem = r.contagem === "corridos" ? "corridos" : "uteis";
  const ato = typeof r.ato === "string" && r.ato.trim() ? r.ato.trim().slice(0, 120) : null;
  return {
    fonte: "ia",
    encontrouPrazo: !!r.encontrouPrazo && dias !== null,
    ato,
    titulo: `${ato ?? tipoComunicacao ?? "Prazo"}${dias ? ` (${dias} dias${contagem === "corridos" ? " corridos" : " úteis"})` : ""}`.slice(0, 255),
    dias,
    contagem,
    trecho: typeof r.trecho === "string" ? r.trecho.slice(0, 600) : null,
    justificativa: String(r.justificativa ?? "").slice(0, 1000),
    audiencia,
    tarefas: (Array.isArray(r.tarefas) ? r.tarefas : []).slice(0, 6)
      .filter((x: any) => typeof x?.titulo === "string" && x.titulo.trim())
      .map((x: any) => ({ titulo: x.titulo.trim().slice(0, 255), antecedenciaDias: Math.min(30, Math.max(0, Number(x.antecedenciaDias) || 0)) })),
  };
}

export async function sugerirPrazo(texto: string, tipoComunicacao?: string | null): Promise<SugestaoPrazo> {
  const regras = analisarPorRegras(texto, tipoComunicacao);
  if (!iaDisponivel()) return regras;
  try {
    const ia = await analisarComIA(texto, tipoComunicacao);
    if (!ia) return regras;
    // Se a IA não achou prazo mas as regras acharam, mantém a leitura por regras (mais conservadora).
    if (!ia.encontrouPrazo && regras.encontrouPrazo) return { ...regras, justificativa: `${regras.justificativa} (a IA não confirmou; confira o texto.)` };
    return { ...ia, tarefas: ia.tarefas.length ? ia.tarefas : regras.tarefas };
  } catch (error) {
    console.warn("[sugestao-prazo] IA indisponível, usando regras:", (error as Error).message);
    return regras;
  }
}
