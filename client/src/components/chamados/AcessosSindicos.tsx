import { useState } from "react";
import { toast } from "sonner";
import { Loader2, MailPlus, Send, UserPlus } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dataHora } from "./comum";

export function AcessosSindicos({ condominios }: { condominios: { id: number; name: string }[] }) {
  const utils = trpc.useUtils();
  const acessos = trpc.chamados.acessos.useQuery();
  const [novo, setNovo] = useState(false);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [selecionados, setSelecionados] = useState<number[]>([]);

  const convidar = trpc.chamados.convidarSindico.useMutation({
    onSuccess: (r) => {
      if (r.conviteEnviado) toast.success("Acesso criado e convite enviado por e-mail.");
      else toast.warning(`Acesso criado, mas o e-mail não saiu: ${r.erro ?? "erro"}. Use “Reenviar convite”.`);
      setNovo(false);
      void utils.chamados.acessos.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const reenviar = trpc.chamados.reenviarConvite.useMutation({
    onSuccess: () => { toast.success("Convite reenviado."); void utils.chamados.acessos.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const abrirNovo = () => { setNome(""); setEmail(""); setSelecionados([]); setNovo(true); };
  const alternar = (id: number) => setSelecionados((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="text-base">Acessos dos síndicos ao portal</CardTitle>
          <CardDescription>
            O convite chega por e-mail com um link para o síndico criar a própria senha (válido por 72 horas).
            Com o acesso, ele abre e acompanha chamados e vê a inadimplência dos seus condomínios.
          </CardDescription>
        </div>
        <Button onClick={abrirNovo}><UserPlus className="mr-1 h-4 w-4" />Convidar síndico</Button>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nome</TableHead>
              <TableHead>E-mail</TableHead>
              <TableHead>Condomínios</TableHead>
              <TableHead>Último acesso</TableHead>
              <TableHead>Último convite</TableHead>
              <TableHead className="w-40" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {acessos.isLoading ? (
              <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">Carregando…</TableCell></TableRow>
            ) : !acessos.data?.length ? (
              <TableRow><TableCell colSpan={6} className="py-10 text-center text-muted-foreground">Nenhum síndico cadastrado ainda. Clique em “Convidar síndico”.</TableCell></TableRow>
            ) : acessos.data.map((u) => (
              <TableRow key={u.id}>
                <TableCell className="font-medium">
                  {u.name}
                  {u.isPrimaryAdmin === 1 && <Badge variant="outline" className="ml-2">Login do condomínio</Badge>}
                  {u.isActive !== 1 && <Badge variant="outline" className="ml-2 text-muted-foreground">Inativo</Badge>}
                </TableCell>
                <TableCell className="text-sm">{u.email}</TableCell>
                <TableCell className="text-sm">{u.condominios.map((c) => c.nome).join(", ") || "—"}</TableCell>
                <TableCell className="text-xs">{u.lastSignedIn && new Date(u.lastSignedIn).getTime() - new Date(u.createdAt).getTime() > 60_000 ? dataHora(u.lastSignedIn) : "Nunca entrou"}</TableCell>
                <TableCell className="text-xs">{dataHora(u.ultimoConvite)}</TableCell>
                <TableCell>
                  {u.emailValido && u.isActive === 1 && (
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

      <Dialog open={novo} onOpenChange={(v) => !v && !convidar.isPending && setNovo(false)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Convidar síndico</DialogTitle>
            <DialogDescription>Cria o acesso de síndico e envia o convite por e-mail. Um síndico profissional pode ter vários condomínios.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5"><Label>Nome</Label><Input value={nome} onChange={(e) => setNome(e.target.value)} /></div>
            <div className="space-y-1.5"><Label>E-mail</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div className="space-y-1.5">
              <Label>Condomínios</Label>
              <div className="max-h-56 space-y-2 overflow-y-auto rounded-md border p-3">
                {condominios.map((c) => (
                  <label key={c.id} className="flex cursor-pointer items-center gap-2 text-sm">
                    <Checkbox checked={selecionados.includes(c.id)} onCheckedChange={() => alternar(c.id)} />{c.name}
                  </label>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNovo(false)} disabled={convidar.isPending}>Cancelar</Button>
            <Button disabled={convidar.isPending || nome.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(email.trim()) || !selecionados.length}
              onClick={() => convidar.mutate({ nome: nome.trim(), email: email.trim(), condominioIds: selecionados })}>
              {convidar.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MailPlus className="mr-1 h-4 w-4" />}
              Criar acesso e enviar convite
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
