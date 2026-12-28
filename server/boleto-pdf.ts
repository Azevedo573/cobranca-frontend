/**
 * Gerador de Boleto Bancário PDF — BTG Pactual (Banco 208)
 * Layout fiel ao modelo Gomes & Silva Sociedade de Advogados
 *
 * Estrutura:
 *  1. Cabeçalho com logo + título "Recibo do Pagador"
 *  2. Bloco Beneficiário | Pagador (lado a lado)
 *  3. Detalhes da fatura (vencimento + valor em destaque)
 *  4. Tabela de composição da cobrança
 *  5. Linha pontilhada de corte
 *  6. Ficha de Compensação BTG (com código de barras)
 */

import PDFDocument from "pdfkit";
import path from "path";
import fs from "fs";
import QRCode from "qrcode";
import { montarOrigemDividaAcordo, type OrigemDividaDocumento } from "./origem-divida-acordo";
import { paginarOrigemBoleto } from "./boleto-origem-paginacao";
import { textoComposicaoAcordo, type ComposicaoAcordoRegistrada } from "../shared/composicao-acordo";
import { quebrarTextoOrigemEmLinhas } from "./plano-acordo-pdf";
import { BtgBoletoBancarioError, validarDadosBancariosBtg, validarPixBtg } from "./btg-v2/boleto-bancario";

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface ItemCobranca {
  titulo: string;          // ex: "Condomínio"
  vencimento: Date;
  valorOriginal: number;   // em centavos
  correcao?: number;
  multa?: number;
  juros?: number;
  honorarios?: number;
  desconto?: number;
  total: number;           // em centavos
}

export interface ParcelaPlanoBoletoAcordo {
  id: number;
  installmentNumber: number;
  etapa: string;
  valor: number;
  vencimento: Date;
  status: "pendente" | "pago" | "atrasado" | "cancelado";
  situacao: string;
  documentoAtual: boolean;
}

/** Contexto informativo. Nenhum desses campos altera o título bancário. */
export interface ContextoBoletoAcordoPdf {
  acordoId: number;
  referenciaParcelaAtual: string;
  valorDocumento: number;
  valorOrigem: number;
  totalNegociado: number;
  saldoAposEstePagamento: number;
  parcelas: ParcelaPlanoBoletoAcordo[];
  /** Desconto e acréscimos registrados na formalização; null em acordos anteriores ao registro. */
  composicao?: ComposicaoAcordoRegistrada | null;
}

export interface DadosBoleto {
  // Beneficiário (cedente)
  nomeBeneficiario: string;
  cnpjBeneficiario: string;
  enderecoBeneficiario: string;
  // Banco
  banco: string;         // "208"
  nomeBanco: string;     // "BTG PACTUAL S/A"
  agencia: string;       // "0050"
  digitoAgencia: string; // "0"
  conta: string;         // "432260"
  digitoConta: string;   // "0"
  carteira: string;      // "001"
  convenio: string;
  // Título
  nossoNumero: string;
  dataVencimento: Date;
  dataEmissao: Date;
  valor: number;         // em centavos
  especieDocumento: string;
  aceite: string;
  // Sacado (devedor/pagador)
  nomeSacado: string;
  cpfCnpjSacado: string;
  enderecoSacado: string;
  cidadeSacado: string;
  ufSacado: string;
  cepSacado: string;
  // Credor do título (condomínio)
  credorTitulo?: string;
  // Instruções
  localPagamento: string;
  instrucoes: string[];
  // Referência
  seuNumero: string;
  // Pix (opcional)
  pixCopiaCola?: string;
  // Composição da cobrança (opcional)
  itensCobranca?: ItemCobranca[];
  // Contexto de acordo: somente para exibição no recibo do pagador
  contextoAcordo?: ContextoBoletoAcordoPdf;
  origemDivida?: OrigemDividaDocumento;
  /** Ausente: CNAB legado. Presente: somente códigos oficiais da mesma emissão BTG. */
  pagamentoBancario?: {
    origem: "btg_api";
    codigoBarras: string;
    linhaDigitavel: string;
  };
}

// ─── Cálculos FEBRABAN ────────────────────────────────────────────────────────

function modulo10(numero: string): string {
  let soma = 0;
  let mult = 2;
  for (let i = numero.length - 1; i >= 0; i--) {
    let res = parseInt(numero[i]) * mult;
    if (res > 9) res = Math.floor(res / 10) + (res % 10);
    soma += res;
    mult = mult === 2 ? 1 : 2;
  }
  const resto = soma % 10;
  return resto === 0 ? "0" : String(10 - resto);
}

function modulo11CodigoBarras(numero: string): string {
  const pesos = [2, 3, 4, 5, 6, 7, 8, 9];
  let soma = 0;
  let idx = 0;
  for (let i = numero.length - 1; i >= 0; i--) {
    soma += parseInt(numero[i]) * pesos[idx % pesos.length];
    idx++;
  }
  const resto = soma % 11;
  if (resto === 0 || resto === 1) return "1";
  return String(11 - resto);
}

function fatorVencimento(data: Date): string {
  // Usar UTC puro para evitar problemas de fuso horário
  // Normalizar a data para meia-noite UTC
  const dataUTC = Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), data.getUTCDate());
  const BASE1_UTC = Date.UTC(1997, 9, 7);  // 07/10/1997 UTC
  const BASE2_UTC = Date.UTC(2025, 1, 22); // 22/02/2025 UTC
  const LIMITE_BASE1 = 9999;
  const FATOR_INICIO_BASE2 = 1000;

  const diff1 = Math.floor((dataUTC - BASE1_UTC) / (1000 * 60 * 60 * 24));
  if (diff1 <= 0) return "0000";
  if (diff1 <= LIMITE_BASE1) return String(diff1).padStart(4, "0");

  const diff2 = Math.floor((dataUTC - BASE2_UTC) / (1000 * 60 * 60 * 24));
  const fator2 = FATOR_INICIO_BASE2 + diff2;
  if (fator2 > 9999) return "0000";
  return String(fator2).padStart(4, "0");
}

function formatarValorCentavos(centavos: number): string {
  return String(centavos).padStart(10, "0");
}

/**
 * Mantém o payload EMV do Pix íntegro e usa quebras apenas como recurso visual
 * para o PDF. Espaços fazem parte de campos EMV e jamais podem ser removidos.
 */
export function formatarPixCopiaColaParaExibicao(payload: string, caracteresPorLinha = 32): string {
  const codigo = payload.replace(/\r?\n/g, "").trim();
  if (!codigo) return "";

  const linhas: string[] = [];
  for (let inicio = 0; inicio < codigo.length; inicio += caracteresPorLinha) {
    linhas.push(codigo.slice(inicio, inicio + caracteresPorLinha));
  }
  return linhas.join("\n");
}

export function calcularCodigoBarras(d: DadosBoleto): string {
  const banco = d.banco.padStart(3, "0");
  const moeda = "9";
  const fator = fatorVencimento(d.dataVencimento);
  const valor = formatarValorCentavos(d.valor);

  const carteira = d.carteira.padStart(1, "0");
  // slice(-10) garante que nossoNumero longo (ex: 19 chars) seja truncado para os últimos 10 dígitos
  const nossoNum = d.nossoNumero.replace(/\D/g, "").slice(-10).padStart(10, "0");
  const agencia = d.agencia.replace(/\D/g, "").padStart(4, "0");
  const conta = d.conta.replace(/\D/g, "").padStart(6, "0");
  const campoLivre = `${carteira}${nossoNum}${agencia}${conta}0000`;

  const semDV = `${banco}${moeda}${fator}${valor}${campoLivre}`;
  const dv = modulo11CodigoBarras(semDV);

  return `${banco}${moeda}${dv}${fator}${valor}${campoLivre}`;
}

export function calcularLinhaDigitavel(codigoBarras: string): string {
  const banco = codigoBarras.substring(0, 3);
  const moeda = codigoBarras.substring(3, 4);
  const dvGeral = codigoBarras.substring(4, 5);
  const fator = codigoBarras.substring(5, 9);
  const valor = codigoBarras.substring(9, 19);
  const campoLivre = codigoBarras.substring(19, 44);

  const campo1Base = `${banco}${moeda}${campoLivre.substring(0, 5)}`;
  const campo1 = `${campo1Base}${modulo10(campo1Base)}`;

  const campo2Base = campoLivre.substring(5, 15);
  const campo2 = `${campo2Base}${modulo10(campo2Base)}`;

  const campo3Base = campoLivre.substring(15, 25);
  const campo3 = `${campo3Base}${modulo10(campo3Base)}`;

  const campo4 = dvGeral;
  const campo5 = `${fator}${valor}`;

  return `${campo1} ${campo2} ${campo3} ${campo4} ${campo5}`;
}

export function formatarLinhaDigitavel(linha: string): string {
  const s = linha.replace(/\s/g, "");
  if (s.length !== 47) return linha;
  return `${s.substring(0, 5)}.${s.substring(5, 10)} ${s.substring(10, 15)}.${s.substring(15, 21)} ${s.substring(21, 26)}.${s.substring(26, 32)} ${s.substring(32, 33)} ${s.substring(33, 47)}`;
}

// ─── Código de barras I25 ─────────────────────────────────────────────────────

function gerarBarrasI25(codigo: string): Array<{ largura: number; tipo: "barra" | "espaco" }> {
  const tabela: Record<string, string> = {
    "0": "00110", "1": "10001", "2": "01001", "3": "11000",
    "4": "00101", "5": "10100", "6": "01100", "7": "00011",
    "8": "10010", "9": "01010",
  };

  const barras: Array<{ largura: number; tipo: "barra" | "espaco" }> = [];

  barras.push({ largura: 1, tipo: "barra" });
  barras.push({ largura: 1, tipo: "espaco" });
  barras.push({ largura: 1, tipo: "barra" });
  barras.push({ largura: 1, tipo: "espaco" });

  for (let i = 0; i < codigo.length; i += 2) {
    const d1 = tabela[codigo[i]];
    const d2 = tabela[codigo[i + 1]];
    for (let j = 0; j < 5; j++) {
      barras.push({ largura: d1[j] === "1" ? 3 : 1, tipo: "barra" });
      barras.push({ largura: d2[j] === "1" ? 3 : 1, tipo: "espaco" });
    }
  }

  barras.push({ largura: 3, tipo: "barra" });
  barras.push({ largura: 1, tipo: "espaco" });
  barras.push({ largura: 1, tipo: "barra" });

  return barras;
}

// ─── Formatadores ─────────────────────────────────────────────────────────────

export function formatarData(data: Date): string {
  const d = String(data.getDate()).padStart(2, "0");
  const m = String(data.getMonth() + 1).padStart(2, "0");
  const a = data.getFullYear();
  return `${d}/${m}/${a}`;
}

export function formatarValorReais(centavos: number): string {
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(centavos / 100);
}

export function formatarValorReaisMoeda(centavos: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(centavos / 100);
}

export function formatarCNPJ(cnpj: string): string {
  const n = cnpj.replace(/\D/g, "");
  if (n.length === 14) {
    return `${n.substring(0, 2)}.${n.substring(2, 5)}.${n.substring(5, 8)}/${n.substring(8, 12)}-${n.substring(12, 14)}`;
  }
  if (n.length === 11) {
    return `${n.substring(0, 3)}.${n.substring(3, 6)}.${n.substring(6, 9)}-${n.substring(9, 11)}`;
  }
  return cnpj;
}

// ─── Gerador de PDF ───────────────────────────────────────────────────────────

export async function gerarBoletoPDF(dados: DadosBoleto): Promise<Buffer> {
  const modoApi = dados.pagamentoBancario !== undefined;
  if (modoApi && dados.pagamentoBancario?.origem !== "btg_api") {
    throw new BtgBoletoBancarioError("A origem do pagamento bancário deve ser btg_api; não há fallback CNAB.");
  }
  const bancarios = modoApi ? validarDadosBancariosBtg({
    codigoBarras: dados.pagamentoBancario!.codigoBarras,
    linhaDigitavel: dados.pagamentoBancario!.linhaDigitavel,
    valorCentavos: dados.valor,
    vencimento: dados.dataVencimento,
    banco: dados.banco,
  }) : undefined;
  if (modoApi) {
    for (const [label, valor] of [["Nosso número", dados.nossoNumero], ["Agência", dados.agencia], ["Conta", dados.conta]]) {
      if (typeof valor !== "string" || !valor.trim()) {
        throw new BtgBoletoBancarioError(`${label} oficial é obrigatório no PDF BTG; não pode ser inventado.`);
      }
    }
    if (!(dados.dataEmissao instanceof Date) || !Number.isFinite(dados.dataEmissao.getTime())) {
      throw new BtgBoletoBancarioError("A data de emissão do boleto BTG é inválida.");
    }
  }
  // O modo API nunca chama os geradores CNAB nem cria Pix substituto.
  const codigoBarras = bancarios ? bancarios.codigoBarras : calcularCodigoBarras(dados);
  const linhaDigitavel = bancarios ? bancarios.linhaDigitavel : calcularLinhaDigitavel(codigoBarras);
  const linhaFormatada = formatarLinhaDigitavel(linhaDigitavel);
  const payloadPix = modoApi && dados.pixCopiaCola !== undefined ? validarPixBtg(dados.pixCopiaCola) : dados.pixCopiaCola;
  const formatarDataDocumento = modoApi
    ? (data: Date) => `${String(data.getUTCDate()).padStart(2, "0")}/${String(data.getUTCMonth() + 1).padStart(2, "0")}/${data.getUTCFullYear()}`
    : formatarData;
  const formatarPixDocumento = modoApi
    ? (payload: string, caracteresPorLinha = 32) => {
      const linhas: string[] = [];
      for (let inicio = 0; inicio < payload.length; inicio += caracteresPorLinha) linhas.push(payload.slice(inicio, inicio + caracteresPorLinha));
      return linhas.join("\n");
    }
    : formatarPixCopiaColaParaExibicao;

  // Gerar QR Code Pix como PNG buffer (se houver pixCopiaCola)
  let qrCodeBuffer: Buffer | null = null;
  if (payloadPix) {
    qrCodeBuffer = await QRCode.toBuffer(payloadPix, {
      errorCorrectionLevel: "M",
      type: "png",
      margin: 1,
      width: 150,
      color: { dark: "#000000", light: "#ffffff" },
    }) as Buffer;
  }

  const nossoNumFormatado = modoApi ? dados.nossoNumero : `${dados.carteira}/${dados.nossoNumero}`;
  const agenciaCodigo = modoApi
    ? `${dados.agencia}${dados.digitoAgencia ? `-${dados.digitoAgencia}` : ""} / ${dados.conta}${dados.digitoConta ? `-${dados.digitoConta}` : ""}`
    : `${dados.agencia} / ${dados.conta}-${dados.digitoConta}`;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 0,
      info: {
        Title: `Boleto - ${dados.nomeSacado}`,
        Author: dados.nomeBeneficiario,
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // ── Constantes de layout ──
    const PAGE_W = 595.28;
    const PAGE_H = 841.89;
    const ML = 30;
    const MR = PAGE_W - 30;
    const W = MR - ML;
    const MARGEM_INF = 30;

    const PRETO = "#000000";
    const CINZA_LABEL = "#666666";
    const CINZA_BORDA = "#aaaaaa";
    const CINZA_FUNDO = "#f5f5f5";
    const AZUL_BTG = "#003087";
    const FONTE = "Helvetica";
    const FONTE_BOLD = "Helvetica-Bold";

    // ── Helpers ──
    const hLine = (y: number, x1 = ML, x2 = MR, cor = CINZA_BORDA, lw = 0.4) => {
      doc.moveTo(x1, y).lineTo(x2, y).strokeColor(cor).lineWidth(lw).stroke();
    };

    const vLine = (x: number, y1: number, y2: number, cor = CINZA_BORDA) => {
      doc.moveTo(x, y1).lineTo(x, y2).strokeColor(cor).lineWidth(0.4).stroke();
    };

    const cell = (
      x: number, y: number, w: number, h: number,
      label: string, valor: string,
      opts?: { bold?: boolean; fontSize?: number; align?: "left" | "right" | "center"; labelSize?: number }
    ) => {
      const fz = opts?.fontSize ?? 8;
      const lz = opts?.labelSize ?? 6;
      const align = opts?.align ?? "left";
      doc.font(FONTE).fontSize(lz).fillColor(CINZA_LABEL)
        .text(label, x + 3, y + 2, { width: w - 6, lineBreak: false });
      doc.font(opts?.bold ? FONTE_BOLD : FONTE)
        .fontSize(fz).fillColor(PRETO);
      // Nosso número/API e agência/conta oficiais não podem ser truncados.
      const tamanho = modoApi ? Math.min(fz, fz * (w - 6) / Math.max(doc.widthOfString(valor), 1)) : fz;
      doc.fontSize(tamanho)
        .text(valor, x + 3, y + h - fz - 4, { width: w - 6, align, lineBreak: false });
    };

    // Logo BTG Pactual
    const logoPath = path.join(process.cwd(), "client/public/btg-logo.png");
    const logoExists = fs.existsSync(logoPath);

    // Logo Gomes & Silva
    const logoGSPath = path.join(process.cwd(), "client/public/logo-gs.png");
    const logoGSExists = fs.existsSync(logoGSPath);

    /**
     * Cabeçalho BTG: [logo] | |208-1| | linha digitável
     */
    const desenharCabecalhoFicha = (y: number): number => {
      const H = 36;
      const xSep1 = ML + 100;
      const xSep2 = xSep1 + 46;

      hLine(y);

      if (logoExists) {
        doc.image(logoPath, ML + 4, y + 5, { height: 26, fit: [92, 26] });
      } else {
        doc.font(FONTE_BOLD).fontSize(12).fillColor(AZUL_BTG)
          .text("btg pactual", ML + 4, y + 12, { width: 92, lineBreak: false });
        doc.font(FONTE).fontSize(7).fillColor(AZUL_BTG)
          .text("empresas", ML + 4, y + 24, { width: 92, lineBreak: false });
      }

      vLine(xSep1, y, y + H);

      doc.font(FONTE_BOLD).fontSize(13).fillColor(PRETO)
        .text(`|${dados.banco}-1|`, xSep1 + 2, y + 11, { width: 44, align: "center", lineBreak: false });

      vLine(xSep2, y, y + H);

      doc.font(FONTE_BOLD).fontSize(9.5).fillColor(PRETO)
        .text(linhaFormatada, xSep2 + 6, y + 13, { width: MR - xSep2 - 8, align: "right", lineBreak: false });

      hLine(y + H);
      return y + H;
    };

    // ════════════════════════════════════════════════════════════
    // RECIBO DO PAGADOR — Cabeçalho com logo + título
    // ════════════════════════════════════════════════════════════
    let y = 18;

    // Logo Gomes & Silva (canto esquerdo) + título "Recibo do Pagador" (canto direito)
    if (logoGSExists) {
      doc.image(logoGSPath, ML, y, { height: 28, fit: [120, 28] });
    } else {
      doc.font(FONTE_BOLD).fontSize(11).fillColor(PRETO)
        .text("GOMES & SILVA", ML, y + 6, { width: 160, lineBreak: false });
      doc.font(FONTE).fontSize(7).fillColor(CINZA_LABEL)
        .text("Sociedade de Advogados", ML, y + 18, { width: 160, lineBreak: false });
    }

    doc.font(FONTE_BOLD).fontSize(10).fillColor(PRETO)
      .text("Recibo do Pagador", ML, y + 8, { width: W, align: "right", lineBreak: false });

    y += 36;
    hLine(y, ML, MR, CINZA_BORDA, 0.8);
    y += 8;

    // ── Bloco Beneficiário | Pagador ──
    const HALF = W / 2 - 5;
    const xRight = ML + HALF + 10;

    // Coluna esquerda: Beneficiário
    doc.font(FONTE).fontSize(6).fillColor(CINZA_LABEL).text("Beneficiário", ML, y);
    y += 9;
    doc.font(FONTE_BOLD).fontSize(8).fillColor(PRETO)
      .text(dados.nomeBeneficiario, ML, y, { width: HALF, lineBreak: false });
    y += 11;
    doc.font(FONTE).fontSize(7).fillColor(CINZA_LABEL)
      .text(`CNPJ/CPF: ${formatarCNPJ(dados.cnpjBeneficiario)}`, ML, y, { width: HALF, lineBreak: false });
    y += 10;
    doc.font(FONTE).fontSize(7).fillColor(CINZA_LABEL)
      .text("Endereço", ML, y, { width: HALF, lineBreak: false });
    y += 9;
    doc.font(FONTE).fontSize(7).fillColor(PRETO)
      .text(dados.enderecoBeneficiario, ML, y, { width: HALF });

    // Coluna direita: Pagador (usando posição Y salva antes do bloco)
    const yBlocoInicio = y - 39;
    doc.font(FONTE).fontSize(6).fillColor(CINZA_LABEL).text("Pagador", xRight, yBlocoInicio);
    doc.font(FONTE_BOLD).fontSize(8).fillColor(PRETO)
      .text(dados.nomeSacado, xRight, yBlocoInicio + 9, { width: HALF, lineBreak: false });
    doc.font(FONTE).fontSize(7).fillColor(CINZA_LABEL)
      .text(`CNPJ/CPF: ${formatarCNPJ(dados.cpfCnpjSacado)}`, xRight, yBlocoInicio + 20, { width: HALF, lineBreak: false });
    doc.font(FONTE).fontSize(7).fillColor(CINZA_LABEL)
      .text("Endereço", xRight, yBlocoInicio + 30, { width: HALF, lineBreak: false });
    doc.font(FONTE).fontSize(7).fillColor(PRETO)
      .text(dados.enderecoSacado, xRight, yBlocoInicio + 39, { width: HALF });
    if (dados.cidadeSacado) {
      doc.font(FONTE).fontSize(7).fillColor(PRETO)
        .text(`${dados.cidadeSacado}${dados.ufSacado ? "/" + dados.ufSacado : ""}${dados.cepSacado ? " CEP: " + dados.cepSacado : ""}`,
          xRight, yBlocoInicio + 49, { width: HALF, lineBreak: false });
    }

    // Linha separadora vertical entre as duas colunas
    const yBlocoFim = y + 16;
    vLine(ML + HALF + 5, yBlocoInicio - 2, yBlocoFim, CINZA_BORDA);

    y = yBlocoFim + 6;
    hLine(y, ML, MR, CINZA_BORDA, 0.8);
    y += 8;

    const contextoAcordo = dados.contextoAcordo;
    const origemDivida = modoApi && !contextoAcordo ? dados.origemDivida : contextoAcordo ? (dados.origemDivida ?? montarOrigemDividaAcordo(
      (dados.itensCobranca ?? []).map((item, index) => ({ cobrancaId: index + 1, titulo: item.titulo, valorOriginal: item.valorOriginal, vencimento: item.vencimento })), [],
    )) : undefined;

    // ── Detalhes da fatura ──
    doc.font(FONTE_BOLD).fontSize(9).fillColor(PRETO)
      .text("Detalhes da fatura", ML, y, { lineBreak: false });

    // Vencimento + Valor em destaque (canto direito)
    const xVenc = MR - 280;
    doc.font(FONTE).fontSize(8).fillColor(CINZA_LABEL)
      .text("Vencimento:", xVenc, y, { lineBreak: false });
    doc.font(FONTE_BOLD).fontSize(11).fillColor(PRETO)
      .text(formatarDataDocumento(dados.dataVencimento), xVenc + 60, y - 1, { lineBreak: false });

    doc.font(FONTE).fontSize(8).fillColor(CINZA_LABEL)
      .text("Valor:", xVenc + 150, y, { lineBreak: false });
    doc.font(FONTE_BOLD).fontSize(11).fillColor(PRETO)
      .text(`R$ ${formatarValorReais(dados.valor)}`, xVenc + 175, y - 1, { lineBreak: false });

    y += 16;

    // Credor do título
    if (dados.credorTitulo) {
      doc.font(FONTE).fontSize(7).fillColor(CINZA_LABEL)
        .text("Credor do Título:", ML, y, { lineBreak: false });
      doc.font(FONTE).fontSize(7.5).fillColor(PRETO)
        .text(dados.credorTitulo, ML + 72, y, { lineBreak: false });
      y += 11;
    }

    // Nosso número
    doc.font(FONTE).fontSize(7).fillColor(CINZA_LABEL)
      .text("Nosso Número:", ML, y, { lineBreak: false });
    doc.font(FONTE).fontSize(7.5).fillColor(PRETO)
      .text(dados.nossoNumero, ML + 66, y, { lineBreak: false });
    y += 14;

    hLine(y, ML, MR, CINZA_BORDA, 0.5);
    y += 6;

    if (contextoAcordo) {
      const H_RESUMO = 42;
      const W_CARD = (W - 12) / 3;
      const cards = [
        { label: "Base dos títulos na formalização", valor: origemDivida?.totalFechamento ?? null },
        { label: "Total negociado no acordo", valor: contextoAcordo.totalNegociado },
        { label: "Saldo após este pagamento", valor: contextoAcordo.saldoAposEstePagamento },
      ];
      const linhaComposicao = textoComposicaoAcordo({
        baseTitulos: origemDivida?.totalFechamento ?? null,
        totalNegociado: contextoAcordo.totalNegociado,
        composicao: contextoAcordo.composicao,
      });

      if (y + H_RESUMO + 28 + (linhaComposicao ? 11 : 0) > PAGE_H - MARGEM_INF) {
        doc.addPage();
        y = 18;
      }

      doc.font(FONTE_BOLD).fontSize(8).fillColor(PRETO)
        .text("Resumo do acordo", ML, y, { lineBreak: false });
      y += 12;
      cards.forEach((card, index) => {
        const x = ML + index * (W_CARD + 6);
        doc.roundedRect(x, y, W_CARD, H_RESUMO, 3).fillColor("#F7F9FC").fill();
        doc.roundedRect(x, y, W_CARD, H_RESUMO, 3).strokeColor("#C8D2E0").lineWidth(0.5).stroke();
        doc.font(FONTE).fontSize(6.2).fillColor(CINZA_LABEL)
          .text(card.label, x + 5, y + 6, { width: W_CARD - 10, lineBreak: false });
        doc.font(FONTE_BOLD).fontSize(10).fillColor(PRETO)
          .text(card.valor == null ? "Não disponível" : `R$ ${formatarValorReais(card.valor)}`, x + 5, y + 23, { width: W_CARD - 10, align: "right", lineBreak: false });
      });
      y += H_RESUMO + 10;
      if (linhaComposicao) {
        doc.font(FONTE).fontSize(6.8).fillColor(CINZA_LABEL)
          .text(linhaComposicao, ML, y - 4, { width: W, lineBreak: false, ellipsis: true });
        y += 9;
      }
      // O plano completo permanece no demonstrativo separado, não no boleto.
    }
    if (modoApi && !contextoAcordo) {
      doc.font(FONTE).fontSize(7).fillColor(CINZA_LABEL)
        .text("Resumo do acordo indisponível: contexto original não foi preservado nesta emissão.", ML, y, { width: W, lineBreak: false });
      y += 18;
    }

    // ── Composição da cobrança ──
    // Constantes de layout da tabela
    const COL_TITULO = 80;
    const COL_VENC = 58;
    const COL_NUM = 50;
    const COL_TOTAL = 52;
    const xTituloCol = ML;
    const xVencCol = xTituloCol + COL_TITULO;
    const xNum1 = xVencCol + COL_VENC;
    const xNum2 = xNum1 + COL_NUM;
    const xNum3 = xNum2 + COL_NUM;
    const xNum4 = xNum3 + COL_NUM;
    const xNum5 = xNum4 + COL_NUM;
    const xNum6 = xNum5 + COL_NUM;
    const xNum7 = xNum6 + COL_NUM;
    const xTotalCol = xNum7 + COL_NUM;
    const TABLE_H = 14;
    const TABLE_FONT = 6.5;
    // Medidas iguais às usadas no desenho: ficha/Pix ficam juntos somente no final.
    const fichaAcordo = Boolean(contextoAcordo || modoApi);
    doc.font(FONTE).fontSize(7.5);
    const linhasInstrucoes = fichaAcordo ? dados.instrucoes.flatMap(instr =>
      quebrarTextoOrigemEmLinhas(instr, W * 0.65 - 10, texto => doc.widthOfString(texto))) : [];
    const alturaInstrucoes = fichaAcordo ? Math.max(80, 20 + linhasInstrucoes.length * 11) : 80;
    const pixAlturaTexto = payloadPix ? doc.font("Courier").fontSize(5.8)
      .heightOfString(formatarPixDocumento(payloadPix, 28), { width: W * 0.45 - 90, lineGap: 1 }) + 20 : 0;
    const FICHA_H_ESTIMADA = fichaAcordo ? [14, 36, 22, 26, 22, 22, alturaInstrucoes, 38, 18, 8,
      qrCodeBuffer ? Math.max(72, pixAlturaTexto) + 8 : 52, 12].reduce((s, h) => s + h, 0) : 320;
    if (fichaAcordo && 10 + FICHA_H_ESTIMADA > PAGE_H - MARGEM_INF - 18) {
      throw new Error("A ficha bancária completa excede uma página A4. Revise as instruções ou o conteúdo documental sem alterar os dados de pagamento.");
    }

    const colsVert = [xVencCol, xNum1, xNum2, xNum3, xNum4, xNum5, xNum6, xNum7, xTotalCol];
    const headers = ["Título", "Vencimento", "Vl. Orig.", "C. Monetária", "Multa", "Juros", "Honorário", "Vl. Desp.", "Desconto", "Total"];
    const headerXs = [xTituloCol, xVencCol, xNum1, xNum2, xNum3, xNum4, xNum5, xNum6, xNum7, xTotalCol];
    const headerWidths = [COL_TITULO, COL_VENC, COL_NUM, COL_NUM, COL_NUM, COL_NUM, COL_NUM, COL_NUM, COL_NUM, COL_TOTAL];
    const tituloComposicao = contextoAcordo
      ? "Origem da dívida na formalização do acordo"
      : "Composição da cobrança";
    const avisoComposicao = contextoAcordo
      ? "Esta composição explica a origem do acordo e não altera o valor deste boleto."
      : undefined;

    /** Desenha o cabeçalho da tabela de composição na posição y atual e retorna o novo y */
    const desenharCabecalhoTabela = (yT: number): number => {
      doc.font(FONTE_BOLD).fontSize(8).fillColor(PRETO)
        .text(tituloComposicao, ML, yT);
      yT += 12;
      if (avisoComposicao) {
        doc.font(FONTE).fontSize(6.5).fillColor(CINZA_LABEL)
          .text(avisoComposicao, ML, yT, { width: W, lineBreak: false });
        yT += 10;
      }
      doc.rect(ML, yT, W, TABLE_H).fillColor(CINZA_FUNDO).fill();
      hLine(yT, ML, MR, CINZA_BORDA, 0.5);
      hLine(yT + TABLE_H, ML, MR, CINZA_BORDA, 0.5);
      headers.forEach((h, i) => {
        const isNum = i >= 2;
        doc.font(FONTE_BOLD).fontSize(TABLE_FONT).fillColor(PRETO)
          .text(h, headerXs[i] + 2, yT + 4, { width: headerWidths[i] - 4, align: isNum ? "right" : "left", lineBreak: false });
      });
      colsVert.forEach(x => vLine(x, yT, yT + TABLE_H, CINZA_BORDA));
      return yT + TABLE_H;
    };

    /** Renderiza uma linha de dados da tabela na posição rowY */
    const desenharLinhaTabela = (item: ItemCobranca, rowY: number, zebraIdx: number) => {
      if (zebraIdx % 2 === 1) {
        doc.rect(ML, rowY, W, TABLE_H).fillColor("#fafafa").fill();
      }
      hLine(rowY + TABLE_H, ML, MR, CINZA_BORDA, 0.3);
      colsVert.forEach(x => vLine(x, rowY, rowY + TABLE_H, CINZA_BORDA));
      const textY = rowY + 4;
      const fmtNum = (v?: number) => v !== undefined ? formatarValorReais(v) : "0,00";
      doc.font(FONTE).fontSize(TABLE_FONT).fillColor(PRETO)
        .text(item.titulo, xTituloCol + 2, textY, { width: COL_TITULO - 4, lineBreak: false });
      doc.font(FONTE).fontSize(TABLE_FONT).fillColor(PRETO)
        .text(formatarDataDocumento(item.vencimento), xVencCol + 2, textY, { width: COL_VENC - 4, lineBreak: false });
      doc.font(FONTE).fontSize(TABLE_FONT).fillColor(PRETO)
        .text(fmtNum(item.valorOriginal), xNum1 + 2, textY, { width: COL_NUM - 4, align: "right", lineBreak: false });
      doc.font(FONTE).fontSize(TABLE_FONT).fillColor(PRETO)
        .text(fmtNum(item.correcao), xNum2 + 2, textY, { width: COL_NUM - 4, align: "right", lineBreak: false });
      doc.font(FONTE).fontSize(TABLE_FONT).fillColor(PRETO)
        .text(fmtNum(item.multa), xNum3 + 2, textY, { width: COL_NUM - 4, align: "right", lineBreak: false });
      doc.font(FONTE).fontSize(TABLE_FONT).fillColor(PRETO)
        .text(fmtNum(item.juros), xNum4 + 2, textY, { width: COL_NUM - 4, align: "right", lineBreak: false });
      doc.font(FONTE).fontSize(TABLE_FONT).fillColor(PRETO)
        .text(fmtNum(item.honorarios), xNum5 + 2, textY, { width: COL_NUM - 4, align: "right", lineBreak: false });
      doc.font(FONTE).fontSize(TABLE_FONT).fillColor(PRETO)
        .text("0,00", xNum6 + 2, textY, { width: COL_NUM - 4, align: "right", lineBreak: false });
      doc.font(FONTE).fontSize(TABLE_FONT).fillColor(PRETO)
        .text(fmtNum(item.desconto), xNum7 + 2, textY, { width: COL_NUM - 4, align: "right", lineBreak: false });
      doc.font(FONTE_BOLD).fontSize(TABLE_FONT).fillColor(PRETO)
        .text(fmtNum(item.total), xTotalCol + 2, textY, { width: COL_TOTAL - 4, align: "right", lineBreak: false });
    };

    if (origemDivida) {
      const fmtOrigem = (valor: number | null) => valor == null ? "Não disponível" : `R$ ${formatarValorReais(valor)}`;
      const periodo = origemDivida.primeiroVencimento && origemDivida.ultimoVencimento
        ? `${formatarDataDocumento(origemDivida.primeiroVencimento)} a ${formatarDataDocumento(origemDivida.ultimoVencimento)}` : "Não disponível";
      const linhasResumo = [
        `${origemDivida.quantidade} cobrança(s) incluída(s) · Vencimentos de origem: ${periodo}`,
        `Principal preservado: ${fmtOrigem(origemDivida.principal)} · Correção: ${fmtOrigem(origemDivida.correcao)}`,
        `Multa: ${fmtOrigem(origemDivida.multa)} · Juros: ${fmtOrigem(origemDivida.juros)} · Honorários: ${fmtOrigem(origemDivida.honorarios)}`,
        `Base dos títulos na formalização: ${fmtOrigem(origemDivida.totalFechamento)} · ${contextoAcordo?.composicao
          ? `Desconto concedido: ${fmtOrigem(contextoAcordo.composicao.descontoValor)}${(contextoAcordo.composicao.creditoAnteriorValor ?? 0) > 0
            ? ` · Já pago em acordo anterior: ${fmtOrigem(contextoAcordo.composicao.creditoAnteriorValor ?? 0)}` : ""}`
          : "Descontos: não discriminados no histórico."}`,
      ];
      const aviso = "A origem explica o acordo e não altera o valor deste boleto. Dívidas e parcelas completas no Demonstrativo completo do acordo.";
      const observacao = [...origemDivida.avisos, "Encargos exibidos de forma agregada, sem rateio por dívida."].join(" ");
      const novaPaginaOrigem = () => {
        doc.addPage();
        y = 18;
      };
      const colunas = [
        { x: ML, w: W - 180, titulo: "Cobrança de origem", align: "left" as const },
        { x: MR - 180, w: 80, titulo: "Vencimento", align: "center" as const },
        { x: MR - 100, w: 100, titulo: "Principal preservado", align: "right" as const },
      ];
      const cabecalhoOrigem = (continuacao: boolean) => {
        doc.font(FONTE_BOLD).fontSize(8).fillColor(PRETO)
          .text(`Origem da dívida na formalização do acordo${continuacao ? " (continuação)" : ""}`, ML, y, { lineBreak: false });
        y += 16;
        doc.rect(ML, y, W, 18).fillColor(CINZA_FUNDO).fill();
        colunas.forEach(c => doc.font(FONTE_BOLD).fontSize(7).fillColor(PRETO).text(c.titulo, c.x + 4, y + 5, { width: c.w - 8, align: c.align, lineBreak: false }));
        y += 18;
      };
      doc.font(FONTE).fontSize(7);
      const paginasOrigem = paginarOrigemBoleto(origemDivida.itens, texto => doc.widthOfString(texto), {
        larguraDescricao: W - 190,
        alturaPrimeiraPagina: PAGE_H - MARGEM_INF - y - 34,
        alturaPaginasSeguintes: PAGE_H - MARGEM_INF - 18 - 34,
      });
      paginasOrigem.forEach((pagina, indicePagina) => {
        if (pagina.novaPagina) novaPaginaOrigem();
        cabecalhoOrigem(indicePagina > 0);
        pagina.trechos.forEach(({ item, indiceItem, linhas, altura, continuacao }) => {
          if (indiceItem % 2 === 1) doc.rect(ML, y, W, altura).fillColor("#FAFAFA").fill();
          hLine(y + altura);
          linhas.forEach((linha, indiceLinha) => doc.font(FONTE).fontSize(7).fillColor(PRETO)
            .text(linha, ML + 4, y + 5 + indiceLinha * 10, { width: W - 190, lineBreak: false }));
          doc.font(FONTE).fontSize(7).fillColor(PRETO);
          doc.text(item.vencimento ? formatarDataDocumento(item.vencimento) : "—", MR - 176, y + 5, { width: 72, align: "center", lineBreak: false });
          // Continuação não é outra dívida: o principal aparece só no primeiro trecho.
          doc.text(continuacao || item.principal == null ? "—" : fmtOrigem(item.principal), MR - 96, y + 5, { width: 92, align: "right", lineBreak: false });
          y += altura;
        });
      });
      if (!paginasOrigem.length) {
        if (y + 26 > PAGE_H - MARGEM_INF) novaPaginaOrigem();
        doc.font(FONTE_BOLD).fontSize(8).fillColor(PRETO)
          .text("Origem da dívida na formalização do acordo", ML, y, { lineBreak: false });
        y += 16;
      }
      // Quadro/avisos também têm fluxo explícito: uma observação maior que a
      // página não aciona paginação automática nem perde conteúdo após a ficha.
      doc.font(FONTE).fontSize(7);
      const linhasQuadro = [...linhasResumo.map(texto => ({ texto, cor: PRETO })),
        { texto: observacao, cor: CINZA_LABEL }, { texto: aviso, cor: AZUL_BTG }].flatMap(({ texto, cor }) => {
        const linhas = quebrarTextoOrigemEmLinhas(texto, W - 16, parte => doc.widthOfString(parte));
        return linhas.map((linha, indice) => ({ linha, cor, altura: 10 + (indice === linhas.length - 1 ? 3 : 0) }));
      });
      const alturaQuadro = 16 + linhasQuadro.reduce((soma, linha) => soma + linha.altura, 0);
      if (alturaQuadro <= PAGE_H - MARGEM_INF - 18 && y + alturaQuadro > PAGE_H - MARGEM_INF) novaPaginaOrigem();
      let inicioLinha = 0;
      while (inicioLinha < linhasQuadro.length) {
        if (y + 16 + linhasQuadro[inicioLinha].altura > PAGE_H - MARGEM_INF) novaPaginaOrigem();
        let alturaTrecho = 16;
        let fimLinha = inicioLinha;
        while (fimLinha < linhasQuadro.length && y + alturaTrecho + linhasQuadro[fimLinha].altura <= PAGE_H - MARGEM_INF) {
          alturaTrecho += linhasQuadro[fimLinha].altura;
          fimLinha++;
        }
        doc.roundedRect(ML, y, W, alturaTrecho, 3).fillColor("#F7F9FC").fill();
        doc.roundedRect(ML, y, W, alturaTrecho, 3).strokeColor("#C8D2E0").lineWidth(0.5).stroke();
        let textoY = y + 8;
        linhasQuadro.slice(inicioLinha, fimLinha).forEach(({ linha, cor, altura }) => {
          doc.font(FONTE).fontSize(7).fillColor(cor).text(linha, ML + 8, textoY, { width: W - 16, lineBreak: false });
          textoY += altura;
        });
        y += alturaTrecho;
        inicioLinha = fimLinha;
      }
      y += 8;
    } else {
    // Verificar se o cabeçalho da tabela + pelo menos 2 linhas cabem na página atual;
    // se não couber, adicionar nova página antes de começar a tabela
    if (y + (avisoComposicao ? 22 : 12) + TABLE_H * 3 > PAGE_H - MARGEM_INF) {
      doc.addPage();
      y = 18;
    }

    y = desenharCabecalhoTabela(y);

    // Iterar sobre todos os itens com quebra de página automática
    const itens = dados.itensCobranca || [];
    let zebraIdx = 0;

    for (const item of itens) {
      // Se a próxima linha não cabe na página atual → quebrar
      if (y + TABLE_H > PAGE_H - MARGEM_INF) {
        doc.addPage();
        y = 18;
        // Repetir cabeçalho da tabela na nova página (com "(continuação)")
        doc.font(FONTE_BOLD).fontSize(8).fillColor(PRETO)
          .text(`${tituloComposicao} (continuação)`, ML, y);
        y += 12;
        if (avisoComposicao) {
          doc.font(FONTE).fontSize(6.5).fillColor(CINZA_LABEL)
            .text(avisoComposicao, ML, y, { width: W, lineBreak: false });
          y += 10;
        }
        doc.rect(ML, y, W, TABLE_H).fillColor(CINZA_FUNDO).fill();
        hLine(y, ML, MR, CINZA_BORDA, 0.5);
        hLine(y + TABLE_H, ML, MR, CINZA_BORDA, 0.5);
        headers.forEach((h, i) => {
          const isNum = i >= 2;
          doc.font(FONTE_BOLD).fontSize(TABLE_FONT).fillColor(PRETO)
            .text(h, headerXs[i] + 2, y + 4, { width: headerWidths[i] - 4, align: isNum ? "right" : "left", lineBreak: false });
        });
        colsVert.forEach(x => vLine(x, y, y + TABLE_H, CINZA_BORDA));
        y += TABLE_H;
        zebraIdx = 0; // reiniciar zebra na nova página
      }
      desenharLinhaTabela(item, y, zebraIdx);
      y += TABLE_H;
      zebraIdx++;
    }

    // Linha de total da tabela
    // Se a linha de total + ficha de compensação não couberem, quebrar antes do total
    if (y + (TABLE_H + 2) + 10 + FICHA_H_ESTIMADA > PAGE_H - MARGEM_INF) {
      doc.addPage();
      y = 18;
    }
    doc.rect(ML, y, W, TABLE_H + 2).fillColor(CINZA_FUNDO).fill();
    hLine(y, ML, MR, CINZA_BORDA, 0.5);
    hLine(y + TABLE_H + 2, ML, MR, CINZA_BORDA, 0.8);
    colsVert.forEach(x => vLine(x, y, y + TABLE_H + 2, CINZA_BORDA));
    doc.font(FONTE_BOLD).fontSize(TABLE_FONT + 0.5).fillColor(PRETO)
      .text(contextoAcordo ? "SALDO DE ORIGEM" : "TOTAL", xTituloCol + 2, y + 4, { width: COL_TITULO - 4, lineBreak: false });
    doc.font(FONTE_BOLD).fontSize(TABLE_FONT + 0.5).fillColor(PRETO)
      .text(`R$ ${formatarValorReais(contextoAcordo?.valorOrigem ?? dados.valor)}`, xTotalCol + 2, y + 4, { width: COL_TOTAL - 4, align: "right", lineBreak: false });
    y += TABLE_H + 2;

    }
    if ((contextoAcordo || modoApi) && y + 10 + FICHA_H_ESTIMADA > PAGE_H - MARGEM_INF) {
      doc.addPage();
      y = 18;
    }
    y += 10;

    // ── Linha de corte entre recibo e ficha ──
    doc.moveTo(ML, y).lineTo(MR, y).dash(3, { space: 3 }).strokeColor(CINZA_BORDA).lineWidth(0.5).stroke();
    doc.undash();
    doc.font(FONTE).fontSize(6).fillColor(CINZA_LABEL)
      .text("Corte na linha pontilhada", MR - 115, y + 2, { width: 115, align: "right", lineBreak: false });
    y += 14;

    // ════════════════════════════════════════════════════════════
    // FICHA DE COMPENSAÇÃO
    // ════════════════════════════════════════════════════════════

    y = desenharCabecalhoFicha(y);

    const ROW_H = 22;

    // ── FC Linha 1: Local de pagamento | Vencimento ──
    {
      const yR = y;
      const wL = W * 0.72;
      cell(ML, y, wL, ROW_H, "Local de pagamento", dados.localPagamento);
      cell(ML + wL, y, W - wL, ROW_H, "Vencimento",
        formatarDataDocumento(dados.dataVencimento), { bold: true, fontSize: 10, align: "right" });
      y += ROW_H;
      hLine(y);
      vLine(ML + wL, yR, y);
    }

    // ── FC Linha 2: Beneficiário | Agência/Código Beneficiário ──
    {
      const yR = y;
      const wL = W * 0.72;
      cell(ML, y, wL, ROW_H + 4, "Beneficiário",
        `${dados.nomeBeneficiario} — CNPJ: ${formatarCNPJ(dados.cnpjBeneficiario)} — ${dados.enderecoBeneficiario}`);
      cell(ML + wL, y, W - wL, ROW_H + 4, "Agência/Código Beneficiário",
        agenciaCodigo, { align: "right" });
      y += ROW_H + 4;
      hLine(y);
      vLine(ML + wL, yR, y);
    }

    // ── FC Linha 3: Data doc. | Nº doc. | Espécie | Aceite | Data proc. | Nosso número ──
    {
      const yR = y;
      const wD1 = W * 0.14;
      const wD2 = W * 0.16;
      const wD3 = W * 0.10;
      const wD4 = W * 0.08;
      const wD5 = W * 0.16;
      const wD6 = MR - (ML + wD1 + wD2 + wD3 + wD4 + wD5);

      cell(ML, y, wD1, ROW_H, "Data do documento", formatarDataDocumento(dados.dataEmissao));
      cell(ML + wD1, y, wD2, ROW_H, "No. do documento", dados.seuNumero);
      cell(ML + wD1 + wD2, y, wD3, ROW_H, "Espécie doc.", dados.especieDocumento);
      cell(ML + wD1 + wD2 + wD3, y, wD4, ROW_H, "Aceite", dados.aceite);
      cell(ML + wD1 + wD2 + wD3 + wD4, y, wD5, ROW_H, "Data Processamento", formatarDataDocumento(dados.dataEmissao));
      cell(ML + wD1 + wD2 + wD3 + wD4 + wD5, y, wD6, ROW_H,
        "Nosso Número", nossoNumFormatado, { bold: true, align: "right" });

      y += ROW_H;
      hLine(y);
      let xv = ML;
      for (const w of [wD1, wD2, wD3, wD4, wD5]) { xv += w; vLine(xv, yR, y); }
    }

    // ── FC Linha 4: Uso do banco | Carteira | Espécie | Quantidade | (x) Valor | (=) Valor doc. ──
    {
      const yR = y;
      const wU1 = W * 0.14;
      const wU2 = W * 0.10;
      const wU3 = W * 0.10;
      const wU4 = W * 0.14;
      const wU5 = W * 0.14;
      const wU6 = MR - (ML + wU1 + wU2 + wU3 + wU4 + wU5);

      cell(ML, y, wU1, ROW_H, "Uso do Banco", "");
      cell(ML + wU1, y, wU2, ROW_H, "Carteira", modoApi ? dados.carteira : dados.carteira.padStart(3, "0"));
      cell(ML + wU1 + wU2, y, wU3, ROW_H, "Moeda", "R$");
      cell(ML + wU1 + wU2 + wU3, y, wU4, ROW_H, "Quantidade", "");
      cell(ML + wU1 + wU2 + wU3 + wU4, y, wU5, ROW_H, "Valor", "");
      cell(ML + wU1 + wU2 + wU3 + wU4 + wU5, y, wU6, ROW_H,
        "(=) Valor do Documento", formatarValorReais(dados.valor), { bold: true, align: "right" });

      y += ROW_H;
      hLine(y);
      let xu = ML;
      for (const w of [wU1, wU2, wU3, wU4, wU5]) { xu += w; vLine(xu, yR, y); }
    }

    // ── FC Linha 5: Instruções (esquerda) | Descontos/Multas (direita) ──
    {
      const yInstr = y;
      const wInstr = W * 0.65;
      const xVal = ML + wInstr;
      const wVal = MR - xVal;
      const INSTR_H = alturaInstrucoes;
      const ROW_V = INSTR_H / 5;

      doc.font(FONTE).fontSize(6).fillColor(CINZA_LABEL)
        .text("Instruções (Texto de responsabilidade do beneficiário)", ML + 3, y + 3, { width: wInstr - 6 });

      (fichaAcordo ? linhasInstrucoes : dados.instrucoes).forEach((instr, idx) => {
        doc.font(FONTE).fontSize(7.5).fillColor(PRETO)
          .text(instr, ML + 5, y + 13 + idx * 11, { width: wInstr - 10, ...(fichaAcordo ? { lineBreak: false } : {}) });
      });

      const valoresCampos = [
        "(-) Descontos/Abatimento",
        "(-) Outras Deduções",
        "(+) Mora/Multa",
        "(+) Outros Acréscimos",
        "(=) Valor Cobrado",
      ];
      valoresCampos.forEach((label, idx) => {
        const yv = y + idx * ROW_V;
        doc.font(FONTE).fontSize(6).fillColor(CINZA_LABEL)
          .text(label, xVal + 3, yv + 3, { width: wVal - 6 });
        if (idx < valoresCampos.length - 1) hLine(yv + ROW_V, xVal, MR);
      });

      y += INSTR_H;
      hLine(y);
      vLine(xVal, yInstr, y);
    }

    // ── FC Linha 6: Pagador ──
    {
      const ROW_PAG = 38;
      doc.font(FONTE).fontSize(6).fillColor(CINZA_LABEL).text("Pagador", ML + 3, y + 2);
      doc.font(FONTE_BOLD).fontSize(8).fillColor(PRETO)
        .text(dados.nomeSacado, ML + 3, y + 10, { width: W * 0.75, lineBreak: false });
      doc.font(FONTE).fontSize(7.5).fillColor(PRETO)
        .text(`${dados.enderecoSacado}`, ML + 3, y + 20, { width: W * 0.75, lineBreak: false });
      if (dados.cidadeSacado) {
        doc.font(FONTE).fontSize(7.5).fillColor(PRETO)
          .text(`${dados.cidadeSacado}/${dados.ufSacado}${dados.cepSacado ? " — CEP: " + dados.cepSacado : ""}`,
            ML + 3, y + 29, { width: W * 0.75, lineBreak: false });
      }
      doc.font(FONTE).fontSize(6).fillColor(CINZA_LABEL)
        .text("Beneficiário Final", MR - 110, y + 10, { width: 110, align: "right", lineBreak: false });
      y += ROW_PAG;
      hLine(y);
    }

    // ── FC Linha 7: Pagador/Avalista | Autenticação mecânica ──
    {
      doc.font(FONTE).fontSize(6).fillColor(CINZA_LABEL)
        .text("Pagador / Avalista", ML + 3, y + 4, { lineBreak: false });
      doc.font(FONTE).fontSize(6.5).fillColor(CINZA_LABEL)
        .text("Autenticação Mecânica — Ficha de Compensação", MR - 210, y + 4, { width: 210, align: "right", lineBreak: false });
      y += 18;
      hLine(y);
    }

    // ── Código de barras I25 ──
    y += 8;
    const barras = gerarBarrasI25(codigoBarras);
    const alturaBarras = 44;
    const larguraTotal = barras.reduce((acc, b) => acc + b.largura, 0);

    if (qrCodeBuffer) {
      const wBarras = W * 0.55;
      const escala = wBarras / larguraTotal;
      let xBar = ML;
      barras.forEach((b) => {
        if (b.tipo === "barra") {
          doc.rect(xBar, y, b.largura * escala, alturaBarras).fillColor(PRETO).fill();
        }
        xBar += b.largura * escala;
      });

      const PIX_VERDE = "#32BCAD";
      const xPix = ML + wBarras + 12;
      const wPix = MR - xPix;
      const QR_SIZE = alturaBarras + 28;

      doc.font(FONTE_BOLD).fontSize(8.5).fillColor(PIX_VERDE)
        .text("Pague com o PIX", xPix, y, { width: wPix - QR_SIZE - 6, lineBreak: false });

      const wPixInfo = wPix - QR_SIZE - 6;
      const pixInfoY = y + 12;
      const codigoPixExibicao = formatarPixDocumento(payloadPix!, 28);
      doc.font(FONTE).fontSize(5.8).fillColor(CINZA_LABEL)
        .text("PIX COPIA E COLA", xPix, pixInfoY, { width: wPixInfo, lineBreak: false });
      doc.font("Courier").fontSize(5.8).fillColor(PRETO)
        .text(codigoPixExibicao, xPix, pixInfoY + 8, {
          width: wPixInfo,
          lineBreak: false,
          lineGap: 1,
        });

      const xQR = MR - QR_SIZE;
      doc.rect(xQR - 2, y - 2, QR_SIZE + 4, QR_SIZE + 4)
        .strokeColor(PIX_VERDE).lineWidth(1).stroke();
      doc.image(qrCodeBuffer, xQR, y, { width: QR_SIZE, height: QR_SIZE });

      y += (contextoAcordo || modoApi ? Math.max(QR_SIZE, pixAlturaTexto) : QR_SIZE) + 8;
    } else {
      const escala = W / larguraTotal;
      let xBar = ML;
      barras.forEach((b) => {
        if (b.tipo === "barra") {
          doc.rect(xBar, y, b.largura * escala, alturaBarras).fillColor(PRETO).fill();
        }
        xBar += b.largura * escala;
      });
      y += alturaBarras + 8;
    }

    // ── Linha de corte final ──
    doc.moveTo(ML, y).lineTo(MR, y).dash(3, { space: 3 }).strokeColor(CINZA_BORDA).lineWidth(0.5).stroke();
    doc.undash();
    doc.font(FONTE).fontSize(6).fillColor(CINZA_LABEL)
      .text("Corte na linha pontilhada", MR - 115, y + 2, { width: 115, align: "right", lineBreak: false });

    doc.end();
  });
}
