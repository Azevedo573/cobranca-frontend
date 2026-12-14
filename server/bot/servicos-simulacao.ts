/**
 * Serviços de mentira para o simulador do editor de fluxos: nada é gravado no
 * banco e nenhuma mensagem sai pelo WhatsApp. Usa um devedor de exemplo.
 */

import type { DebitoBot, ServicosBot } from "./motor";

export interface OpcoesSimulacao {
  /** Simula que o telefone da conversa está no cadastro de um devedor */
  reconhecerPeloTelefone: boolean;
}

const HOJE = () => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
const diasAtras = (n: number) => new Date(HOJE().getTime() - n * 86_400_000);

const DEVEDOR_EXEMPLO = { id: -1, nome: "Maria Exemplo" };

function debitosExemplo(): DebitoBot[] {
  return [
    { cobrancaId: -11, devedorId: -1, descricao: "Taxa condominial 10/2026", unidade: "", valorCentavos: 85_000, vencimento: diasAtras(40), situacaoBoleto: "expirado (precisa de 2ª via)" },
    { cobrancaId: -12, devedorId: -1, descricao: "Taxa condominial 11/2026", unidade: "", valorCentavos: 85_000, vencimento: diasAtras(10), situacaoBoleto: "emitido" },
  ];
}

export const CPF_NAO_ENCONTRADO = "11144477735";

export function criarServicosSimulacao(opcoes: OpcoesSimulacao, efeitos: string[]): ServicosBot {
  return {
    async identificarPorTelefone() {
      return opcoes.reconhecerPeloTelefone ? [DEVEDOR_EXEMPLO] : [];
    },
    async identificarPorCpf(cpf) {
      // No simulador, todo CPF válido é encontrado, menos 111.444.777-35 (para testar o "não encontrado").
      return cpf.replace(/\D/g, "") === CPF_NAO_ENCONTRADO ? [] : [DEVEDOR_EXEMPLO];
    },
    async identificarPorCpfUnidade(_cpf, unidade) {
      // No simulador, qualquer CPF válido com a unidade 101 é encontrado.
      return /\b0*101\b/.test(unidade) ? [DEVEDOR_EXEMPLO] : [];
    },
    async listarDebitos(devedorIds) {
      return devedorIds.length ? debitosExemplo() : [];
    },
    async segundaVia(devedorIds) {
      if (!devedorIds.length) return { mensagens: [], semBoleto: [] };
      const [expirado, emitido] = debitosExemplo();
      const venc = emitido.vencimento!.toLocaleDateString("pt-BR", { timeZone: "UTC" });
      const linha = "00190.00009 01234.567890 12345.678901 1 00000000085000";
      const pix = "00020126580014br.gov.bcb.pix0136exemplo-de-pix-copia-e-cola5204000053039865406850.005802BR6304ABCD";
      const textoCompleto = `*${emitido.descricao}* — R$ 850,00 — venc. ${venc}\nBoleto: https://exemplo.invalid/boleto.pdf\nLinha digitável:\n${linha}\nPix copia e cola:\n${pix}`;
      return {
        mensagens: [textoCompleto],
        boletos: [
          {
            cobrancaId: emitido.cobrancaId,
            resumo: `*${emitido.descricao}*\nValor: R$ 850,00\nVencimento: ${venc}`,
            url: "https://exemplo.invalid/boleto.pdf",
            linhaDigitavel: linha,
            pixCopiaCola: pix,
            textoCompleto,
          },
        ],
        semBoleto: [expirado],
      };
    },
    async criarTarefa({ titulo }) {
      efeitos.push(`Tarefa que seria criada: "${titulo}"`);
      return { id: null };
    },
    async vincularDevedor() {
      efeitos.push(`Conversa seria ligada ao devedor ${DEVEDOR_EXEMPLO.nome}`);
    },
  };
}
