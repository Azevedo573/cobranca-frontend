import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { trpc } from "@/lib/trpc";
import {
  DESCRICAO_TIPO_NO,
  LABEL_TIPO_NO,
  LIMITE_BOTOES,
  LIMITE_TEXTO_BOTAO,
  estiloMenuDoFluxo,
  menuCabeEmBotoes,
  TEXTOS_PADRAO,
  type ConteudoNo,
  type NoFluxo,
  type OpcaoLista,
  type TipoAcaoOpcao,
  type TipoNo,
} from "@shared/bot-fluxo";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";

const SEM = "__nenhum__";

const ACOES: Array<{ v: TipoAcaoOpcao; l: string }> = [
  { v: "CONTINUAR_NO", l: "Ir para um passo" },
  { v: "DIRECIONAR_FILA", l: "Fila de um departamento" },
  { v: "DIRECIONAR_ATENDENTE", l: "Atendente específico" },
  { v: "CRIAR_TAREFA", l: "Criar tarefa para a equipe" },
  { v: "ENVIAR_MENSAGEM", l: "Enviar mensagem" },
  { v: "VOLTAR_MENU", l: "Voltar ao menu principal" },
  { v: "ENCERRAR_ATENDIMENTO", l: "Encerrar" },
];

function Campo({ label, children, ajuda }: { label: string; children: React.ReactNode; ajuda?: string }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs font-medium">{label}</Label>
      {children}
      {ajuda && <p className="text-[11px] text-muted-foreground leading-snug">{ajuda}</p>}
    </div>
  );
}

function SeletorPasso({
  valor,
  onChange,
  nos,
  excluirId,
  placeholder = "Nenhum (encerra)",
}: {
  valor: number | null | undefined;
  onChange: (v: number | null) => void;
  nos: NoFluxo[];
  excluirId?: number;
  placeholder?: string;
}) {
  return (
    <Select value={valor != null ? String(valor) : SEM} onValueChange={(v) => onChange(v === SEM ? null : Number(v))}>
      <SelectTrigger className="h-8 text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={SEM}>{placeholder}</SelectItem>
        {nos
          .filter((n) => n.id !== excluirId && n.conteudo.tipo !== "inicio")
          .map((n) => (
            <SelectItem key={n.id} value={String(n.id)}>
              {n.titulo} · {LABEL_TIPO_NO[n.conteudo.tipo as TipoNo] ?? n.conteudo.tipo}
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  );
}

const MENSAGEM_VARIAVEIS = "Use {{nome}} para o primeiro nome do cliente.";

export function PainelPasso({
  no,
  nos,
  onChange,
  onTitulo,
  onExcluir,
}: {
  no: NoFluxo;
  nos: NoFluxo[];
  onChange: (c: ConteudoNo) => void;
  onTitulo: (t: string) => void;
  onExcluir: () => void;
}) {
  const { data: departamentos = [] } = trpc.atendimento.listarDepartamentos.useQuery(undefined, { staleTime: 60_000 });
  const { data: operadores = [] } = trpc.atendimento.listarOperadores.useQuery(undefined, { staleTime: 60_000 });
  const c = no.conteudo as any;
  const comBotoes = estiloMenuDoFluxo(nos) === "botoes";
  const set = (patch: Record<string, unknown>) => onChange({ ...c, ...patch });

  const proximo = (rotulo = "Depois deste passo, ir para") => (
    <Campo label={rotulo}>
      <SeletorPasso valor={c.proximoNoId} onChange={(v) => set({ proximoNoId: v })} nos={nos} excluirId={no.id} />
    </Campo>
  );

  const atualizarOpcao = (i: number, patch: Partial<OpcaoLista>) => {
    const opcoes = [...(c.opcoes ?? [])];
    opcoes[i] = { ...opcoes[i], ...patch };
    set({ opcoes });
  };
  const moverOpcao = (i: number, d: -1 | 1) => {
    const opcoes = [...(c.opcoes ?? [])];
    const j = i + d;
    if (j < 0 || j >= opcoes.length) return;
    [opcoes[i], opcoes[j]] = [opcoes[j], opcoes[i]];
    set({ opcoes });
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{LABEL_TIPO_NO[c.tipo as TipoNo] ?? c.tipo}</p>
        <p className="text-xs text-muted-foreground">{DESCRICAO_TIPO_NO[c.tipo as TipoNo]}</p>
      </div>
      <Campo label="Nome do passo (só aparece aqui)">
        <Input className="h-8 text-sm" value={no.titulo} maxLength={100} onChange={(e) => onTitulo(e.target.value)} />
      </Campo>

      {c.tipo === "inicio" && (
        <>
          <Campo label="Mensagem de boas-vindas (opcional)" ajuda={MENSAGEM_VARIAVEIS}>
            <Textarea rows={3} className="text-sm" value={c.texto ?? ""} onChange={(e) => set({ texto: e.target.value })} />
          </Campo>
          <Campo
            label="Como mostrar os menus no WhatsApp"
            ajuda={`Botões: o cliente toca na opção (até ${LIMITE_BOTOES} opções com até ${LIMITE_TEXTO_BOTAO} letras; menus maiores vão numerados). Teste no seu celular antes de ligar; se os botões não aparecerem em algum aparelho, use a lista numerada.`}
          >
            <Select value={c.estiloMenu === "numeros" ? "numeros" : "botoes"} onValueChange={(v) => set({ estiloMenu: v as "botoes" | "numeros" })}>
              <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="botoes">Botões de toque</SelectItem>
                <SelectItem value="numeros">Lista numerada (cliente digita o número)</SelectItem>
              </SelectContent>
            </Select>
          </Campo>
          {proximo("Primeiro passo")}
        </>
      )}

      {c.tipo === "mensagem" && (
        <>
          <Campo label="Mensagem" ajuda={MENSAGEM_VARIAVEIS}>
            <Textarea rows={5} className="text-sm" value={c.texto ?? ""} onChange={(e) => set({ texto: e.target.value })} />
          </Campo>
          {proximo()}
        </>
      )}

      {c.tipo === "lista_opcoes" && (
        <>
          <Campo
            label="Pergunta"
            ajuda={
              comBotoes
                ? menuCabeEmBotoes((c.opcoes ?? []).map((o: OpcaoLista) => o.titulo ?? ""))
                  ? "Vai com botões: o cliente toca na opção (ou digita o número)."
                  : `Vai como lista numerada: botões aceitam até ${LIMITE_BOTOES} opções com até ${LIMITE_TEXTO_BOTAO} letras.`
                : "As opções vão numeradas abaixo da pergunta. O cliente responde com o número."
            }
          >
            <Textarea rows={3} className="text-sm" value={c.mensagem ?? ""} onChange={(e) => set({ mensagem: e.target.value })} />
          </Campo>
          <div className="space-y-2">
            <Label className="text-xs font-medium">Opções</Label>
            {(c.opcoes ?? []).map((op: OpcaoLista, i: number) => (
              <div key={op.id + i} className="rounded-md border p-2 space-y-2 bg-muted/30">
                <div className="flex items-center gap-1">
                  <span className="text-xs font-semibold w-5">{i + 1}.</span>
                  <Input
                    className={`h-7 text-xs ${comBotoes && Array.from(op.titulo ?? "").length > LIMITE_TEXTO_BOTAO ? "border-amber-500" : ""}`}
                    value={op.titulo}
                    maxLength={80}
                    onChange={(e) => atualizarOpcao(i, { titulo: e.target.value })}
                    title={comBotoes ? `${Array.from(op.titulo ?? "").length}/${LIMITE_TEXTO_BOTAO} letras no botão` : undefined}
                  />
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => moverOpcao(i, -1)} disabled={i === 0} aria-label="Subir opção">
                    <ChevronUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => moverOpcao(i, 1)} disabled={i === c.opcoes.length - 1} aria-label="Descer opção">
                    <ChevronDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost" size="icon" className="h-7 w-7 text-destructive"
                    onClick={() => set({ opcoes: c.opcoes.filter((_: unknown, j: number) => j !== i) })}
                    disabled={c.opcoes.length <= 1}
                    aria-label="Remover opção"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <Select value={op.tipoAcao ?? "CONTINUAR_NO"} onValueChange={(v) => atualizarOpcao(i, { tipoAcao: v as TipoAcaoOpcao })}>
                  <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ACOES.map((a) => <SelectItem key={a.v} value={a.v}>{a.l}</SelectItem>)}
                  </SelectContent>
                </Select>
                {(!op.tipoAcao || op.tipoAcao === "CONTINUAR_NO") && (
                  <SeletorPasso valor={op.proximoNoId} onChange={(v) => atualizarOpcao(i, { proximoNoId: v })} nos={nos} excluirId={no.id} placeholder="Escolha o passo…" />
                )}
                {op.tipoAcao === "DIRECIONAR_FILA" && (
                  <Select value={op.filaDestinoId != null ? String(op.filaDestinoId) : SEM} onValueChange={(v) => atualizarOpcao(i, { filaDestinoId: v === SEM ? null : Number(v) })}>
                    <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={SEM}>Fila geral</SelectItem>
                      {(departamentos as any[]).map((d) => <SelectItem key={d.id} value={String(d.id)}>{d.nome}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
                {op.tipoAcao === "DIRECIONAR_ATENDENTE" && (
                  <Select value={op.atendenteDestinoId != null ? String(op.atendenteDestinoId) : SEM} onValueChange={(v) => atualizarOpcao(i, { atendenteDestinoId: v === SEM ? null : Number(v) })}>
                    <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={SEM}>Qualquer atendente</SelectItem>
                      {(operadores as any[]).map((o) => <SelectItem key={o.userId} value={String(o.userId)}>{o.nome}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
                {op.tipoAcao === "CRIAR_TAREFA" && (
                  <Input className="h-7 text-xs" placeholder={`Título: Solicitação pelo WhatsApp: ${op.titulo}`} value={op.tituloTarefa ?? ""} onChange={(e) => atualizarOpcao(i, { tituloTarefa: e.target.value })} />
                )}
                {op.tipoAcao === "ENCERRAR_ATENDIMENTO" && (
                  <Textarea rows={2} className="text-xs" placeholder="Mensagem de despedida (opcional)" value={op.mensagemEncerramento ?? ""} onChange={(e) => atualizarOpcao(i, { mensagemEncerramento: e.target.value })} />
                )}
                {(op.tipoAcao === "ENVIAR_MENSAGEM" || op.tipoAcao === "CRIAR_TAREFA" || op.tipoAcao === "DIRECIONAR_FILA" || op.tipoAcao === "DIRECIONAR_ATENDENTE") && (
                  <Textarea
                    rows={2}
                    className="text-xs"
                    placeholder={op.tipoAcao === "CRIAR_TAREFA" ? TEXTOS_PADRAO.tarefaCriada : "Mensagem para o cliente (opcional)"}
                    value={op.mensagemPersonalizada ?? ""}
                    onChange={(e) => atualizarOpcao(i, { mensagemPersonalizada: e.target.value })}
                  />
                )}
                {(op.tipoAcao === "ENVIAR_MENSAGEM" || op.tipoAcao === "CRIAR_TAREFA") && (
                  <SeletorPasso valor={op.proximoNoId} onChange={(v) => atualizarOpcao(i, { proximoNoId: v })} nos={nos} excluirId={no.id} placeholder="Depois: encerrar" />
                )}
              </div>
            ))}
            <Button
              variant="outline" size="sm" className="w-full h-7 text-xs gap-1"
              disabled={(c.opcoes ?? []).length >= 20}
              onClick={() => set({ opcoes: [...(c.opcoes ?? []), { id: `op_${Date.now().toString(36)}`, titulo: `Opção ${(c.opcoes?.length ?? 0) + 1}`, tipoAcao: "CONTINUAR_NO", proximoNoId: null }] })}
            >
              <Plus className="h-3 w-3" /> Adicionar opção
            </Button>
          </div>
        </>
      )}

      {c.tipo === "botoes" && (
        <>
          <Campo label="Pergunta">
            <Textarea rows={3} className="text-sm" value={c.texto ?? ""} onChange={(e) => set({ texto: e.target.value })} />
          </Campo>
          {(c.botoes ?? []).map((b: { label: string; proximoNoId: number | null }, i: number) => (
            <div key={i} className="rounded-md border p-2 space-y-2">
              <div className="flex gap-1">
                <Input className="h-7 text-xs" value={b.label} maxLength={40} onChange={(e) => { const botoes = [...c.botoes]; botoes[i] = { ...b, label: e.target.value }; set({ botoes }); }} />
                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" disabled={c.botoes.length <= 1} onClick={() => set({ botoes: c.botoes.filter((_: unknown, j: number) => j !== i) })} aria-label="Remover">
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
              <SeletorPasso valor={b.proximoNoId} onChange={(v) => { const botoes = [...c.botoes]; botoes[i] = { ...b, proximoNoId: v }; set({ botoes }); }} nos={nos} excluirId={no.id} />
            </div>
          ))}
          <Button variant="outline" size="sm" className="w-full h-7 text-xs" disabled={(c.botoes ?? []).length >= 10} onClick={() => set({ botoes: [...(c.botoes ?? []), { label: "Nova", proximoNoId: null }] })}>
            <Plus className="h-3 w-3" /> Adicionar
          </Button>
        </>
      )}

      {c.tipo === "transferir" && (
        <>
          <Campo label="Mensagem ao transferir (opcional)">
            <Textarea rows={3} className="text-sm" value={c.mensagem ?? ""} onChange={(e) => set({ mensagem: e.target.value })} />
          </Campo>
          <Campo label="Fila de destino">
            <Select value={c.departamentoId != null ? String(c.departamentoId) : SEM} onValueChange={(v) => set({ departamentoId: v === SEM ? null : Number(v) })}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM}>Fila geral</SelectItem>
                {(departamentos as any[]).map((d) => <SelectItem key={d.id} value={String(d.id)}>{d.nome}</SelectItem>)}
              </SelectContent>
            </Select>
          </Campo>
        </>
      )}

      {c.tipo === "encerrar" && (
        <Campo label="Mensagem de despedida (opcional)">
          <Textarea rows={3} className="text-sm" value={c.mensagem ?? ""} onChange={(e) => set({ mensagem: e.target.value })} />
        </Campo>
      )}

      {c.tipo === "identificar_devedor" && (
        <>
          <div className="flex items-center justify-between gap-2 rounded-md border p-2">
            <div>
              <p className="text-xs font-medium">Reconhecer pelo telefone</p>
              <p className="text-[11px] text-muted-foreground">Se o número estiver no cadastro do devedor, não pede CPF.</p>
            </div>
            <Switch checked={c.usarTelefone !== false} onCheckedChange={(v) => set({ usarTelefone: v })} />
          </div>
          <Campo label="Pedido de CPF">
            <Textarea rows={2} className="text-xs" placeholder={TEXTOS_PADRAO.pedirCpf} value={c.mensagemCpf ?? ""} onChange={(e) => set({ mensagemCpf: e.target.value })} />
          </Campo>
          <div className="flex items-center justify-between gap-2 rounded-md border p-2">
            <div>
              <p className="text-xs font-medium">Pedir também a unidade</p>
              <p className="text-[11px] text-muted-foreground">Desligado: basta o CPF. Ligado: depois do CPF pede apartamento/bloco para confirmar (mais seguro).</p>
            </div>
            <Switch checked={c.pedirUnidade === true} onCheckedChange={(v) => set({ pedirUnidade: v })} />
          </div>
          {c.pedirUnidade === true && (
            <Campo label="Pedido da unidade">
              <Textarea rows={2} className="text-xs" placeholder={TEXTOS_PADRAO.pedirUnidade} value={c.mensagemUnidade ?? ""} onChange={(e) => set({ mensagemUnidade: e.target.value })} />
            </Campo>
          )}
          <Campo label="Quando encontrar" ajuda={MENSAGEM_VARIAVEIS}>
            <Textarea rows={2} className="text-xs" placeholder={TEXTOS_PADRAO.identificado} value={c.mensagemIdentificado ?? ""} onChange={(e) => set({ mensagemIdentificado: e.target.value })} />
          </Campo>
          {proximo("Identificado: ir para")}
          <Campo label="Não identificado (2 tentativas): ir para">
            <SeletorPasso valor={c.proximoNoIdFalha} onChange={(v) => set({ proximoNoIdFalha: v })} nos={nos} excluirId={no.id} placeholder="Transferir para atendente" />
          </Campo>
        </>
      )}

      {c.tipo === "consultar_debitos" && (
        <>
          <p className="text-[11px] text-muted-foreground">Se o devedor ainda não foi identificado, o bot identifica antes (telefone ou CPF), com as regras do passo "Identificar devedor".</p>
          <Campo label="Quando não houver débitos">
            <Textarea rows={2} className="text-xs" placeholder={TEXTOS_PADRAO.semDebitos} value={c.mensagemSemDebitos ?? ""} onChange={(e) => set({ mensagemSemDebitos: e.target.value })} />
          </Campo>
          {proximo()}
        </>
      )}

      {c.tipo === "segunda_via" && (
        <>
          <p className="text-[11px] text-muted-foreground">Envia o que houver de cada boleto emitido: link, linha digitável e Pix. Para débitos sem boleto (ou expirado), cria a tarefa “Emitir 2ª via”.</p>
          <Campo label="Aviso quando faltar boleto">
            <Textarea rows={3} className="text-xs" placeholder={TEXTOS_PADRAO.semBoleto} value={c.mensagemSemBoleto ?? ""} onChange={(e) => set({ mensagemSemBoleto: e.target.value })} />
          </Campo>
          {proximo()}
        </>
      )}

      {c.tipo === "pedido_acordo" && (
        <>
          <Campo label="Pergunta">
            <Textarea rows={3} className="text-xs" placeholder={TEXTOS_PADRAO.perguntaAcordo} value={c.mensagemPergunta ?? ""} onChange={(e) => set({ mensagemPergunta: e.target.value })} />
          </Campo>
          <Campo label="Confirmação" ajuda="Use {{tarefa}} para o número da tarefa criada.">
            <Textarea rows={3} className="text-xs" placeholder={TEXTOS_PADRAO.confirmacaoAcordo} value={c.mensagemConfirmacao ?? ""} onChange={(e) => set({ mensagemConfirmacao: e.target.value })} />
          </Campo>
          {proximo()}
        </>
      )}

      {c.tipo !== "inicio" && (
        <Button variant="outline" size="sm" className="w-full text-destructive gap-1" onClick={onExcluir}>
          <Trash2 className="h-3.5 w-3.5" /> Excluir este passo
        </Button>
      )}
    </div>
  );
}
