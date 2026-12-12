import { describe, expect, it } from "vitest";
import { boletoPermiteDisparo, exigeBoletoDaRegua, montarEmailRegua, planejarCobranca, estadoDisparos, renderizarTexto, situacaoDoBoleto, urlSegura } from "./regua-motor";
import { emissaoRepresentativa } from "./regua-boletos";
import { REGUAS_PADRAO } from "../shared/reguas-padrao";

describe("situacaoDoBoleto", () => {
  const base = { statusCobranca: "pendente" };
  it("pago vence tudo: cobrança paga, emissão BTG paga ou BTG legado PAID", () => {
    expect(situacaoDoBoleto({ statusCobranca: "pago" })).toBe("pago");
    expect(situacaoDoBoleto({ ...base, emissao: { status: "paga" } })).toBe("pago");
    expect(situacaoDoBoleto({ ...base, btgStatus: "paid", btgCollectionId: "x" })).toBe("pago");
  });
  it("cobrança cancelada ou boleto baixado sem outro boleto válido", () => {
    expect(situacaoDoBoleto({ statusCobranca: "cancelado", emissao: { status: "emitida" } })).toBe("cancelado");
    expect(situacaoDoBoleto({ ...base, emissao: { status: "cancelada" } })).toBe("cancelado");
    expect(situacaoDoBoleto({ ...base, btgStatus: "CANCELED", btgCollectionId: "x" })).toBe("cancelado");
  });
  it("emitido: BTG v2, BTG legado ativo, remessa CNAB enviada com nosso número ou PDF anexado", () => {
    expect(situacaoDoBoleto({ ...base, emissao: { status: "emitida" } })).toBe("emitido");
    expect(situacaoDoBoleto({ ...base, btgStatus: "CREATED", btgCollectionId: "abc" })).toBe("emitido");
    expect(situacaoDoBoleto({ ...base, statusRemessa: "enviado", nossoNumero: "1000000123" })).toBe("emitido");
    expect(situacaoDoBoleto({ ...base, statusRemessa: "retorno_recebido", nossoNumero: "1" })).toBe("emitido");
    expect(situacaoDoBoleto({ ...base, temPdfAnexado: true })).toBe("emitido");
    // boleto novo vale mais que o cancelamento de um anterior
    expect(situacaoDoBoleto({ ...base, emissao: { status: "cancelada" }, temPdfAnexado: true })).toBe("emitido");
  });
  it("expirado e sem boleto", () => {
    expect(situacaoDoBoleto({ ...base, emissao: { status: "expirada" } })).toBe("expirado");
    expect(situacaoDoBoleto({ ...base, btgStatus: "EXPIRED", btgCollectionId: "x" })).toBe("expirado");
    expect(situacaoDoBoleto(base)).toBe("sem_boleto");
    expect(situacaoDoBoleto({ ...base, statusRemessa: "remessa_gerada", nossoNumero: "1" })).toBe("sem_boleto"); // arquivo gerado, não enviado ao banco
    expect(situacaoDoBoleto({ ...base, statusRemessa: "enviado", nossoNumero: " " })).toBe("sem_boleto");
    expect(situacaoDoBoleto({ ...base, emissao: { status: "falha" } })).toBe("sem_boleto");
    expect(situacaoDoBoleto({ ...base, emissao: { status: "incerta" } })).toBe("sem_boleto");
  });
});

describe("boletoPermiteDisparo", () => {
  it("pago e cancelado sempre param; sem boleto só para quando a régua exige", () => {
    expect(boletoPermiteDisparo("pago", false)).toEqual({ ok: false, motivo: "pago" });
    expect(boletoPermiteDisparo("cancelado", false)).toEqual({ ok: false, motivo: "cancelado" });
    expect(boletoPermiteDisparo("sem_boleto", true)).toEqual({ ok: false, motivo: "sem_boleto" });
    expect(boletoPermiteDisparo("sem_boleto", false).ok).toBe(true);
    expect(boletoPermiteDisparo("expirado", true).ok).toBe(true);
    expect(boletoPermiteDisparo("emitido", true).ok).toBe(true);
  });
  it("lê o critério da régua", () => {
    expect(exigeBoletoDaRegua(JSON.stringify({ exigeBoletoEmitido: true }))).toBe(true);
    expect(exigeBoletoDaRegua(JSON.stringify({ exigeBoletoEmitido: false }))).toBe(false);
    expect(exigeBoletoDaRegua(null)).toBe(false);
    expect(exigeBoletoDaRegua("{quebrado")).toBe(false);
  });
});

describe("emissaoRepresentativa", () => {
  it("paga > emitida mais recente > última revisão", () => {
    expect(emissaoRepresentativa([])).toBeNull();
    expect(emissaoRepresentativa([{ revisao: 1, status: "paga" }, { revisao: 2, status: "emitida" }])?.revisao).toBe(1);
    expect(emissaoRepresentativa([{ revisao: 1, status: "emitida" }, { revisao: 2, status: "falha" }])?.revisao).toBe(1);
    expect(emissaoRepresentativa([{ revisao: 1, status: "cancelada" }, { revisao: 2, status: "reservada" }])?.revisao).toBe(2);
  });
});

describe("e-mail com dados do boleto", () => {
  const dados = (boletoUrl: string | null, linha: string | null) => ({
    nome: "Ana", unidade: "101", condominio: "Sol",
    debitos: [{ valor: 12345, vencimento: new Date(2026, 11, 20), referencia: "12/2026", diasAtraso: -3, boletoUrl, linhaDigitavel: linha, pixCopiaCola: "000201pix" }],
  });
  it("inclui link do boleto e linha digitável na tabela", () => {
    const e = montarEmailRegua({ titulo: "Vence em {{vencimento}}", template: "Olá {{nome}}\n{{lista_debitos}}\nFaltam {{dias_para_vencer}} dias" }, dados("https://btg.example/boleto.pdf", "23790.00000 00000"));
    expect(e.html).toContain('href="https://btg.example/boleto.pdf"');
    expect(e.html).toContain("23790.00000 00000");
    expect(e.html).toContain("Faltam 3 dias");
    expect(e.assunto).toBe("Vence em 20/12/2026");
  });
  it("sem dados de boleto a tabela continua com 3 colunas", () => {
    const e = montarEmailRegua({ titulo: "x", template: "{{lista_debitos}}" }, dados(null, null));
    expect(e.html).not.toContain(">Boleto<");
  });
  it("link que não é http(s) não vira link", () => {
    expect(urlSegura("javascript:alert(1)")).toBeNull();
    expect(urlSegura('https://x.com/a"onmouseover=1')).toBeNull();
    const e = montarEmailRegua({ titulo: "x", template: "{{lista_debitos}} {{link_boleto}}" }, dados("javascript:alert(1)", null));
    expect(e.html).not.toContain("javascript:");
  });
  it("texto puro traz linha digitável e variáveis do Pix", () => {
    const t = renderizarTexto("{{lista_debitos}}|{{pix_copia_cola}}|{{linha_digitavel}}", dados("https://b.example/x", "123"));
    expect(t).toContain("Linha digitável: 123");
    expect(t).toContain("Boleto: https://b.example/x");
    expect(t).toContain("|000201pix|123");
  });
});

describe("réguas padrão", () => {
  const [lembrete, atraso] = REGUAS_PADRAO;
  it("lembrete em 10, 5, 3 dias antes e no dia; atraso em 1, 5, 15 e 30 dias", () => {
    expect(lembrete.posicoes.map(p => p.diasInadimplencia)).toEqual([-10, -5, -3, 0]);
    expect(atraso.posicoes.map(p => p.diasInadimplencia)).toEqual([1, 5, 15, 30]);
  });
  it("as faixas não se sobrepõem e as duas exigem boleto", () => {
    expect(lembrete.criterios.diasAtrasoMax).toBe(0);
    expect(atraso.criterios.diasAtrasoMin).toBe(1);
    expect(REGUAS_PADRAO.every(r => r.criterios.exigeBoletoEmitido)).toBe(true);
  });
  it("cada dia cai em exatamente uma etapa de uma régua", () => {
    const etapa = (dias: number) => REGUAS_PADRAO.flatMap(r => {
      const dentro = (r.criterios.diasAtrasoMin === null || dias >= r.criterios.diasAtrasoMin) && (r.criterios.diasAtrasoMax === null || dias <= r.criterios.diasAtrasoMax);
      const p = planejarCobranca(r.posicoes.map((x, i) => ({ ...x, id: i + 1, tipoAcao: "email" })), dias, 1, estadoDisparos([]));
      return dentro && p.disparar ? [`${r.chave}:${p.disparar.diasInadimplencia}`] : [];
    });
    expect(etapa(-11)).toEqual([]);
    expect(etapa(-10)).toEqual(["lembrete_vencimento:-10"]);
    expect(etapa(-4)).toEqual(["lembrete_vencimento:-5"]);
    expect(etapa(0)).toEqual(["lembrete_vencimento:0"]);
    expect(etapa(1)).toEqual(["boleto_em_atraso:1"]);
    expect(etapa(20)).toEqual(["boleto_em_atraso:15"]);
    expect(etapa(61)).toEqual([]);
  });
  it("modelos usam só variáveis conhecidas", () => {
    const conhecidas = new Set(["nome", "cpf_cnpj", "unidade", "bloco", "valor", "vencimento", "dias_atraso", "condominio", "quantidade_debitos",
      "lista_debitos", "dias_para_vencer", "link_boleto", "linha_digitavel", "pix_copia_cola"]);
    for (const r of REGUAS_PADRAO) for (const p of r.posicoes) {
      for (const m of (p.titulo + p.template).matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)) expect(conhecidas.has(m[1])).toBe(true);
    }
  });
});
