import { validarDadosBancariosBtg, validarPixBtg } from "./boleto-bancario";
import type { BtgTransaction } from "./manual-producao";
import type { ContextoTituloBtg } from "./titulo-contexto";
import { obterSnapshotBoletoBtg } from "./boleto-snapshot";
import { pendenciaPagadorBolePixV2 } from "./bolepix";

export async function projetarBoletoBtg(
  tx: BtgTransaction,
  c: ContextoTituloBtg,
  usuarioId: number
) {
  let codigo = c.situacao.codigo,
    mensagem = c.situacao.mensagem;
  let permitido = c.situacao.pagamentoPermitido;
  const e = c.emissao;
  let codigos: ReturnType<typeof validarDadosBancariosBtg> | null = null,
    pix: string | null = null,
    snapshotDisponivel = false;
  if (e && permitido) {
    if (e.codigoBarras && e.linhaDigitavel) {
      try {
        codigos = validarDadosBancariosBtg({
          codigoBarras: e.codigoBarras,
          linhaDigitavel: e.linhaDigitavel,
          valorCentavos: e.amount,
          vencimento: e.dueDate,
          banco: "208",
        });
      } catch {
        codigo = "dados_divergentes";
        mensagem =
          "Códigos bancários inválidos ou divergentes; consulta e revisão necessárias.";
        permitido = false;
      }
    }
    if (permitido && e.pixCopiaECola) {
      try {
        pix = validarPixBtg(e.pixCopiaECola);
      } catch {
        pix = null;
      }
    }
    try {
      snapshotDisponivel = !!(await obterSnapshotBoletoBtg(
        tx,
        e,
        usuarioId,
        false
      ));
    } catch {
      snapshotDisponivel = false;
    }
  }
  const operacao = c.operacoes.find(o =>
    [
      "solicitada",
      "em_confirmacao",
      "recusada",
      "cancelada",
      "conflito_pagamento",
    ].includes(o.estado)
  );
  const pdfDisponivel = !!(
    permitido &&
    codigos &&
    e?.nossoNumero &&
    snapshotDisponivel
  );
  if (permitido && codigos && !snapshotDisponivel) {
    codigo = "snapshot_indisponivel";
    mensagem =
      "Dados de pagamento disponíveis; PDF exige histórico documental comprovado.";
  }
  // Falha comprovada antes do POST: nada chegou ao BTG e a reserva aguarda revisão.
  const falhaAntesEnvio = !!(
    e &&
    e.status === "reservada" &&
    e.erroCodigo === "FALHA_ANTES_POST_COMPROVADA"
  );
  const d = c.devedor;
  const pendenciaCadastro = falhaAntesEnvio
    ? pendenciaPagadorBolePixV2({
        name: d.name?.trim() || `Unidade ${d.unitNumber}`,
        document: d.cpfCnpj ?? "",
        email: d.email,
        phone: d.phone,
        address: {
          street: d.address,
          number: d.addressNumber,
          complement: d.addressComplement,
          neighborhood: d.neighborhood,
          city: d.city,
          state: d.state,
          zipCode: d.zipCode,
        },
      })
    : null;
  if (falhaAntesEnvio) {
    mensagem =
      "A emissão parou no sistema antes de chegar ao BTG; nenhum boleto foi registrado no banco.";
  }
  return {
    parcelaId: c.parcela.id,
    acordoId: c.acordo.id,
    emissaoId: e?.id ?? null,
    revisao: e?.revisao ?? null,
    ambiente: c.integracao?.ambiente ?? null,
    fonte: e
      ? ("btg_api" as const)
      : c.parcela.canalBancario === "cnab240"
        ? ("cnab" as const)
        : ("nao_emitida" as const),
    statusBancario: e?.status ?? null,
    falhaAntesEnvio,
    pendenciaCadastro,
    estadoDocumento: pdfDisponivel ? "disponivel" : codigo,
    codigo,
    mensagem,
    pdfDisponivel,
    pagamentoPermitido: permitido,
    linhaDigitavel: permitido ? (codigos?.linhaDigitavel ?? null) : null,
    codigoBarras: permitido ? (codigos?.codigoBarras ?? null) : null,
    pixCopiaECola: permitido ? pix : null,
    nossoNumero: permitido ? (e?.nossoNumero ?? null) : null,
    operacaoCancelamento: operacao
      ? { operacaoId: operacao.chaveOperacao, estado: operacao.estado }
      : null,
    valorCentavos: c.parcela.amount,
    vencimento: c.parcela.dueDate,
  };
}
