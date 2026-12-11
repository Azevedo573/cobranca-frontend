import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Clock, Paperclip, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";
import {
  ANEXO_MAX_BYTES, ANEXOS_MAX_POR_ENVIO, AREAS_CHAMADO, STATUS_CHAMADO,
  type SituacaoPrazo, type StatusChamado,
} from "@shared/chamados";

export const EXTENSOES_ACEITAS = ".pdf,.png,.jpg,.jpeg,.webp,.gif,.heic,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt,.csv,.eml";

export const STATUS_CLS: Record<StatusChamado, string> = {
  aberto: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-900/30 dark:text-sky-300",
  em_andamento: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-300",
  aguardando_condominio: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300",
  resolvido: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300",
  cancelado: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300",
};

export const AREA_CLS: Record<string, string> = {
  cobranca: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300",
  juridico: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-900/30 dark:text-purple-300",
  administrativo: "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-900/30 dark:text-teal-300",
};

export function StatusBadge({ status, visaoCondominio }: { status: StatusChamado; visaoCondominio?: boolean }) {
  const s = STATUS_CHAMADO[status];
  return <Badge variant="outline" className={STATUS_CLS[status]}>{visaoCondominio ? s.labelCondominio : s.label}</Badge>;
}

export function AreaBadge({ area }: { area: string }) {
  const a = (AREAS_CHAMADO as Record<string, { label: string }>)[area];
  return <Badge variant="outline" className={AREA_CLS[area] ?? ""}>{a?.label ?? area}</Badge>;
}

export function PrazoBadge({ situacao, prazo }: { situacao: SituacaoPrazo; prazo?: string | Date | null }) {
  const quando = prazo ? new Date(prazo).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  switch (situacao) {
    case "atrasado":
      return <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200 gap-1"><AlertTriangle className="h-3 w-3" />Atrasado</Badge>;
    case "vencendo":
      return <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 gap-1"><Clock className="h-3 w-3" />Vence {quando}</Badge>;
    case "no_prazo":
      return <span className="text-xs text-muted-foreground">até {quando}</span>;
    case "respondido_no_prazo":
      return <span className="text-xs text-emerald-700 inline-flex items-center gap-1"><CheckCircle2 className="h-3 w-3" />No prazo</span>;
    case "respondido_fora":
      return <span className="text-xs text-rose-700">Fora do prazo</span>;
    default:
      return <span className="text-xs text-muted-foreground">—</span>;
  }
}

export const dataHora = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";

export function tempoRelativo(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const min = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const dias = Math.round(h / 24);
  return dias === 1 ? "ontem" : `há ${dias} dias`;
}

export type ArquivoSelecionado = { nome: string; tamanho: number; base64: string };

function lerBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** Lê os arquivos escolhidos respeitando os limites (5 arquivos, 5 MB cada). */
export async function lerArquivos(files: FileList | null, atuais: ArquivoSelecionado[]): Promise<ArquivoSelecionado[]> {
  if (!files?.length) return atuais;
  const novos: ArquivoSelecionado[] = [];
  for (const f of Array.from(files)) {
    if (atuais.length + novos.length >= ANEXOS_MAX_POR_ENVIO) {
      toast.error(`Máximo de ${ANEXOS_MAX_POR_ENVIO} arquivos por envio.`);
      break;
    }
    if (f.size > ANEXO_MAX_BYTES) {
      toast.error(`${f.name}: acima de ${ANEXO_MAX_BYTES / 1024 / 1024} MB.`);
      continue;
    }
    novos.push({ nome: f.name, tamanho: f.size, base64: await lerBase64(f) });
  }
  return [...atuais, ...novos];
}

export const tamanhoLegivel = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

export function ListaArquivos({ arquivos, onRemover }: { arquivos: ArquivoSelecionado[]; onRemover: (i: number) => void }) {
  if (!arquivos.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {arquivos.map((a, i) => (
        <span key={`${a.nome}-${i}`} className="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-1 text-xs">
          <Paperclip className="h-3 w-3" />{a.nome} <span className="text-muted-foreground">({tamanhoLegivel(a.tamanho)})</span>
          <button type="button" onClick={() => onRemover(i)} className="ml-1 text-muted-foreground hover:text-foreground" aria-label="Remover anexo">
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
    </div>
  );
}

function baixarBase64(base64: string, nome: string, tipo: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: tipo }));
  const a = document.createElement("a");
  a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function useBaixarAnexo() {
  return trpc.chamados.baixarAnexo.useMutation({
    onSuccess: (r) => baixarBase64(r.base64, r.nome, r.mimeType),
    onError: (e) => toast.error(e.message),
  });
}

export function LinkAnexo({ anexo, onBaixar }: { anexo: { id: number; nome: string; tamanho: number; interno?: number }; onBaixar: (id: number) => void }) {
  return (
    <button type="button" onClick={() => onBaixar(anexo.id)}
      className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs hover:bg-muted">
      <Paperclip className="h-3 w-3" />{anexo.nome}
      <span className="text-muted-foreground">({tamanhoLegivel(anexo.tamanho)})</span>
    </button>
  );
}
