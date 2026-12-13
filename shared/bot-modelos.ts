/**
 * Modelos prontos de fluxo do bot. Ids negativos são provisórios: viram ids
 * reais quando o fluxo é gravado (ver fluxos.salvarGrafo).
 */

import type { NoFluxo } from "./bot-fluxo";

export const MODELO_AUTOATENDIMENTO_COBRANCA: { nome: string; descricao: string; nos: NoFluxo[] } = {
  nome: "Autoatendimento de cobrança",
  descricao: "Débitos, 2ª via do boleto, pedido de acordo e atendente — com identificação por telefone ou CPF + unidade.",
  nos: [
    {
      id: -1,
      tipo: "inicio",
      titulo: "Início",
      ordem: 0,
      conteudo: {
        tipo: "inicio",
        texto: "Olá, {{nome}}! 👋 Você está no atendimento de cobrança do escritório.",
        proximoNoId: -2,
        posicao: { x: 40, y: 200 },
      },
    },
    {
      id: -2,
      tipo: "lista_opcoes",
      titulo: "Menu principal",
      ordem: 1,
      conteudo: {
        tipo: "lista_opcoes",
        mensagem: "Como podemos ajudar?",
        opcoes: [
          { id: "debitos", titulo: "Ver meus débitos", tipoAcao: "CONTINUAR_NO", proximoNoId: -3 },
          { id: "segunda_via", titulo: "2ª via do boleto", tipoAcao: "CONTINUAR_NO", proximoNoId: -4 },
          { id: "acordo", titulo: "Propor um acordo", tipoAcao: "CONTINUAR_NO", proximoNoId: -5 },
          { id: "atendente", titulo: "Falar com um atendente", tipoAcao: "CONTINUAR_NO", proximoNoId: -6 },
        ],
        posicao: { x: 340, y: 160 },
      },
    },
    {
      id: -3,
      tipo: "consultar_debitos",
      titulo: "Consultar débitos",
      ordem: 2,
      conteudo: { tipo: "consultar_debitos", proximoNoId: -7, posicao: { x: 700, y: 20 } },
    },
    {
      id: -4,
      tipo: "segunda_via",
      titulo: "Enviar 2ª via",
      ordem: 3,
      conteudo: { tipo: "segunda_via", proximoNoId: -7, posicao: { x: 700, y: 170 } },
    },
    {
      id: -5,
      tipo: "pedido_acordo",
      titulo: "Pedido de acordo",
      ordem: 4,
      conteudo: { tipo: "pedido_acordo", proximoNoId: -7, posicao: { x: 700, y: 320 } },
    },
    {
      id: -6,
      tipo: "transferir",
      titulo: "Atendente",
      ordem: 5,
      conteudo: {
        tipo: "transferir",
        mensagem: "Certo! Um de nossos atendentes vai falar com você por aqui. 🙂",
        departamentoId: null,
        posicao: { x: 700, y: 470 },
      },
    },
    {
      id: -7,
      tipo: "lista_opcoes",
      titulo: "Mais alguma coisa?",
      ordem: 6,
      conteudo: {
        tipo: "lista_opcoes",
        mensagem: "Posso ajudar em mais alguma coisa?",
        opcoes: [
          { id: "menu", titulo: "Voltar ao menu", tipoAcao: "VOLTAR_MENU" },
          { id: "falar", titulo: "Falar com um atendente", tipoAcao: "CONTINUAR_NO", proximoNoId: -6 },
          { id: "fim", titulo: "Encerrar", tipoAcao: "CONTINUAR_NO", proximoNoId: -8 },
        ],
        posicao: { x: 1060, y: 160 },
      },
    },
    {
      id: -8,
      tipo: "encerrar",
      titulo: "Encerrar",
      ordem: 7,
      conteudo: { tipo: "encerrar", mensagem: "Obrigado pelo contato! Quando precisar, é só mandar uma mensagem. 😊", posicao: { x: 1400, y: 220 } },
    },
  ],
};
