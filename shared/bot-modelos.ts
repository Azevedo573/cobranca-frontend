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
        // Menu principal com 4 opções: vai em lista numerada (botões aceitam até 3)
        estiloMenu: "numeros",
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

/**
 * Atendimento completo do boleto, todo em botões (até 3 por menu), com
 * identificação obrigatória por CPF + unidade (não confia só no telefone).
 *
 * Início → CPF → unidade → Menu
 *   2ª via do boleto → boletos com botões Abrir / Copiar código / Copiar Pix → "Mais alguma coisa?"
 *   Ver meus débitos → lista dos débitos → "Quer a 2ª via?"
 *   Mais opções → Já paguei (envia comprovante, vai para a equipe) · Negociar a dívida · Falar com atendente
 * Não encontrou o cadastro (2 tentativas) → Tentar de novo · Falar com atendente · Encerrar
 */
export const MODELO_BOLETO_CPF: { nome: string; descricao: string; nos: NoFluxo[] } = {
  nome: "Boleto com CPF (botões)",
  descricao:
    "Identifica o cliente por CPF + unidade e oferece, em botões: 2ª via do boleto (com copiar código e Pix), débitos, já paguei (comprovante), negociação e atendente.",
  nos: [
    {
      id: -1,
      tipo: "inicio",
      titulo: "Início",
      ordem: 0,
      conteudo: {
        tipo: "inicio",
        texto: "Olá, {{nome}}! 👋 Você está no atendimento de cobrança do escritório. Por aqui você pega a *2ª via do boleto*, vê seus *débitos* e fala com a nossa equipe.",
        estiloMenu: "botoes",
        proximoNoId: -2,
        posicao: { x: 40, y: 260 },
      },
    },
    {
      id: -2,
      tipo: "identificar_devedor",
      titulo: "Confirmar CPF e unidade",
      ordem: 1,
      conteudo: {
        tipo: "identificar_devedor",
        usarTelefone: false,
        mensagemCpf:
          "Para sua segurança, primeiro preciso confirmar seus dados. 🔒\n\nDigite o *CPF* (ou CNPJ) do titular da unidade, só os números.\n\n_Se o assunto não for boleto ou débito, digite: atendente_",
        mensagemUnidade: "Obrigado! Agora digite o número da sua *unidade* (apartamento ou sala). Se tiver bloco, envie junto. Ex.: *101 bloco B*",
        mensagemIdentificado: "Pronto, {{nome}}! ✅ Encontrei seu cadastro.",
        proximoNoId: -3,
        proximoNoIdFalha: -20,
        posicao: { x: 340, y: 260 },
      },
    },
    {
      id: -3,
      tipo: "lista_opcoes",
      titulo: "Menu principal",
      ordem: 2,
      conteudo: {
        tipo: "lista_opcoes",
        mensagem: "O que você precisa?",
        opcoes: [
          { id: "segunda_via", titulo: "2ª via do boleto", tipoAcao: "CONTINUAR_NO", proximoNoId: -4 },
          { id: "debitos", titulo: "Ver meus débitos", tipoAcao: "CONTINUAR_NO", proximoNoId: -5 },
          { id: "mais", titulo: "Mais opções", tipoAcao: "CONTINUAR_NO", proximoNoId: -6 },
        ],
        posicao: { x: 660, y: 240 },
      },
    },
    {
      id: -4,
      tipo: "segunda_via",
      titulo: "Enviar 2ª via",
      ordem: 3,
      conteudo: {
        tipo: "segunda_via",
        mensagemSemBoleto:
          "Alguns débitos ainda não têm boleto pronto. Já pedi para nossa equipe emitir, e a 2ª via chega por aqui em breve. 📄",
        proximoNoId: -8,
        posicao: { x: 1000, y: 40 },
      },
    },
    {
      id: -5,
      tipo: "consultar_debitos",
      titulo: "Ver débitos",
      ordem: 4,
      conteudo: {
        tipo: "consultar_debitos",
        mensagemSemDebitos: "Boa notícia: não encontrei débitos em aberto no seu cadastro. 🎉",
        proximoNoId: -7,
        posicao: { x: 1000, y: 220 },
      },
    },
    {
      id: -6,
      tipo: "lista_opcoes",
      titulo: "Mais opções",
      ordem: 5,
      conteudo: {
        tipo: "lista_opcoes",
        mensagem: "Escolha uma opção:",
        opcoes: [
          { id: "ja_paguei", titulo: "Já paguei", tipoAcao: "CONTINUAR_NO", proximoNoId: -9 },
          { id: "negociar", titulo: "Negociar a dívida", tipoAcao: "CONTINUAR_NO", proximoNoId: -10 },
          { id: "atendente", titulo: "Falar com atendente", tipoAcao: "CONTINUAR_NO", proximoNoId: -11 },
        ],
        posicao: { x: 1000, y: 400 },
      },
    },
    {
      id: -7,
      tipo: "lista_opcoes",
      titulo: "Depois dos débitos",
      ordem: 6,
      conteudo: {
        tipo: "lista_opcoes",
        mensagem: "Quer receber o boleto agora?",
        opcoes: [
          { id: "segunda_via", titulo: "Enviar 2ª via", tipoAcao: "CONTINUAR_NO", proximoNoId: -4 },
          { id: "negociar", titulo: "Negociar a dívida", tipoAcao: "CONTINUAR_NO", proximoNoId: -10 },
          { id: "menu", titulo: "Voltar ao menu", tipoAcao: "VOLTAR_MENU" },
        ],
        posicao: { x: 1340, y: 220 },
      },
    },
    {
      id: -8,
      tipo: "lista_opcoes",
      titulo: "Mais alguma coisa?",
      ordem: 7,
      conteudo: {
        tipo: "lista_opcoes",
        mensagem: "Posso ajudar em mais alguma coisa?",
        opcoes: [
          { id: "menu", titulo: "Voltar ao menu", tipoAcao: "VOLTAR_MENU" },
          { id: "atendente", titulo: "Falar com atendente", tipoAcao: "CONTINUAR_NO", proximoNoId: -11 },
          { id: "fim", titulo: "Encerrar", tipoAcao: "CONTINUAR_NO", proximoNoId: -12 },
        ],
        posicao: { x: 1340, y: 40 },
      },
    },
    {
      id: -9,
      tipo: "transferir",
      titulo: "Já paguei (comprovante)",
      ordem: 8,
      conteudo: {
        tipo: "transferir",
        mensagem:
          "Que bom! 🙌 Envie aqui a *foto ou o PDF do comprovante*. Nossa equipe confere e dá baixa.\n\n_Pagamentos de boleto podem levar até 3 dias úteis para aparecer no sistema._",
        departamentoId: null,
        posicao: { x: 1340, y: 400 },
      },
    },
    {
      id: -10,
      tipo: "pedido_acordo",
      titulo: "Negociar a dívida",
      ordem: 9,
      conteudo: {
        tipo: "pedido_acordo",
        mensagemPergunta:
          "Vamos tentar um acordo. 🤝 Escreva sua proposta: quanto pode dar de *entrada* e em quantas *parcelas* gostaria de pagar.",
        mensagemConfirmacao: "Recebemos sua proposta! ✅ Nossa equipe vai analisar e responder por aqui.",
        proximoNoId: -8,
        posicao: { x: 1340, y: 560 },
      },
    },
    {
      id: -11,
      tipo: "transferir",
      titulo: "Atendente",
      ordem: 10,
      conteudo: {
        tipo: "transferir",
        mensagem: "Certo! Vou te passar para um de nossos atendentes. Aguarde um instante, por favor. 🙂",
        departamentoId: null,
        posicao: { x: 1680, y: 300 },
      },
    },
    {
      id: -12,
      tipo: "encerrar",
      titulo: "Encerrar",
      ordem: 11,
      conteudo: {
        tipo: "encerrar",
        mensagem: "Obrigado pelo contato, {{nome}}! Quando precisar, é só mandar um *oi*. 😊",
        posicao: { x: 1680, y: 40 },
      },
    },
    {
      id: -20,
      tipo: "lista_opcoes",
      titulo: "Cadastro não encontrado",
      ordem: 12,
      conteudo: {
        tipo: "lista_opcoes",
        mensagem: "Não encontrei um cadastro com esse CPF e essa unidade. 😕",
        opcoes: [
          { id: "tentar", titulo: "Tentar de novo", tipoAcao: "CONTINUAR_NO", proximoNoId: -2 },
          { id: "atendente", titulo: "Falar com atendente", tipoAcao: "CONTINUAR_NO", proximoNoId: -11 },
          { id: "fim", titulo: "Encerrar", tipoAcao: "CONTINUAR_NO", proximoNoId: -12 },
        ],
        posicao: { x: 660, y: 520 },
      },
    },
  ],
};
