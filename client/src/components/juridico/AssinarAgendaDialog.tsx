import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CalendarPlus, Copy, Loader2, ShieldOff } from "lucide-react";
import { toast } from "sonner";

/** Gera o link pessoal da agenda e ensina a assinar no Outlook / Microsoft 365. */
export function AssinarAgendaDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const status = trpc.agendaJuridica.status.useQuery(undefined, { enabled: open });
  const [url, setUrl] = useState<string | null>(null);
  const gerar = trpc.agendaJuridica.gerarLink.useMutation({
    onSuccess: r => { setUrl(r.url); status.refetch(); },
    onError: e => toast.error(e.message),
  });
  const revogar = trpc.agendaJuridica.revogar.useMutation({
    onSuccess: () => { setUrl(null); status.refetch(); toast.success("Link desativado. O Outlook deixa de receber atualizações."); },
    onError: e => toast.error(e.message),
  });
  const copiar = async () => {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    toast.success("Link copiado");
  };

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarPlus className="h-5 w-5 text-sky-600" /> Ver a agenda no Outlook (Microsoft 365)
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <p className="text-muted-foreground">
            Suas tarefas, prazos fatais e audiências aparecem como um calendário extra no Outlook, no
            computador e no celular. O Outlook atualiza sozinho de tempos em tempos (pode levar algumas horas).
          </p>
          {url ? (
            <div className="space-y-2">
              <div className="flex gap-2">
                <Input readOnly value={url} className="font-mono text-xs" onFocus={e => e.target.select()} />
                <Button aria-label="Copiar" variant="outline" onClick={copiar}><Copy className="h-4 w-4" /></Button>
              </div>
              <p className="text-xs text-amber-700 dark:text-amber-300">Guarde este link só para você: quem tiver o link vê sua agenda. Ele não aparece de novo.</p>
            </div>
          ) : (
            <Button onClick={() => gerar.mutate()} disabled={gerar.isPending}>
              {gerar.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              {status.data?.ativo ? "Gerar novo link (o anterior para de funcionar)" : "Gerar meu link"}
            </Button>
          )}
          <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>No Outlook na web, abra <b>Calendário</b> e clique em <b>Adicionar calendário</b>.</li>
            <li>Escolha <b>Assinar da Web</b>, cole o link e dê o nome “Agenda jurídica”.</li>
            <li>Clique em <b>Importar</b>. O calendário aparece também no app do celular.</li>
          </ol>
          {status.data?.ativo && (
            <div className="flex items-center justify-between rounded-md border p-2 text-xs text-muted-foreground">
              <span>
                Link ativo
                {status.data.ultimoAcessoEm
                  ? ` · última leitura do Outlook em ${new Date(status.data.ultimoAcessoEm).toLocaleString("pt-BR")}`
                  : " · ainda não lido pelo Outlook"}
              </span>
              <Button variant="ghost" size="sm" className="h-7 text-rose-600" onClick={() => revogar.mutate()} disabled={revogar.isPending}>
                <ShieldOff className="mr-1 h-3.5 w-3.5" /> Desativar
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
