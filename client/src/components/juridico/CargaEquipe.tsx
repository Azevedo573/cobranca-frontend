import { Link } from "wouter";
import { Users2, KanbanSquare } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { POLLING_TRABALHO, type Prioridade } from "./trabalho";

type Props = {
  condominioId?: number;
  prioridade: Prioridade | "todas";
  /** "" = todos, "sem" = sem responsável, ou o id da pessoa */
  selecionado: string;
  onSelecionar: (responsavel: string) => void;
  /** Só o admin pode abrir o quadro pessoal (Kanban) de outra pessoa. */
  podeVerQuadro: boolean;
};

const DIA = 24 * 60 * 60 * 1000;

function diasParado(ultima: Date | string | null, agora = Date.now()) {
  if (!ultima) return null;
  const t = new Date(ultima).getTime();
  return Number.isNaN(t) ? null : Math.floor((agora - t) / DIA);
}

function Num({ v, alerta }: { v: number; alerta?: "vermelho" | "ambar" }) {
  if (!v) return <span className="text-muted-foreground/50">0</span>;
  const cor =
    alerta === "vermelho"
      ? "font-semibold text-rose-600"
      : alerta === "ambar"
        ? "font-semibold text-amber-600"
        : "text-foreground";
  return <span className={cor}>{v}</span>;
}

/**
 * Painel "Carga por pessoa": quanto trabalho está com cada responsável, com totais do servidor
 * (não depende da página carregada). Clicar numa linha filtra as tarefas da aba Equipe.
 */
export function CargaEquipe({
  condominioId,
  prioridade,
  selecionado,
  onSelecionar,
  podeVerQuadro,
}: Props) {
  const carga = trpc.juridicoDemandas.tarefas.cargaPorPessoa.useQuery(
    { condominioId, prioridade },
    POLLING_TRABALHO
  );
  const linhas = carga.data ?? [];
  const total = linhas.reduce(
    (acc, l) => ({
      abertas: acc.abertas + l.abertas,
      atrasadas: acc.atrasadas + l.atrasadas,
      revisao: acc.revisao + l.emRevisao,
    }),
    { abertas: 0, atrasadas: 0, revisao: 0 }
  );

  return (
    <section
      aria-label="Carga por pessoa"
      className="rounded-xl border border-border bg-card"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Users2 className="h-4 w-4 text-indigo-600" />
          Carga por pessoa
        </h2>
        <p className="text-xs text-muted-foreground">
          {total.abertas} em aberto · {total.atrasadas} atrasada(s) ·{" "}
          {total.revisao} em revisão · clique numa pessoa para ver as tarefas
          dela
        </p>
      </header>
      {carga.isError ? (
        <p role="alert" className="p-4 text-sm text-rose-700 dark:text-rose-300">
          {carga.error.message}
        </p>
      ) : carga.isLoading ? (
        <p role="status" className="p-4 text-sm text-muted-foreground">
          Calculando carga da equipe…
        </p>
      ) : !linhas.length ? (
        <p className="p-4 text-sm text-muted-foreground">
          Nenhuma tarefa aberta ou concluída nos últimos 30 dias neste recorte.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-2 text-left font-medium">Pessoa</th>
                <th className="px-2 py-2 text-right font-medium">A fazer</th>
                <th className="px-2 py-2 text-right font-medium">
                  Em andamento
                </th>
                <th className="px-2 py-2 text-right font-medium">Em revisão</th>
                <th className="px-2 py-2 text-right font-medium">Bloqueadas</th>
                <th className="px-2 py-2 text-right font-medium">Atrasadas</th>
                <th className="px-2 py-2 text-right font-medium">Vence hoje</th>
                <th className="px-2 py-2 text-right font-medium">
                  Próx. 7 dias
                </th>
                <th className="px-2 py-2 text-right font-medium">
                  Concluídas 7d / 30d
                </th>
                <th className="px-4 py-2 text-left font-medium">
                  Última movimentação
                </th>
              </tr>
            </thead>
            <tbody>
              {linhas.map(l => {
                const chave =
                  l.responsavelId == null ? "sem" : String(l.responsavelId);
                const ativo = selecionado === chave;
                const parado = diasParado(l.ultimaAtividade);
                const semMovimento = l.abertas > 0 && parado != null && parado >= 7;
                return (
                  <tr
                    key={chave}
                    tabIndex={0}
                    aria-selected={ativo}
                    onClick={() => onSelecionar(ativo ? "" : chave)}
                    onKeyDown={e => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelecionar(ativo ? "" : chave);
                      }
                    }}
                    className={`cursor-pointer border-t border-border hover:bg-indigo-500/10 focus:outline-none focus-visible:bg-indigo-500/10 ${
                      ativo ? "bg-indigo-50 dark:bg-indigo-500/15" : ""
                    }`}
                  >
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={
                            l.responsavelId == null
                              ? "italic text-amber-700 dark:text-amber-300"
                              : "font-medium text-foreground"
                          }
                        >
                          {l.responsavelNome}
                        </span>
                        {podeVerQuadro && l.responsavelId != null && (
                          <Link
                            href={`/admin/juridico/kanban?responsavel=${l.responsavelId}`}
                            onClick={e => e.stopPropagation()}
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-indigo-600 hover:bg-indigo-100"
                            title="Abrir o quadro (Kanban) desta pessoa"
                          >
                            <KanbanSquare className="h-3 w-3" />
                            Ver quadro
                          </Link>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right">
                      <Num v={l.pendentes} />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <Num v={l.emAndamento} />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <Num v={l.emRevisao} />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <Num v={l.bloqueadas} alerta="ambar" />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <Num v={l.atrasadas} alerta="vermelho" />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <Num v={l.vencemHoje} alerta="ambar" />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <Num v={l.vencem7dias} />
                    </td>
                    <td className="px-2 py-2 text-right text-muted-foreground">
                      {l.concluidas7dias} / {l.concluidas30dias}
                    </td>
                    <td className="px-4 py-2 text-xs">
                      {parado == null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <span
                          className={
                            semMovimento ? "font-medium text-amber-700 dark:text-amber-300" : "text-muted-foreground"
                          }
                          title={
                            semMovimento
                              ? "Tem tarefas abertas sem movimentação há uma semana ou mais"
                              : undefined
                          }
                        >
                          {parado === 0 ? "hoje" : `há ${parado} dia(s)`}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
        Totais calculados no servidor para toda a equipe que você gerencia
        (filtros de condomínio e prioridade aplicados). Número de tarefas não
        mede esforço nem qualidade.
      </p>
    </section>
  );
}
