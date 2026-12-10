/**
 * Contagem de prazos processuais em dias úteis (CPC arts. 219, 220 e 224).
 *
 * Todas as datas são "dias de calendário" no formato YYYY-MM-DD, sem fuso: o dia da
 * publicação é o que o tribunal informa, não o horário do servidor.
 *
 * Regras aplicadas:
 * - Exclui o dia do começo e inclui o do vencimento; a contagem começa no primeiro dia útil
 *   seguinte à publicação (art. 224, caput e §3º).
 * - Na disponibilização no DJe, a publicação é o primeiro dia útil seguinte (art. 224, §2º).
 * - Não são úteis: sábados, domingos, feriados nacionais, feriados do RJ, suspensões
 *   cadastradas pelo escritório e o recesso de 20/12 a 20/01 (art. 220).
 * - Se o vencimento cair em dia não útil, prorroga para o próximo dia útil (art. 224, §1º).
 */

export type Dia = string; // YYYY-MM-DD

export type Contagem = "uteis" | "corridos";

export type Suspensao = { inicio: Dia; fim: Dia; descricao?: string | null };

const DIA_MS = 24 * 60 * 60 * 1000;

export function paraDia(value: Date | string): Dia {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toISOString().slice(0, 10);
}

export function diaParaDate(dia: Dia): Date {
  return new Date(`${dia}T00:00:00.000Z`);
}

export function somarDias(dia: Dia, dias: number): Dia {
  return paraDia(new Date(diaParaDate(dia).getTime() + dias * DIA_MS));
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function pascoa(ano: number): Dia {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/**
 * Feriados nacionais, do Estado do RJ e Carnaval. Por segurança, só entram dias certos:
 * pontos facultativos e suspensões do tribunal são cadastrados como suspensões, porque
 * contar um dia útil a menos adianta o prazo (seguro) e contar a mais pode perdê-lo.
 */
export function feriadosDoAno(ano: number): Map<Dia, string> {
  const fixos: [string, string][] = [
    ["01-01", "Confraternização Universal"],
    ["04-21", "Tiradentes"],
    ["04-23", "São Jorge (RJ)"],
    ["05-01", "Dia do Trabalho"],
    ["09-07", "Independência"],
    ["10-12", "Nossa Senhora Aparecida"],
    ["11-02", "Finados"],
    ["11-15", "Proclamação da República"],
    ["11-20", "Consciência Negra"],
    ["12-25", "Natal"],
  ];
  const mapa = new Map<Dia, string>(fixos.map(([md, nome]) => [`${ano}-${md}`, nome]));
  const p = pascoa(ano);
  const moveis: [number, string][] = [
    [-48, "Carnaval (segunda)"],
    [-47, "Carnaval (terça)"],
    [-2, "Sexta-feira Santa"],
    [60, "Corpus Christi"],
  ];
  for (const [offset, nome] of moveis) mapa.set(somarDias(p, offset), nome);
  return mapa;
}

/** Recesso forense: prazos suspensos de 20/12 a 20/01 (CPC art. 220). */
export function emRecesso(dia: Dia): boolean {
  const md = dia.slice(5);
  return md >= "12-20" || md <= "01-20";
}

export class CalendarioForense {
  private cache = new Map<number, Map<Dia, string>>();
  constructor(private suspensoes: Suspensao[] = []) {}

  private feriados(ano: number) {
    let mapa = this.cache.get(ano);
    if (!mapa) { mapa = feriadosDoAno(ano); this.cache.set(ano, mapa); }
    return mapa;
  }

  /** Motivo pelo qual o dia não é útil, ou null se é útil. */
  motivoNaoUtil(dia: Dia): string | null {
    const semana = diaParaDate(dia).getUTCDay();
    if (semana === 0) return "Domingo";
    if (semana === 6) return "Sábado";
    const feriado = this.feriados(Number(dia.slice(0, 4))).get(dia);
    if (feriado) return feriado;
    if (emRecesso(dia)) return "Recesso forense (20/12 a 20/01)";
    const suspensao = this.suspensoes.find(s => s.inicio <= dia && dia <= s.fim);
    if (suspensao) return suspensao.descricao || "Suspensão de prazos";
    return null;
  }

  ehUtil(dia: Dia): boolean {
    return this.motivoNaoUtil(dia) === null;
  }

  proximoUtil(dia: Dia, incluirOProprio = false): Dia {
    let atual = incluirOProprio ? dia : somarDias(dia, 1);
    for (let i = 0; i < 400 && !this.ehUtil(atual); i++) atual = somarDias(atual, 1);
    return atual;
  }

  anteriorUtil(dia: Dia, incluirOProprio = false): Dia {
    let atual = incluirOProprio ? dia : somarDias(dia, -1);
    for (let i = 0; i < 400 && !this.ehUtil(atual); i++) atual = somarDias(atual, -1);
    return atual;
  }

  /** Avança `dias` dias úteis a partir de `dia`; com 0, devolve o próprio dia se útil, senão o próximo útil. */
  avancarUteis(dia: Dia, dias: number): Dia {
    let atual = this.proximoUtil(dia, true);
    for (let i = 0; i < dias; i++) atual = this.proximoUtil(atual);
    return atual;
  }

  /** Volta `dias` dias úteis a partir de `dia` (o próprio dia não conta). */
  voltarUteis(dia: Dia, dias: number): Dia {
    let atual = dia;
    for (let i = 0; i < dias; i++) atual = this.anteriorUtil(atual);
    return atual;
  }
}

export type CalculoPrazo = {
  publicacao: Dia;
  inicioContagem: Dia;
  vencimento: Dia;
  diasNaoUteis: { dia: Dia; motivo: string }[];
};

/**
 * Calcula o prazo fatal a partir da data de intimação/publicação.
 * `disponibilizacao: true` quando a data informada é a de disponibilização no DJe.
 */
export function calcularPrazo(input: {
  data: Dia; dias: number; contagem: Contagem; disponibilizacao?: boolean; suspensoes?: Suspensao[];
}): CalculoPrazo {
  const cal = new CalendarioForense(input.suspensoes);
  const publicacao = input.disponibilizacao ? cal.proximoUtil(input.data) : input.data;
  const inicioContagem = cal.proximoUtil(publicacao);
  const diasNaoUteis: { dia: Dia; motivo: string }[] = [];
  let vencimento: Dia;
  if (input.contagem === "uteis") {
    vencimento = inicioContagem;
    let contados = 1;
    while (contados < Math.max(1, input.dias)) {
      vencimento = somarDias(vencimento, 1);
      const motivo = cal.motivoNaoUtil(vencimento);
      if (motivo) diasNaoUteis.push({ dia: vencimento, motivo });
      else contados++;
    }
  } else {
    vencimento = somarDias(inicioContagem, Math.max(1, input.dias) - 1);
  }
  // Vencimento em dia não útil prorroga para o primeiro dia útil seguinte.
  while (!cal.ehUtil(vencimento)) {
    diasNaoUteis.push({ dia: vencimento, motivo: cal.motivoNaoUtil(vencimento)! });
    vencimento = somarDias(vencimento, 1);
  }
  return { publicacao, inicioContagem, vencimento, diasNaoUteis };
}

/** Data interna de preparo: `antecedencia` dias úteis antes do prazo fatal. */
export function dataInternaUtil(vencimento: Dia, antecedencia: number, suspensoes: Suspensao[] = []): Dia {
  const cal = new CalendarioForense(suspensoes);
  if (antecedencia <= 0) return vencimento;
  return cal.voltarUteis(vencimento, antecedencia);
}

/** Data de cada tarefa de um fluxo: início + N dias úteis. */
export function somarUteis(dia: Dia, dias: number, suspensoes: Suspensao[] = []): Dia {
  return new CalendarioForense(suspensoes).avancarUteis(dia, Math.max(0, dias));
}
