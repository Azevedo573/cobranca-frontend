import { describe, expect, it } from "vitest";
import {
  calcularPlanoAcordo,
  entradaEmCentavos,
  frequenciaDoPlano,
  problemaDoPlano,
  somarMesesSemEstourar,
} from "../shared/calculos-acordo";
import { validarNovoAcordo, type NovoAcordoInput } from "./criar-acordo";
import { acordoPodeSerQuebrado } from "./quebrar-acordo";
import { sindicoPode } from "./rbac";

const d = (iso: string) => new Date(`${iso}T12:00:00`);
const dia = (x: Date) =>
  `${String(x.getDate()).padStart(2, "0")}/${String(x.getMonth() + 1).padStart(2, "0")}/${x.getFullYear()}`;

function plano(valorTotal: number, n: number, primeiro: string, extra: Partial<Parameters<typeof calcularPlanoAcordo>[0]> = {}) {
  return calcularPlanoAcordo({
    valorTotal, valorEntrada: 0, numeroParcelas: n, taxaJurosMensal: 0,
    dataInicio: d(primeiro), primeiroVencimento: d(primeiro), ...extra,
  });
}

describe("vencimentos das parcelas", () => {
  it("dia 31 não estoura para o mês seguinte", () => {
    expect(plano(40000, 4, "2027-01-31").parcelas.map(p => dia(p.dataVencimento)))
      .toEqual(["31/01/2027", "28/02/2027", "31/03/2027", "30/04/2027"]);
    expect(plano(30000, 3, "2027-03-31").parcelas.map(p => dia(p.dataVencimento)))
      .toEqual(["31/03/2027", "30/04/2027", "31/05/2027"]);
  });
  it("ano bissexto usa 29/02", () => {
    expect(dia(somarMesesSemEstourar(d("2028-01-31"), 1))).toBe("29/02/2028");
  });
  it("intervalo em dias é respeitado a partir da 1ª parcela", () => {
    expect(plano(30000, 3, "2027-02-01", { intervaloDias: 15 }).parcelas.map(p => dia(p.dataVencimento)))
      .toEqual(["01/02/2027", "16/02/2027", "03/03/2027"]);
  });
  it("modo legado (dataInicio) continua: parcela i = início + i meses", () => {
    const p = calcularPlanoAcordo({ valorTotal: 20000, valorEntrada: 0, numeroParcelas: 2, taxaJurosMensal: 0, dataInicio: d("2027-01-10") });
    expect(p.parcelas.map(x => dia(x.dataVencimento))).toEqual(["10/02/2027", "10/03/2027"]);
  });
});

describe("centavos das parcelas", () => {
  it.each([[10000, 3], [100000, 7], [597350, 1], [1, 1], [99999, 12]])("%i em %ix fecha exatamente", (total, n) => {
    const p = plano(total, n, "2027-05-10");
    expect(p.parcelas.reduce((s, x) => s + x.valor, 0)).toBe(total);
    expect(p.valorTotal).toBe(total);
  });
  it("com entrada, entrada + parcelas = total", () => {
    const p = plano(95557, 3, "2027-05-10", { valorEntrada: 10000 });
    expect(p.valorEntrada + p.parcelas.reduce((s, x) => s + x.valor, 0)).toBe(95557);
  });
  it("tabela Price mantém parcelas iguais e total com juros", () => {
    const p = plano(100000, 3, "2027-05-10", { taxaJurosMensal: 2 });
    expect(new Set(p.parcelas.map(x => x.valor)).size).toBe(1);
    expect(p.valorTotal).toBe(p.parcelas[0].valor * 3);
    expect(p.valorTotal).toBeGreaterThan(100000);
  });
});

describe("entrada", () => {
  it("só conta com a opção marcada", () => {
    expect(entradaEmCentavos(false, "100.00")).toBe(0);
    expect(entradaEmCentavos(true, "100.00")).toBe(10000);
    expect(entradaEmCentavos(true, "100,10")).toBe(10010);
    expect(entradaEmCentavos(true, "-5")).toBe(0);
    expect(entradaEmCentavos(true, "abc")).toBe(0);
  });
  it("entrada desmarcada não reduz o parcelamento (caso da auditoria)", () => {
    const p = plano(95557, 1, "2027-05-10", { valorEntrada: entradaEmCentavos(false, "100.00") });
    expect(p.parcelas[0].valor).toBe(95557);
  });
});

describe("frequência e validação do plano", () => {
  it("mapeia intervalo para a frequência gravada", () => {
    expect(frequenciaDoPlano(undefined)).toEqual({ frequencia: "mensal", observacao: null });
    expect(frequenciaDoPlano(7).frequencia).toBe("semanal");
    expect(frequenciaDoPlano(15).frequencia).toBe("quinzenal");
    expect(frequenciaDoPlano(20)).toEqual({ frequencia: "mensal", observacao: "Parcelas a cada 20 dias." });
  });
  it("recusa entrada maior ou igual ao total e parcela zerada", () => {
    expect(problemaDoPlano(plano(10000, 1, "2027-05-10", { valorEntrada: 10000 }))).toMatch(/entrada/);
    expect(problemaDoPlano(plano(2, 3, "2027-05-10"))).toMatch(/maior que zero/);
    expect(problemaDoPlano(plano(10000, 2, "2027-05-10"))).toBeNull();
  });
});

describe("validarNovoAcordo", () => {
  const base = (): NovoAcordoInput => ({
    cobrancaIds: [1], devedorId: 1, condominioId: 1, totalAmount: 30000, agreedAmount: 30000,
    installments: 2, firstPaymentDate: d("2027-05-10"), paymentFrequency: "mensal",
    parcelas: [
      { installmentNumber: 0, amount: 10000, dueDate: d("2027-05-05") },
      { installmentNumber: 1, amount: 10000, dueDate: d("2027-06-10") },
      { installmentNumber: 2, amount: 10000, dueDate: d("2027-07-10") },
    ],
  });
  it("aceita plano coerente", () => expect(() => validarNovoAcordo(base())).not.toThrow());
  it("recusa soma das parcelas diferente do total (entrada desmarcada)", () => {
    const i = base(); i.agreedAmount = 40000;
    expect(() => validarNovoAcordo(i)).toThrow(/soma das parcelas/);
  });
  it("recusa numeração repetida, valor zero, data inválida e contagem errada", () => {
    const rep = base(); rep.parcelas[2].installmentNumber = 1;
    expect(() => validarNovoAcordo(rep)).toThrow(/Numeração/);
    const zero = base(); zero.parcelas[1].amount = 0; zero.parcelas[2].amount = 20000;
    expect(() => validarNovoAcordo(zero)).toThrow(/maior que zero/);
    const data = base(); data.parcelas[1].dueDate = new Date("x");
    expect(() => validarNovoAcordo(data)).toThrow(/Vencimento/);
    const qtd = base(); qtd.installments = 3;
    expect(() => validarNovoAcordo(qtd)).toThrow(/número de parcelas/);
  });
  it("recusa cobranças repetidas e só entrada", () => {
    const dup = base(); dup.cobrancaIds = [1, 1];
    expect(() => validarNovoAcordo(dup)).toThrow(/cobranças/);
    const so = base(); so.parcelas = [so.parcelas[0]]; so.agreedAmount = 10000; so.installments = 0;
    expect(() => validarNovoAcordo(so)).toThrow(/além da entrada/);
  });
  it("recusa desconto maior que a base", () => {
    const i = base();
    i.parcelas[1].snapshotValorAtualizado = 5000;
    i.composicao = { descontoValor: 6000, custasAvulsasValor: 0, outrasDespesasValor: 0, taxaCobrancaValor: 0 };
    expect(() => validarNovoAcordo(i)).toThrow(/desconto/);
  });
});

describe("quebra só uma vez", () => {
  it.each([
    ["ativo", null, true],
    ["inadimplente", null, true],
    ["inadimplente", new Date(), false],
    ["cancelado", new Date(), false],
    ["pago", null, false],
  ] as const)("%s (quebra %s) → %s", (status, dataQuebra, esperado) => {
    expect(acordoPodeSerQuebrado({ status, dataQuebra })).toBe(esperado);
  });
});

describe("síndico", () => {
  it("consulta acordos, mas não cria, baixa, quebra nem edita", () => {
    expect(sindicoPode("acordos", "visualizar")).toBe(true);
    expect(sindicoPode("acordos", "exportar")).toBe(true);
    for (const a of ["criar", "editar", "aprovar", "excluir"]) expect(sindicoPode("acordos", a)).toBe(false);
  });
  it("mantém o que as telas do síndico já fazem", () => {
    expect(sindicoPode("cobrancas", "criar")).toBe(true);
    expect(sindicoPode("tentativas", "criar")).toBe(true);
    expect(sindicoPode("chamados", "criar")).toBe(true);
  });
});
