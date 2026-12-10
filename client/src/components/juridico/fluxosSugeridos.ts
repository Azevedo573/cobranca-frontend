/** Modelos de partida para o editor de fluxos. O escritório ajusta antes de salvar. */
export type EtapaFluxoForm = {
  titulo: string;
  descricao: string;
  diasUteis: number;
  prioridade: "baixa" | "media" | "alta";
  exigeRevisao: boolean;
};

export const FLUXOS_SUGERIDOS: { nome: string; descricao: string; etapas: EtapaFluxoForm[] }[] = [
  {
    nome: "Ação de cobrança de cotas condominiais",
    descricao: "Do recebimento do caso até o acompanhamento da citação.",
    etapas: [
      { titulo: "Conferir planilha de débito e documentos do condomínio", descricao: "Convenção, ata de eleição do síndico, boletos e demonstrativo atualizado.", diasUteis: 0, prioridade: "alta", exigeRevisao: false },
      { titulo: "Enviar notificação extrajudicial ao devedor", descricao: "", diasUteis: 2, prioridade: "media", exigeRevisao: false },
      { titulo: "Redigir petição inicial (execução de título extrajudicial)", descricao: "", diasUteis: 7, prioridade: "alta", exigeRevisao: true },
      { titulo: "Distribuir a ação e recolher custas", descricao: "", diasUteis: 9, prioridade: "alta", exigeRevisao: false },
      { titulo: "Acompanhar citação e informar o síndico", descricao: "", diasUteis: 30, prioridade: "media", exigeRevisao: false },
    ],
  },
  {
    nome: "Cumprimento de sentença",
    descricao: "Após o trânsito em julgado.",
    etapas: [
      { titulo: "Atualizar cálculo do débito", descricao: "", diasUteis: 0, prioridade: "alta", exigeRevisao: true },
      { titulo: "Peticionar o cumprimento de sentença", descricao: "", diasUteis: 3, prioridade: "alta", exigeRevisao: true },
      { titulo: "Verificar pagamento voluntário (15 dias)", descricao: "", diasUteis: 20, prioridade: "media", exigeRevisao: false },
      { titulo: "Requerer penhora (SISBAJUD / imóvel)", descricao: "", diasUteis: 22, prioridade: "alta", exigeRevisao: false },
    ],
  },
  {
    nome: "Audiência",
    descricao: "Preparação e pós-audiência.",
    etapas: [
      { titulo: "Avisar o síndico e alinhar proposta de acordo", descricao: "", diasUteis: 0, prioridade: "media", exigeRevisao: false },
      { titulo: "Preparar pasta da audiência e minuta de acordo", descricao: "", diasUteis: 3, prioridade: "alta", exigeRevisao: true },
      { titulo: "Registrar resultado da audiência no processo", descricao: "", diasUteis: 6, prioridade: "media", exigeRevisao: false },
    ],
  },
];
