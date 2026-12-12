import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Mail, Send, AlertTriangle } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const SITUACAO: Record<string, { label: string; cls: string }> = {
  enviar: { label: "Será enviado", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  sem_email: { label: "Sem e-mail", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  adiado: { label: "Próxima hora", cls: "bg-slate-50 text-slate-600 border-slate-200" },
  bloqueado_contato: { label: "Contato recente", cls: "bg-slate-50 text-slate-600 border-slate-200" },
};

const BOLETO: Record<string, string> = { emitido: "boleto emitido", expirado: "boleto expirado", sem_boleto: "sem boleto" };
function resumoBoletos(lista: string[]) {
  const n = new Map<string, number>();
  lista.forEach(s => n.set(s, (n.get(s) ?? 0) + 1));
  return Array.from(n, ([s, q]) => `${q > 1 ? `${q} × ` : ""}${BOLETO[s] ?? s}`).join(" · ");
}

/** Prévia obrigatória antes de enviar: mostra quem receberia cada etapa agora; só então permite enviar. */
export function ReguaExecucaoDialog({ regua, onClose }: { regua: { id: number; nome: string; ativa?: boolean }; onClose: () => void }) {
  const inativa = regua.ativa === false;
  const utils = trpc.useUtils();
  const simular = trpc.regua.simular.useMutation();
  const executar = trpc.regua.executar.useMutation({
    onSuccess: () => {
      toast.success("Envio iniciado. Os e-mails saem aos poucos (limite do Microsoft 365); acompanhe pelo histórico da régua.");
      utils.regua.list.invalidate();
      onClose();
    },
    onError: e => toast.error(e.message),
  });
  const [confirmado, setConfirmado] = useState(false);
  useEffect(() => { simular.mutate({ reguaId: regua.id }); }, [regua.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = simular.data;
  const aEnviar = d?.previa?.filter(p => p.situacao === "enviar") ?? [];
  const emails = aEnviar.filter(p => p.canal === "email").length;

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-4xl sm:max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Executar régua: {regua.nome}</DialogTitle>
          <DialogDescription>
            Prévia do que seria disparado agora. Nada foi enviado ainda.
            {inativa && <> <strong>Régua desativada:</strong> ative-a na lista para enviar.</>}
          </DialogDescription>
        </DialogHeader>
        {simular.isPending || !d && !simular.isError ? (
          <div className="flex items-center gap-2 py-10 justify-center text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Calculando prévia…</div>
        ) : simular.isError ? (
          <p role="alert" className="text-sm text-destructive">{simular.error.message}</p>
        ) : d && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[["E-mails a enviar", d.emailsEnviados], ["Sem e-mail cadastrado", d.semEmail], ["Ficam para a próxima hora", d.adiados],
                ["Bloqueados (contato recente)", d.bloqueadosContato], ["Sem boleto emitido (não enviados)", d.semBoletoEmitido ?? 0],
                ["Boleto pago ou cancelado (parados)", d.boletoPagoOuCancelado ?? 0]].map(([l, v]) => (
                <div key={l as string} className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{l}</p><p className="text-2xl font-semibold">{v as number}</p></div>
              ))}
            </div>
            {d.erros.length > 0 && (
              <div role="alert" className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" /><div>{d.erros.slice(0, 5).map((e, i) => <p key={i}>{e}</p>)}</div>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Cada devedor recebe uma única mensagem por etapa, listando todos os débitos. Dívidas antigas recebem só a etapa mais avançada já
              alcançada — as anteriores são marcadas como superadas e não serão enviadas depois.
            </p>
            {(d.previa?.length ?? 0) === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Nenhum disparo pendente para esta régua agora.</p>
            ) : (
              <div className="rounded-md border overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
                    <th className="px-3 py-2 text-left">Devedor</th><th className="px-3 py-2 text-left">Etapa</th><th className="px-3 py-2 text-left">Destinatário</th>
                    <th className="px-3 py-2 text-right">Débitos</th><th className="px-3 py-2 text-left">Situação</th>
                  </tr></thead>
                  <tbody>
                    {d.previa!.map((p, i) => (
                      <tr key={i} className="border-t">
                        <td className="px-3 py-2"><p className="font-medium">{p.devedorNome}</p><p className="text-xs text-muted-foreground">{p.condominio}</p></td>
                        <td className="px-3 py-2"><p>{p.etapa}</p><p className="text-xs text-muted-foreground">{p.canal} · {p.diasEtapa >= 0 ? `+${p.diasEtapa}` : p.diasEtapa}d</p></td>
                        <td className="px-3 py-2 text-xs">{p.destinatarios.join(", ") || "—"}</td>
                        <td className="px-3 py-2 text-right">{p.quantidadeDebitos} · {brl(p.valorTotal)}
                          {p.boletos?.length ? <p className="text-xs text-muted-foreground">{resumoBoletos(p.boletos)}</p> : null}</td>
                        <td className="px-3 py-2"><Badge variant="outline" className={SITUACAO[p.situacao]?.cls}>{SITUACAO[p.situacao]?.label ?? p.situacao}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {aEnviar.length > 0 && !inativa && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={confirmado} onChange={e => setConfirmado(e.target.checked)} />
                <span>Conferi a prévia e confirmo o envio de <strong>{aEnviar.length}</strong> disparo(s){emails ? <>, sendo <strong>{emails}</strong> e-mail(s) reais aos devedores</> : null}.</span>
              </label>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          <Button onClick={() => executar.mutate({ reguaId: regua.id })} disabled={inativa || !confirmado || !aEnviar.length || executar.isPending}>
            {executar.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Enviar agora
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Envia a etapa de e-mail com dados fictícios para um endereço de teste. */
export function TesteEmailEtapaDialog({ posicao, onClose }: { posicao: { id: number; titulo: string }; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const enviar = trpc.regua.enviarTesteEmail.useMutation({
    onSuccess: () => { toast.success(`E-mail de teste enviado para ${email}.`); onClose(); },
    onError: e => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Mail className="h-4 w-4" />Testar e-mail da etapa</DialogTitle>
          <DialogDescription>Envia "{posicao.titulo}" com dados fictícios, pelo Microsoft 365 configurado, para o endereço abaixo.</DialogDescription>
        </DialogHeader>
        <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="seu-email@exemplo.com.br" autoFocus
          className="h-9 w-full rounded-md border px-3 text-sm" onKeyDown={e => { if (e.key === "Enter" && email) enviar.mutate({ posicaoId: posicao.id, email }); }} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={!email || enviar.isPending} onClick={() => enviar.mutate({ posicaoId: posicao.id, email })}>
            {enviar.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Enviar teste
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
