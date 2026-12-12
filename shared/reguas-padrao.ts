/**
 * Réguas de cobrança padrão, ligadas ao vencimento e ao status do boleto.
 *
 * 1) Lembrete de vencimento: 10, 5 e 3 dias antes e no dia do vencimento.
 * 2) Boleto em atraso: 1, 5, 15 e 30 dias depois do vencimento.
 *
 * As duas exigem boleto emitido (BTG, remessa CNAB enviada ou PDF anexado) e param sozinhas quando
 * o boleto é pago ou cancelado. São criadas DESATIVADAS: o escritório confere a prévia e ativa.
 * A faixa de dias separa as duas: a de lembrete vai até o dia do vencimento (0), a de atraso começa
 * no dia seguinte (1) e vai até 60 dias, para não disparar e-mail para débitos antigos já em cobrança.
 */

export type PosicaoPadrao = { diasInadimplencia: number; titulo: string; template: string };
export type ReguaPadrao = {
  chave: "lembrete_vencimento" | "boleto_em_atraso";
  nome: string;
  descricao: string;
  criterios: { diasAtrasoMin: number | null; diasAtrasoMax: number | null; exigeBoletoEmitido: true };
  regrasBloqueio: { interromper_aposPagemento: true };
  prioridade: number;
  posicoes: PosicaoPadrao[];
};

const ASSINATURA = "\n\nAtenciosamente,\nEquipe de cobrança — {{condominio}}";
const SE_JA_PAGOU = "\n\nSe o pagamento já foi feito, por favor desconsidere esta mensagem.";

export const REGUAS_PADRAO: readonly ReguaPadrao[] = [
  {
    chave: "lembrete_vencimento",
    nome: "Lembrete de vencimento do boleto",
    descricao: "Avisa o condômino 10, 5 e 3 dias antes e no dia do vencimento. Só envia para boleto emitido e para automaticamente quando o boleto é pago ou cancelado.",
    criterios: { diasAtrasoMin: null, diasAtrasoMax: 0, exigeBoletoEmitido: true },
    regrasBloqueio: { interromper_aposPagemento: true },
    prioridade: 10,
    posicoes: [
      {
        diasInadimplencia: -10,
        titulo: "Lembrete: seu boleto do {{condominio}} vence em {{vencimento}}",
        template: "Olá, {{nome}}.\n\nLembramos que o boleto da unidade {{unidade}} do {{condominio}}, no valor de {{valor}}, vence em {{vencimento}}.\n\n{{lista_debitos}}\n\nPague em dia e evite multa e juros." + SE_JA_PAGOU + ASSINATURA,
      },
      {
        diasInadimplencia: -5,
        titulo: "Faltam poucos dias: boleto do {{condominio}} vence em {{vencimento}}",
        template: "Olá, {{nome}}.\n\nO boleto da unidade {{unidade}} do {{condominio}}, no valor de {{valor}}, vence em {{vencimento}}.\n\n{{lista_debitos}}" + SE_JA_PAGOU + ASSINATURA,
      },
      {
        diasInadimplencia: -3,
        titulo: "Seu boleto do {{condominio}} vence em {{vencimento}}",
        template: "Olá, {{nome}}.\n\nO vencimento do boleto da unidade {{unidade}} está próximo: {{vencimento}}, no valor de {{valor}}.\n\n{{lista_debitos}}\n\nPagando até o vencimento você evita multa e juros." + SE_JA_PAGOU + ASSINATURA,
      },
      {
        diasInadimplencia: 0,
        titulo: "Seu boleto do {{condominio}} vence hoje",
        template: "Olá, {{nome}}.\n\nO boleto da unidade {{unidade}} do {{condominio}}, no valor de {{valor}}, vence hoje ({{vencimento}}).\n\n{{lista_debitos}}" + SE_JA_PAGOU + ASSINATURA,
      },
    ],
  },
  {
    chave: "boleto_em_atraso",
    nome: "Boleto em atraso",
    descricao: "Cobra o boleto vencido e não pago 1, 5, 15 e 30 dias depois do vencimento (até 60 dias). Para automaticamente quando o boleto é pago ou cancelado.",
    criterios: { diasAtrasoMin: 1, diasAtrasoMax: 60, exigeBoletoEmitido: true },
    regrasBloqueio: { interromper_aposPagemento: true },
    prioridade: 5,
    posicoes: [
      {
        diasInadimplencia: 1,
        titulo: "Boleto vencido — {{condominio}}",
        template: "Olá, {{nome}}.\n\nNão identificamos o pagamento do boleto da unidade {{unidade}} do {{condominio}}, vencido em {{vencimento}}, no valor de {{valor}}.\n\n{{lista_debitos}}\n\nSe o boleto não puder mais ser pago, responda este e-mail e enviaremos a 2ª via atualizada." + SE_JA_PAGOU + ASSINATURA,
      },
      {
        diasInadimplencia: 5,
        titulo: "Segundo aviso: boleto em atraso — {{condominio}}",
        template: "Olá, {{nome}}.\n\nO boleto da unidade {{unidade}} do {{condominio}} está em atraso há {{dias_atraso}} dias. Valor original: {{valor}}.\n\n{{lista_debitos}}\n\nRegularize o quanto antes para evitar o aumento de multa e juros. Se precisar da 2ª via, responda este e-mail." + SE_JA_PAGOU + ASSINATURA,
      },
      {
        diasInadimplencia: 15,
        titulo: "Débito em aberto há {{dias_atraso}} dias — {{condominio}}",
        template: "Prezado(a) {{nome}},\n\nConsta em aberto o débito da unidade {{unidade}} do {{condominio}}, vencido em {{vencimento}}, há {{dias_atraso}} dias.\n\n{{lista_debitos}}\n\nPedimos a regularização ou o contato com o escritório para uma proposta de pagamento." + SE_JA_PAGOU + ASSINATURA,
      },
      {
        diasInadimplencia: 30,
        titulo: "Aviso de cobrança: débito da unidade {{unidade}} — {{condominio}}",
        template: "Prezado(a) {{nome}},\n\nO débito da unidade {{unidade}} do {{condominio}} está em aberto há {{dias_atraso}} dias.\n\n{{lista_debitos}}\n\nSem a regularização ou um acordo, o débito seguirá para as demais medidas de cobrança previstas na convenção do condomínio. Entre em contato para negociar." + SE_JA_PAGOU + ASSINATURA,
      },
    ],
  },
];
