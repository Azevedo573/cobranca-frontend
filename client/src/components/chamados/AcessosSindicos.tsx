import { toast } from "sonner";
import { Link } from "wouter";
import { Send } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SituacaoAcessoBadge, dataCurta, situacaoExibida } from "@/components/portal/situacao";

/** Visão geral de quem acessa o portal. O acesso é dado/retirado no cadastro de cada condomínio. */
export function AcessosSindicos() {
  const utils = trpc.useUtils();
  const acessos = trpc.portalSindico.todos.useQuery();
  const reenviar = trpc.portalSindico.reenviarConvite.useMutation({
    onSuccess: () => { toast.success("Convite reenviado."); void utils.portalSindico.todos.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Acessos dos síndicos ao portal</CardTitle>
        <CardDescription>
          Visão geral. Para dar ou retirar acesso, abra o condomínio e use a aba <strong>Portal do síndico</strong>.
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Síndico</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>Condomínios</TableHead>
              <TableHead>Último acesso</TableHead>
              <TableHead className="w-40" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {acessos.isLoading ? (
              <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Carregando…</TableCell></TableRow>
            ) : !acessos.data?.length ? (
              <TableRow><TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                Nenhum síndico com acesso ainda. Abra um condomínio em <Link href="/admin/condominios" className="underline">Condomínios</Link> e use a aba “Portal do síndico”.
              </TableCell></TableRow>
            ) : acessos.data.map((u) => (
              <TableRow key={u.id}>
                <TableCell className="whitespace-normal">
                  <div className="font-medium">{u.name}</div>
                  <div className="text-xs text-muted-foreground">{u.email}</div>
                  {u.isPrimaryAdmin && <Badge variant="outline" className="mt-1">Login compartilhado (antigo)</Badge>}
                </TableCell>
                <TableCell>{situacaoExibida(u) ? <SituacaoAcessoBadge situacao={situacaoExibida(u)!} /> : <span className="text-xs text-muted-foreground">—</span>}</TableCell>
                <TableCell className="whitespace-normal text-sm">
                  {u.condominios.length ? u.condominios.map((c, i) => (
                    <span key={c.id}>{i > 0 && ", "}<Link href={`/admin/condominios/${c.id}`} className="underline-offset-2 hover:underline">{c.nome}</Link></span>
                  )) : "—"}
                </TableCell>
                <TableCell className="text-xs">{u.ultimoAcesso ? dataCurta(u.ultimoAcesso) : "Nunca entrou"}</TableCell>
                <TableCell>
                  {u.emailValido && u.situacao !== "ativo" && u.situacao !== "desativado" && (
                    <Button size="sm" variant="outline" disabled={reenviar.isPending} onClick={() => reenviar.mutate({ userId: u.id })}>
                      <Send className="mr-1 h-3 w-3" />{u.ultimoConvite ? "Reenviar convite" : "Enviar convite"}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
