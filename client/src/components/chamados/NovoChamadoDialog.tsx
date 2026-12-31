import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2, Paperclip, Scale, Briefcase, FileText } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AREAS_CHAMADO, CANAIS_CHAMADO, type AreaChamado, type CanalChamado } from "@shared/chamados";
import { EXTENSOES_ACEITAS, ListaArquivos, lerArquivos, type ArquivoSelecionado } from "./comum";

const ICONES: Record<AreaChamado, React.ComponentType<{ className?: string }>> = {
  cobranca: Briefcase,
  juridico: Scale,
  administrativo: FileText,
};

type Props = {
  aberto: boolean;
  onFechar: () => void;
  onCriado: (id: number, protocolo: string) => void;
  /** Escritório registrando em nome do condomínio: escolhe condomínio e canal. */
  modoEscritorio: boolean;
  condominios: { id: number; name: string }[];
  condominioPadrao?: number | null;
};

export function NovoChamadoDialog({ aberto, onFechar, onCriado, modoEscritorio, condominios, condominioPadrao }: Props) {
  const [area, setArea] = useState<AreaChamado | null>(null);
  const [assunto, setAssunto] = useState("");
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [unidade, setUnidade] = useState("");
  const [urgente, setUrgente] = useState(false);
  const [condominioId, setCondominioId] = useState<string>("");
  const [canal, setCanal] = useState<CanalChamado>("whatsapp");
  const [arquivos, setArquivos] = useState<ArquivoSelecionado[]>([]);
  const inputArquivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!aberto) return;
    setArea(null); setAssunto(""); setTitulo(""); setDescricao(""); setUnidade(""); setUrgente(false); setArquivos([]);
    setCanal("whatsapp");
    setCondominioId(condominioPadrao ? String(condominioPadrao) : condominios.length === 1 ? String(condominios[0].id) : "");
  }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps

  const abrir = trpc.chamados.abrir.useMutation({
    onSuccess: (r) => { toast.success(`Chamado ${r.protocolo} aberto.`); onCriado(r.id, r.protocolo); },
    onError: (e) => toast.error(e.message),
  });

  const precisaCondominio = modoEscritorio || condominios.length > 1;
  const valido = !!area && !!assunto && titulo.trim().length >= 3 && descricao.trim().length >= 5 && (!precisaCondominio || !!condominioId);

  const enviar = () => {
    if (!area || !valido) return;
    abrir.mutate({
      condominioId: condominioId ? Number(condominioId) : undefined,
      area, assunto, titulo, descricao, unidade: unidade || null,
      prioridade: urgente ? "urgente" : "normal",
      canal: modoEscritorio ? canal : undefined,
      anexos: arquivos.map((a) => ({ nome: a.nome, base64: a.base64 })),
    });
  };

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && !abrir.isPending && onFechar()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{modoEscritorio ? "Registrar chamado do condomínio" : "Abrir chamado"}</DialogTitle>
          <DialogDescription>
            {modoEscritorio
              ? "Use para registrar um pedido que chegou por WhatsApp, telefone ou e-mail. O condomínio recebe o protocolo por e-mail."
              : "Escolha a área, descreva o que precisa e, se tiver, anexe documentos. Você acompanha tudo por aqui e recebe os avisos por e-mail."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {precisaCondominio && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="campo-condominio">Condomínio</Label>
                <Select value={condominioId} onValueChange={setCondominioId}>
                  <SelectTrigger id="campo-condominio"><SelectValue placeholder="Escolha o condomínio" /></SelectTrigger>
                  <SelectContent>
                    {condominios.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {modoEscritorio && (
                <div className="space-y-1.5">
                  <Label htmlFor="campo-chegou-por">Chegou por</Label>
                  <Select value={canal} onValueChange={(v) => setCanal(v as CanalChamado)}>
                    <SelectTrigger id="campo-chegou-por"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {(Object.keys(CANAIS_CHAMADO) as CanalChamado[]).filter((c) => c !== "portal").map((c) => (
                        <SelectItem key={c} value={c}>{CANAIS_CHAMADO[c]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Área</Label>
            <div className="grid gap-2 sm:grid-cols-3">
              {(Object.keys(AREAS_CHAMADO) as AreaChamado[]).map((id) => {
                const Icone = ICONES[id];
                const ativo = area === id;
                return (
                  <button key={id} type="button" onClick={() => { setArea(id); setAssunto(""); }}
                    className={`rounded-lg border p-3 text-left transition ${ativo ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50"}`}>
                    <div className="flex items-center gap-2 font-medium"><Icone className="h-4 w-4 shrink-0" />{AREAS_CHAMADO[id].label}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{AREAS_CHAMADO[id].descricao}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {area && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="campo-assunto">Assunto</Label>
                <Select value={assunto} onValueChange={setAssunto}>
                  <SelectTrigger id="campo-assunto"><SelectValue placeholder="Escolha o assunto" /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(AREAS_CHAMADO[area].assuntos).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Unidade <span className="text-muted-foreground font-normal">(opcional)</span></Label>
                <Input value={unidade} onChange={(e) => setUnidade(e.target.value)} placeholder="Ex.: Bloco B, apto 302" maxLength={60} />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="campo-resumo">Resumo</Label>
            <Input id="campo-resumo" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200}
              placeholder="Ex.: Notificação para o morador do apto 302 sobre barulho" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="campo-descricao">Descrição</Label>
            <Textarea id="campo-descricao" value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={6} maxLength={10000}
              placeholder="Conte o que aconteceu, o que você precisa e até quando, se houver prazo." />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Switch id="urgente" checked={urgente} onCheckedChange={setUrgente} />
              <Label htmlFor="urgente" className="cursor-pointer">Urgente</Label>
              <span className="text-xs text-muted-foreground">só para o que não pode esperar</span>
            </div>
            <div>
              <input ref={inputArquivo} type="file" multiple accept={EXTENSOES_ACEITAS} className="hidden"
                onChange={async (e) => { setArquivos(await lerArquivos(e.target.files, arquivos)); e.target.value = ""; }} />
              <Button type="button" variant="outline" size="sm" onClick={() => inputArquivo.current?.click()}>
                <Paperclip className="mr-1 h-4 w-4" />Anexar arquivos
              </Button>
            </div>
          </div>
          <ListaArquivos arquivos={arquivos} onRemover={(i) => setArquivos(arquivos.filter((_, j) => j !== i))} />
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onFechar} disabled={abrir.isPending}>Cancelar</Button>
          <Button onClick={enviar} disabled={!valido || abrir.isPending}>
            {abrir.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {modoEscritorio ? "Registrar chamado" : "Enviar chamado"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
