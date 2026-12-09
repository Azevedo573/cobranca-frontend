import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Loader2, RefreshCw, TrendingUp } from "lucide-react";

function mesAno(mes: string | null) {
  return mes ? `${mes.slice(5, 7)}/${mes.slice(0, 4)}` : "—";
}

const situacaoBadge: Record<string, { label: string; className: string }> = {
  ok: { label: "Atualizado", className: "bg-green-100 text-green-800 border-green-300" },
  desatualizada: { label: "Desatualizado", className: "bg-amber-100 text-amber-900 border-amber-300" },
  vazia: { label: "Sem dados", className: "bg-red-100 text-red-800 border-red-300" },
};

/** Administração dos índices oficiais de correção monetária (Banco Central). */
export default function IndicesCorrecao() {
  const utils = trpc.useUtils();
  const { data: status, isLoading, error } = trpc.indices.status.useQuery();
  const sincronizar = trpc.indices.sincronizar.useMutation({
    onSuccess: ({ resultados }) => {
      const erros = resultados.filter((r) => r.erro);
      const novos = resultados.reduce((s, r) => s + r.inseridos + r.atualizados, 0);
      if (erros.length) toast.error(`Falha em ${erros.map((e) => e.indice).join(", ")}: ${erros[0].erro}`);
      else toast.success(novos ? `${novos} mês(es) de índice gravados.` : "Índices já estavam em dia.");
      utils.indices.invalidate();
      utils.cobrancas.invalidate();
    },
    onError: (e) => toast.error(e.message || "Erro ao sincronizar índices."),
  });

  return (
    <div className="container mx-auto max-w-4xl space-y-6 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <TrendingUp className="h-6 w-6" /> Índices de correção monetária
          </h1>
          <p className="text-sm text-muted-foreground">
            Variações mensais do IPCA, IGP-M, INPC e IGP-DI obtidas do Banco Central. A VPS atualiza
            automaticamente todos os dias; use o botão para atualizar agora.
          </p>
        </div>
        <Button onClick={() => sincronizar.mutate()} disabled={sincronizar.isPending}>
          {sincronizar.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
          Atualizar índices agora
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Situação</CardTitle>
          <CardDescription>
            Condomínios com “correção automática” ativa usam o índice escolhido no cadastro. Sem índices
            carregados, a correção fica zerada.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : error ? (
            <p className="text-sm text-destructive">Erro ao carregar: {error.message}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Índice</TableHead>
                  <TableHead>Meses carregados</TableHead>
                  <TableHead>Primeiro mês</TableHead>
                  <TableHead>Último mês</TableHead>
                  <TableHead>Situação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {status?.map((s) => (
                  <TableRow key={s.indice}>
                    <TableCell className="font-medium">{s.indice}</TableCell>
                    <TableCell>{s.meses}</TableCell>
                    <TableCell>{mesAno(s.primeiroMes)}</TableCell>
                    <TableCell>{mesAno(s.ultimoMes)}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={situacaoBadge[s.situacao]?.className}>
                        {situacaoBadge[s.situacao]?.label ?? s.situacao}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
