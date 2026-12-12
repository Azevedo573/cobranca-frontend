import { Badge } from "@/components/ui/badge";

export type SituacaoAcesso = "ativo" | "convite_pendente" | "convite_expirado" | "sem_convite" | "desativado";

const SITUACOES: Record<SituacaoAcesso, { label: string; classe: string; dica: string }> = {
  ativo: { label: "Ativo", classe: "border-emerald-200 bg-emerald-50 text-emerald-700", dica: "Já entrou no portal." },
  convite_pendente: { label: "Convite enviado", classe: "border-sky-200 bg-sky-50 text-sky-700", dica: "Aguardando o síndico criar a senha." },
  convite_expirado: { label: "Convite expirado", classe: "border-amber-200 bg-amber-50 text-amber-700", dica: "O link venceu sem uso. Reenvie o convite." },
  sem_convite: { label: "Sem convite", classe: "border-amber-200 bg-amber-50 text-amber-700", dica: "Nunca recebeu convite. Envie o convite." },
  desativado: { label: "Desativado", classe: "border-slate-200 bg-slate-50 text-slate-500", dica: "Não consegue entrar no portal." },
};

export function SituacaoAcessoBadge({ situacao }: { situacao: SituacaoAcesso }) {
  const s = SITUACOES[situacao];
  return <Badge variant="outline" title={s.dica} className={s.classe}>{s.label}</Badge>;
}

export function dataCurta(v: Date | string | null | undefined): string {
  if (!v) return "—";
  return new Date(v).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export const pareceEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/** Erro de envio resumido para a tela (o detalhe técnico fica no log do servidor). */
export function resumoErroEmail(erro?: string): string {
  if (!erro) return "erro desconhecido";
  const curto = erro.split(/ Trace ID:| - Timestamp:|\n/)[0].trim();
  return curto.length > 90 ? `${curto.slice(0, 90)}…` : curto;
}

/** Contas compartilhadas antigas (e-mail técnico) não recebem convite: a situação de convite não se aplica. */
export function situacaoExibida(u: { situacao: SituacaoAcesso; emailValido: boolean; ultimoAcesso: unknown }): SituacaoAcesso | null {
  if (u.emailValido || u.situacao === "desativado") return u.situacao;
  return u.ultimoAcesso ? "ativo" : null;
}
