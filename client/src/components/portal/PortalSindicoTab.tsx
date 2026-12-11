import { useState } from "react";
import { toast } from "sonner";
import { KeyRound, Loader2, MailPlus, RotateCcw, Send, UserMinus, UserPlus } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SituacaoAcessoBadge, dataCurta, pareceEmail, resumoErroEmail, situacaoExibida } from "./situacao";

type Resultado = {
  acao: "criado" | "vinculado" | "reativado" | "ja_tinha";
  email: { sucesso: boolean; erro?: string; tipo: "convite" | "aviso" | "nenhum" };
};

export function mensagemResultado(r: Resultado, nome: string) {
  const falhou = r.email.tipo !== "nenhum" && !r.email.sucesso;
  if (falhou) {
    toast.warning(`Acesso liberado para ${nome}, mas o e-mail não saiu (${resumoErroEmail(r.email.erro)}). Confira a Configuração de E-mail e use “Reenviar convite”.`);
    return;
  }
  const textos: Record<Resultado["acao"], string> = {
    criado: `Acesso criado. ${nome} recebeu o convite por e-mail para criar a senha.`,
    vinculado: r.email.tipo === "convite"
      ? `Condomínio incluído no acesso de ${nome} e convite enviado.`
      : `Condomínio incluído no acesso de ${nome}. Avisamos por e-mail.`,
    reativado: `Acesso de ${nome} reativado${r.email.tipo === "convite" ? " e convite enviado" : ""}.`,
    ja_tinha: r.email.tipo === "convite" ? `${nome} já tinha acesso. Reenviamos o convite.` : `${nome} já tem acesso a este condomínio.`,
  };
  (r.acao === "ja_tinha" && r.email.tipo === "nenhum" ? toast.info : toast.success)(textos[r.acao]);
}

/**
 * Quem acessa o portal por este condomínio. Fica dentro do <form> do cadastro:
 * todos os botões são type="button" e Enter não envia o cadastro.
 */
export function PortalSindicoTab({ condominioId, responsavel }: {
  condominioId: number;
  responsavel: { nome: string; email: string };
}) {
  const utils = trpc.useUtils();
  const acessos = trpc.portalSindico.acessos.useQuery({ condominioId });
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [remover, setRemover] = useState<{ id: number; name: string | null; outros: string[] } | null>(null);

  const atualizar = () => {
    void utils.portalSindico.acessos.invalidate({ condominioId });
    void utils.portalSindico.todos.invalidate();
  };
  const dar = trpc.portalSindico.darAcesso.useMutation({
    onSuccess: (r, v) => { mensagemResultado(r, v.nome); setNome(""); setEmail(""); atualizar(); },
    onError: (e) => toast.error(e.message),
  });
  const reenviar = trpc.portalSindico.reenviarConvite.useMutation({
    onSuccess: () => { toast.success("Convite reenviado."); atualizar(); },
    onError: (e) => toast.error(e.message),
  });
  const tirar = trpc.portalSindico.removerAcesso.useMutation({
    onSuccess: (r) => {
      toast.success(r.desativado ? "Acesso removido e desativado." : "Acesso a este condomínio removido.");
      setRemover(null); atualizar();
    },
    onError: (e) => toast.error(e.message),
  });

  const lista = acessos.data ?? [];
  const emailsNaLista = new Set(lista.filter((u) => u.situacao !== "desativado").map((u) => (u.email ?? "").toLowerCase()));
  const sugerirResponsavel = responsavel.nome.trim().length >= 2 && pareceEmail(responsavel.email)
    && !emailsNaLista.has(responsavel.email.trim().toLowerCase());
  const podeEnviar = nome.trim().length >= 2 && pareceEmail(email) && !dar.isPending;
  const enviar = () => podeEnviar && dar.mutate({ condominioId, nome: nome.trim(), email: email.trim() });
  const semSubmit = (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); enviar(); } };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="flex items-center gap-2 text-base font-semibold">
          <KeyRound className="h-4 w-4 text-primary" />Quem acessa o portal
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Cada síndico entra com o próprio e-mail e senha. Um síndico profissional usa o mesmo acesso para todos os condomínios dele.
        </p>
      </div>

      <div className="divide-y rounded-lg border">
        {acessos.isLoading ? (
          <p className="p-4 text-sm text-muted-foreground">Carregando…</p>
        ) : !lista.length ? (
          <p className="p-4 text-sm text-muted-foreground">Ninguém acessa o portal por este condomínio ainda.</p>
        ) : lista.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{u.name || "Sem nome"}</span>
                {situacaoExibida(u) && <SituacaoAcessoBadge situacao={situacaoExibida(u)!} />}
                {u.isPrimaryAdmin && <Badge variant="outline" className="text-xs">Login compartilhado (antigo)</Badge>}
              </div>
              <p className="truncate text-sm text-muted-foreground">{u.email}</p>
              <p className="text-xs text-muted-foreground">
                {u.ultimoAcesso ? `Último acesso: ${dataCurta(u.ultimoAcesso)}` : u.ultimoConvite ? `Convite enviado em ${dataCurta(u.ultimoConvite)}` : "Nunca entrou"}
                {u.outrosCondominios.length > 0 && ` · Também acessa: ${u.outrosCondominios.join(", ")}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {u.situacao === "desativado" ? (
                u.emailValido && (
                  <Button type="button" size="sm" variant="outline" disabled={dar.isPending}
                    onClick={() => dar.mutate({ condominioId, nome: u.name || "Síndico", email: u.email! })}>
                    <RotateCcw className="mr-1 h-3.5 w-3.5" />Reativar
                  </Button>
                )
              ) : (
                <>
                  {u.emailValido && u.situacao !== "ativo" && (
                    <Button type="button" size="sm" variant="outline" disabled={reenviar.isPending} onClick={() => reenviar.mutate({ userId: u.id })}>
                      <Send className="mr-1 h-3.5 w-3.5" />{u.ultimoConvite ? "Reenviar convite" : "Enviar convite"}
                    </Button>
                  )}
                  <Button type="button" size="sm" variant="ghost" className="text-destructive hover:text-destructive"
                    onClick={() => setRemover({ id: u.id, name: u.name, outros: u.outrosCondominios })}>
                    <UserMinus className="mr-1 h-3.5 w-3.5" />Remover acesso
                  </Button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {sugerirResponsavel && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
          <p className="text-sm">
            O responsável cadastrado é <strong>{responsavel.nome}</strong> ({responsavel.email}).
          </p>
          <Button type="button" size="sm" disabled={dar.isPending}
            onClick={() => dar.mutate({ condominioId, nome: responsavel.nome.trim(), email: responsavel.email.trim() })}>
            {dar.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <MailPlus className="mr-1 h-4 w-4" />}
            Convidar {responsavel.nome.trim().split(/\s+/)[0]}
          </Button>
        </div>
      )}

      <div className="rounded-lg border p-4">
        <h4 className="flex items-center gap-2 text-sm font-semibold"><UserPlus className="h-4 w-4" />Dar acesso a outra pessoa</h4>
        <p className="mb-3 mt-1 text-xs text-muted-foreground">
          Se o e-mail já tem acesso a outro condomínio, este é incluído no mesmo login. Se for novo, enviamos um convite para criar a senha (vale 72 horas).
        </p>
        <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="portal-nome">Nome</Label>
            <Input id="portal-nome" value={nome} onChange={(e) => setNome(e.target.value)} onKeyDown={semSubmit} placeholder="Nome completo" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="portal-email">E-mail</Label>
            <Input id="portal-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={semSubmit} placeholder="sindico@email.com" />
          </div>
          <Button type="button" disabled={!podeEnviar} onClick={enviar}>
            {dar.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <MailPlus className="mr-1 h-4 w-4" />}
            Dar acesso
          </Button>
        </div>
      </div>

      <AlertDialog open={!!remover} onOpenChange={(v) => !v && !tirar.isPending && setRemover(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover o acesso de {remover?.name || "síndico"}?</AlertDialogTitle>
            <AlertDialogDescription>
              {remover?.outros.length
                ? `Deixa de ver este condomínio, mas continua entrando no portal para: ${remover.outros.join(", ")}.`
                : "Este é o único condomínio deste acesso: o login no portal será desativado. Dá para reativar depois por aqui."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={tirar.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={tirar.isPending} className="bg-destructive text-white hover:bg-destructive/90"
              onClick={(e) => { e.preventDefault(); if (remover) tirar.mutate({ condominioId, userId: remover.id }); }}>
              {tirar.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Remover acesso
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
