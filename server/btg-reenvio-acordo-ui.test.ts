import { describe, expect, it } from "vitest";
import * as React from "react";
import { pendenciaPagadorBolePixV2 } from "./btg-v2/bolepix";
import { renderToStaticMarkup } from "react-dom/server";
import { BtgBoletoPainel, type SituacaoBoletoBtg } from "../client/src/components/btg/BtgBoletoParcela";
import { BtgRecuperacaoPainel } from "../client/src/components/btg/BtgRecuperacaoDialog";
import {
  alvoRecuperacaoDaParcela,
  analiseCorrespondeAoAlvo,
  emissaoPrecisaRevisao,
  inputAnaliseRecuperacao,
  type BtgRecuperacaoAnalise,
} from "../client/src/components/btg/btgRecuperacaoUI";

const situacao = (over: Partial<SituacaoBoletoBtg> = {}): SituacaoBoletoBtg => ({
  parcelaId: 31,
  acordoId: 7,
  emissaoId: 90,
  revisao: 1,
  ambiente: "sandbox",
  fonte: "btg_api",
  statusBancario: "falha",
  falhaAntesEnvio: false,
  pendenciaCadastro: null,
  estadoDocumento: "falha",
  codigo: "falha",
  mensagem: "Emissão não confirmada.",
  pdfDisponivel: false,
  pagamentoPermitido: false,
  linhaDigitavel: null,
  codigoBarras: null,
  pixCopiaECola: null,
  nossoNumero: null,
  operacaoCancelamento: null,
  valorCentavos: 15000,
  vencimento: new Date("2027-01-10T00:00:00Z"),
  ...over,
} as SituacaoBoletoBtg);

// Componentes do client usam o JSX clássico; no SSR do teste o React precisa ser global.
(globalThis as { React?: typeof React }).React = React;

const noop = () => {};
const painel = (s: SituacaoBoletoBtg, onRevisarFalha?: () => void) =>
  renderToStaticMarkup(
    React.createElement(BtgBoletoPainel, {
      situacao: s,
      onPdf: noop,
      onCopiar: noop,
      onConsultar: noop,
      onCancelar: noop,
      onRevisarFalha,
    })
  );

describe("reenvio BTG pela tela do acordo", () => {
  it("só considera revisáveis emissões com falha ou resultado incerto", () => {
    expect(emissaoPrecisaRevisao("falha")).toBe(true);
    expect(emissaoPrecisaRevisao("incerta")).toBe(true);
    for (const st of ["emitida", "paga", "cancelada", "expirada", "reservada", "enviando", null, undefined, ""]) {
      expect(emissaoPrecisaRevisao(st)).toBe(false);
    }
  });

  it("monta o alvo sem remessa a partir da situação da parcela", () => {
    expect(alvoRecuperacaoDaParcela(situacao())).toEqual({ itemId: null, parcelaId: 31, remessaId: null, emissaoId: 90 });
    expect(alvoRecuperacaoDaParcela(situacao({ statusBancario: "incerta" }))).not.toBeNull();
  });

  it("não oferece revisão para emissão emitida, CNAB, sem emissão ou ids inválidos", () => {
    expect(alvoRecuperacaoDaParcela(situacao({ statusBancario: "emitida" }))).toBeNull();
    expect(alvoRecuperacaoDaParcela(situacao({ fonte: "cnab" }))).toBeNull();
    expect(alvoRecuperacaoDaParcela(situacao({ fonte: "nao_emitida", emissaoId: null, statusBancario: null }))).toBeNull();
    expect(alvoRecuperacaoDaParcela(situacao({ emissaoId: 0 }))).toBeNull();
    expect(alvoRecuperacaoDaParcela(situacao({ parcelaId: -1 }))).toBeNull();
  });

  it("reserva com falha comprovada antes do envio também pode ser revisada", () => {
    const falhaLocal = situacao({ statusBancario: "reservada", falhaAntesEnvio: true });
    expect(alvoRecuperacaoDaParcela(falhaLocal)).toEqual({ itemId: null, parcelaId: 31, remessaId: null, emissaoId: 90 });
    // Reserva sem o marcador de falha local continua fora da revisão.
    expect(alvoRecuperacaoDaParcela(situacao({ statusBancario: "reservada" }))).toBeNull();
    const html = painel(falhaLocal, noop);
    expect(html).toContain("falhou antes de chegar ao BTG");
    expect(html).toContain("não enviada");
    expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Revisar falha/);
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Revisar falha/);
  });

  it("com o cadastro ainda inválido, mostra o motivo e bloqueia o reenvio", () => {
    const html = painel(situacao({
      statusBancario: "reservada", falhaAntesEnvio: true,
      pendenciaCadastro: "O bairro do pagador deve ter no máximo 20 caracteres para emitir BolePix.",
    }), noop);
    expect(html).toContain("O bairro do pagador deve ter no máximo 20 caracteres");
    expect(html).toContain("Corrija o cadastro do devedor");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Revisar falha/);
  });

  it("confere o cadastro do pagador com as mesmas regras da emissão", () => {
    const pagador = {
      name: "Carla", document: "529.982.247-25", email: null, phone: "(11) 98888-7777",
      address: { street: "Rua A", number: "10", complement: null, neighborhood: "Centro", city: "São Paulo", state: "SP", zipCode: "01001-000" },
    };
    expect(pendenciaPagadorBolePixV2(pagador)).toBeNull();
    expect(pendenciaPagadorBolePixV2({ ...pagador, address: { ...pagador.address, neighborhood: "Jardim das Flores do Campo Belo" } }))
      .toBe("O bairro do pagador deve ter no máximo 20 caracteres para emitir BolePix.");
    expect(pendenciaPagadorBolePixV2({ ...pagador, address: { ...pagador.address, neighborhood: "" } }))
      .toBe("O pagador precisa ter endereço completo para emissão BolePix.");
  });

  it("envia a análise sem remessaId quando a emissão veio da tela do acordo", () => {
    const alvo = alvoRecuperacaoDaParcela(situacao())!;
    expect(inputAnaliseRecuperacao(alvo)).toEqual({ parcelaId: 31 });
    expect(inputAnaliseRecuperacao({ itemId: 4, parcelaId: 31, remessaId: 2, emissaoId: 90 })).toEqual({ parcelaId: 31, remessaId: 2 });
  });

  it("mostra o botão e o aviso apenas quando a emissão falhou", () => {
    const html = painel(situacao(), noop);
    expect(html).toContain("Revisar falha / Reenviar ao BTG");
    expect(html).toContain("falhou");
    expect(painel(situacao({ statusBancario: "incerta" }), noop)).toContain("sem confirmação");
    expect(painel(situacao({ statusBancario: "emitida", pagamentoPermitido: true }), noop)).not.toContain("Reenviar ao BTG");
    // Sem handler (ex.: usos somente leitura) o botão não aparece.
    expect(painel(situacao())).not.toContain("Reenviar ao BTG");
  });

  it("a janela de revisão identifica o envio pela tela do acordo e aceita a análise do backend", () => {
    const alvo = alvoRecuperacaoDaParcela(situacao())!;
    const html = renderToStaticMarkup(
      React.createElement(BtgRecuperacaoPainel, {
        alvo, analise: null, confirmacao: "", ciente: false, pendente: null, erro: null, resultado: null,
        onAnalisar: noop, onConfirmar: noop, onConfirmacao: noop, onCiente: noop, onClose: noop,
      })
    );
    expect(html).toContain("Envio pela tela do acordo");
    expect(html).not.toContain("Remessa #");
    const analise: BtgRecuperacaoAnalise = {
      analiseId: "a", emissaoId: 90, revisaoAtual: 1, acao: "reenviar", codigo: "falha_comprovada", mensagem: "ok",
      expiraEm: new Date(Date.now() + 60_000), novaRevisao: 2,
      resumo: { parcelaId: 31, acordoId: 7, installmentNumber: 1, valorCentavos: 15000, vencimento: new Date(), ambiente: "sandbox", contaMascara: "Ag. 0001 · ••••1234" },
    };
    expect(analiseCorrespondeAoAlvo(analise, alvo)).toBe(true);
  });
});
