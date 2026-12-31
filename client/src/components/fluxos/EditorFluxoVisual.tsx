import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConfirmar } from "@/components/ConfirmarProvider";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  DESCRICAO_TIPO_NO,
  LABEL_TIPO_NO,
  ligarSaida,
  saidasDoNo,
  validarFluxo,
  type ConteudoNo,
  type NoFluxo,
  type Posicao,
  type TipoNo,
} from "@shared/bot-fluxo";
import {
  AlertTriangle,
  ArrowLeft,
  FileText,
  FlaskConical,
  Handshake,
  Headphones,
  IdCard,
  LayoutGrid,
  ListOrdered,
  Maximize2,
  MessageSquare,
  Play,
  Plus,
  Receipt,
  Save,
  XCircle,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  ALTURA_CABECALHO,
  ALTURA_PREVIA,
  ALTURA_SAIDA,
  ESTILO_TIPO,
  LARGURA_NO,
  alturaNo,
  caminhoSeta,
  conteudoNovo,
  pontoEntrada,
  pontoSaida,
  posicionarAutomatico,
  previaDoNo,
} from "./fluxo-layout";
import { PainelPasso } from "./PainelPasso";
import { SimuladorFluxo } from "./SimuladorFluxo";

const ICONE: Record<TipoNo, React.ComponentType<{ className?: string }>> = {
  inicio: Play,
  mensagem: MessageSquare,
  lista_opcoes: ListOrdered,
  botoes: LayoutGrid,
  transferir: Headphones,
  encerrar: XCircle,
  identificar_devedor: IdCard,
  consultar_debitos: Receipt,
  segunda_via: FileText,
  pedido_acordo: Handshake,
};

const GRUPOS_ADICIONAR: Array<{ titulo: string; tipos: TipoNo[] }> = [
  { titulo: "Conversa", tipos: ["mensagem", "lista_opcoes", "transferir", "encerrar"] },
  { titulo: "Cobrança", tipos: ["identificar_devedor", "consultar_debitos", "segunda_via", "pedido_acordo"] },
];

type Arrasto =
  | { tipo: "no"; id: number; cliente: Posicao; inicio: Posicao; moveu: boolean }
  | { tipo: "pan"; cliente: Posicao; inicio: Posicao }
  | { tipo: "ligacao"; origemId: number; saida: string };

function comPosicoes(nos: NoFluxo[]): NoFluxo[] {
  const faltam = nos.some((n) => !n.conteudo.posicao);
  const auto = faltam ? posicionarAutomatico(nos) : null;
  return nos.map((n) => (n.conteudo.posicao ? n : { ...n, conteudo: { ...n.conteudo, posicao: auto!.get(n.id)! } }));
}

export function EditorFluxoVisual({
  fluxo,
  onVoltar,
}: {
  fluxo: { id: number; nome: string; ativo: boolean };
  onVoltar: () => void;
}) {
  const confirmar = useConfirmar();
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.fluxos.buscar.useQuery({ id: fluxo.id }, { refetchOnWindowFocus: false });
  const salvar = trpc.fluxos.salvarGrafo.useMutation();
  const atualizarFluxo = trpc.fluxos.atualizar.useMutation({
    onSuccess: () => utils.fluxos.listar.invalidate(),
    onError: (e) => toast.error(e.message),
  });

  const [nos, setNos] = useState<NoFluxo[]>([]);
  const [ativo, setAtivo] = useState(fluxo.ativo);
  const [selecionado, setSelecionado] = useState<number | null>(null);
  const [sujo, setSujo] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Posicao>({ x: 0, y: 0 });
  const [ponteiro, setPonteiro] = useState<Posicao | null>(null);
  const [simulador, setSimulador] = useState(false);
  const [passoSimulado, setPassoSimulado] = useState<number | null>(null);
  const arrasto = useRef<Arrasto | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const proximoId = useRef(-1);

  useEffect(() => {
    if (!data) return;
    const carregados = comPosicoes(data.nos as NoFluxo[]);
    setNos(carregados);
    setAtivo(Boolean(data.ativo));
    proximoId.current = Math.min(-1, ...carregados.map((n) => n.id - 1));
    setSujo(false);
  }, [data]);

  useEffect(() => {
    if (!sujo) return;
    const aviso = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [sujo]);

  const porId = useMemo(() => new Map(nos.map((n) => [n.id, n])), [nos]);
  const avisos = useMemo(() => validarFluxo(nos), [nos]);
  const noSelecionado = selecionado != null ? porId.get(selecionado) ?? null : null;

  const alterar = useCallback((fn: (atual: NoFluxo[]) => NoFluxo[]) => {
    setNos((atual) => fn(atual));
    setSujo(true);
  }, []);

  const paraCanvas = useCallback(
    (clienteX: number, clienteY: number): Posicao => {
      const r = area.current?.getBoundingClientRect();
      return { x: (clienteX - (r?.left ?? 0) - pan.x) / zoom, y: (clienteY - (r?.top ?? 0) - pan.y) / zoom };
    },
    [pan, zoom],
  );

  // Arrastar caixas, mover a tela e puxar setas
  useEffect(() => {
    const mover = (e: PointerEvent) => {
      const a = arrasto.current;
      if (!a) return;
      if (a.tipo === "no") {
        const dx = (e.clientX - a.cliente.x) / zoom;
        const dy = (e.clientY - a.cliente.y) / zoom;
        if (!a.moveu && Math.abs(dx) + Math.abs(dy) < 3) return;
        a.moveu = true;
        const pos = { x: Math.round(a.inicio.x + dx), y: Math.round(a.inicio.y + dy) };
        alterar((atual) => atual.map((n) => (n.id === a.id ? { ...n, conteudo: { ...n.conteudo, posicao: pos } } : n)));
      } else if (a.tipo === "pan") {
        setPan({ x: a.inicio.x + e.clientX - a.cliente.x, y: a.inicio.y + e.clientY - a.cliente.y });
      } else {
        setPonteiro(paraCanvas(e.clientX, e.clientY));
      }
    };
    const soltar = (e: PointerEvent) => {
      const a = arrasto.current;
      arrasto.current = null;
      if (a?.tipo === "ligacao") {
        setPonteiro(null);
        const alvo = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest("[data-no-id]");
        const destino = alvo ? Number(alvo.getAttribute("data-no-id")) : null;
        if (destino === a.origemId) return;
        if (destino != null && porId.get(destino)?.conteudo.tipo === "inicio") {
          toast.info("O Início não pode receber setas.");
          return;
        }
        alterar((atual) => atual.map((n) => (n.id === a.origemId ? { ...n, conteudo: ligarSaida(n.conteudo, a.saida, destino) } : n)));
      }
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
    return () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
    };
  }, [zoom, paraCanvas, porId, alterar]);

  const centroVisivel = (): Posicao => {
    const r = area.current?.getBoundingClientRect();
    if (!r) return { x: 100, y: 100 };
    const c = paraCanvas(r.left + r.width / 2, r.top + r.height / 2);
    return { x: Math.round(c.x - LARGURA_NO / 2 + (Math.random() * 40 - 20)), y: Math.round(c.y - 80 + (Math.random() * 40 - 20)) };
  };

  const adicionar = (tipo: TipoNo) => {
    const id = proximoId.current--;
    const ordem = Math.max(0, ...nos.map((n) => n.ordem)) + 1;
    const novo: NoFluxo = { id, tipo, titulo: LABEL_TIPO_NO[tipo], ordem, conteudo: conteudoNovo(tipo, centroVisivel()) };
    alterar((atual) => [...atual, novo]);
    setSelecionado(id);
  };

  const excluir = async (id: number) => {
    const no = porId.get(id);
    if (!no || no.conteudo.tipo === "inicio") return;
    if (!(await confirmar({ titulo: `Excluir o passo "${no.titulo}"?`, descricao: "As setas que chegam nele serão desligadas.", acao: "Excluir", destrutivo: true }))) return;
    alterar((atual) =>
      atual
        .filter((n) => n.id !== id)
        .map((n) => {
          let c = n.conteudo;
          for (const l of saidasDoNo(c)) if (l.destinoId === id) c = ligarSaida(c, l.saida, null);
          return c === n.conteudo ? n : { ...n, conteudo: c };
        }),
    );
    setSelecionado(null);
  };

  const gravar = async () => {
    try {
      const r = await salvar.mutateAsync({
        fluxoId: fluxo.id,
        nos: nos.map((n) => ({ id: n.id, titulo: n.titulo.trim() || LABEL_TIPO_NO[n.conteudo.tipo as TipoNo], ordem: n.ordem, conteudo: n.conteudo as any })),
      });
      const novos = comPosicoes(r.nos as NoFluxo[]);
      setNos(novos);
      proximoId.current = Math.min(-1, ...novos.map((n) => n.id - 1));
      if (selecionado != null && selecionado < 0) setSelecionado(r.ids[String(selecionado)] ?? null);
      setSujo(false);
      utils.fluxos.listar.invalidate();
      toast.success(r.avisos.length ? `Fluxo salvo com ${r.avisos.length} aviso(s).` : "Fluxo salvo.");
    } catch (e: any) {
      const msg = e?.data?.zodError ? "Há campos obrigatórios vazios (ex.: mensagem ou opções sem texto)." : e?.message;
      toast.error(`Não foi possível salvar: ${msg}`);
    }
  };

  const enquadrar = () => {
    const r = area.current?.getBoundingClientRect();
    if (!r || nos.length === 0) return;
    const xs = nos.map((n) => n.conteudo.posicao!.x);
    const ys = nos.map((n) => n.conteudo.posicao!.y);
    const minX = Math.min(...xs), minY = Math.min(...ys);
    const maxX = Math.max(...xs) + LARGURA_NO, maxY = Math.max(...ys) + 260;
    const z = Math.max(0.75, Math.min(1.1, Math.min(r.width / (maxX - minX + 80), r.height / (maxY - minY + 80))));
    setZoom(z);
    setPan({ x: -minX * z + 40, y: -minY * z + 40 });
  };

  useEffect(() => {
    if (nos.length && pan.x === 0 && pan.y === 0) enquadrar();
    // só na primeira carga
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nos.length > 0]);

  const voltar = async () => {
    if (sujo && !(await confirmar({ titulo: "Sair sem salvar?", descricao: "As alterações deste fluxo ainda não foram salvas.", acao: "Sair sem salvar", destrutivo: true }))) return;
    onVoltar();
  };

  const alternarAtivo = async (v: boolean) => {
    if (v && sujo) {
      toast.info("Salve o fluxo antes de ligar.");
      return;
    }
    if (v && avisos.length && !(await confirmar({ titulo: "Ligar o fluxo com avisos?", descricao: `O fluxo tem ${avisos.length} aviso(s). Confira antes de ligar.`, acao: "Ligar mesmo assim" }))) return;
    setAtivo(v);
    atualizarFluxo.mutate({ id: fluxo.id, ativo: v });
  };

  // Setas
  const setas: Array<{ chave: string; d: string; destacada: boolean }> = [];
  for (const n of nos) {
    saidasDoNo(n.conteudo).forEach((l, i) => {
      const destino = l.destinoId != null ? porId.get(l.destinoId) : null;
      if (!destino) return;
      setas.push({
        chave: `${n.id}-${l.saida}`,
        d: caminhoSeta(pontoSaida(n.conteudo.posicao!, i), pontoEntrada(destino.conteudo.posicao!)),
        destacada: selecionado === n.id || selecionado === destino.id,
      });
    });
  }
  const ligacaoAtiva = arrasto.current?.tipo === "ligacao" ? arrasto.current : null;
  let setaProvisoria: string | null = null;
  if (ligacaoAtiva && ponteiro) {
    const origem = porId.get(ligacaoAtiva.origemId);
    if (origem) {
      const idx = saidasDoNo(origem.conteudo).findIndex((l) => l.saida === ligacaoAtiva.saida);
      setaProvisoria = caminhoSeta(pontoSaida(origem.conteudo.posicao!, Math.max(0, idx)), ponteiro);
    }
  }

  if (isLoading) return <div className="p-6 text-sm text-muted-foreground">Carregando fluxo…</div>;

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] min-h-[560px]">
      {/* Barra superior */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b bg-background">
        <Button variant="ghost" size="sm" className="gap-1" onClick={voltar}>
          <ArrowLeft className="h-4 w-4" /> Fluxos
        </Button>
        <h1 className="font-semibold text-base truncate max-w-[30ch]" title={fluxo.nome}>{fluxo.nome}</h1>
        <label className="flex items-center gap-2 text-xs ml-1">
          <Switch checked={ativo} onCheckedChange={alternarAtivo} aria-label="Fluxo ligado" />
          <span className={ativo ? "text-green-700 font-medium" : "text-muted-foreground"}>{ativo ? "Ligado" : "Desligado"}</span>
        </label>
        {sujo && <Badge variant="outline" className="border-amber-400 text-amber-700">Alterações não salvas</Badge>}
        <div className="flex-1" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="gap-1">
              <Plus className="h-4 w-4" /> Adicionar passo
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72">
            {GRUPOS_ADICIONAR.map((g, gi) => (
              <div key={g.titulo}>
                {gi > 0 && <DropdownMenuSeparator />}
                <DropdownMenuLabel className="text-xs">{g.titulo}</DropdownMenuLabel>
                {g.tipos.map((t) => {
                  const Icone = ICONE[t];
                  return (
                    <DropdownMenuItem key={t} onSelect={() => adicionar(t)} className="items-start gap-2">
                      <span className={`mt-0.5 rounded p-1 text-white ${ESTILO_TIPO[t].cor}`}><Icone className="h-3 w-3" /></span>
                      <span>
                        <span className="block text-sm">{LABEL_TIPO_NO[t]}</span>
                        <span className="block text-[11px] text-muted-foreground leading-snug">{DESCRICAO_TIPO_NO[t]}</span>
                      </span>
                    </DropdownMenuItem>
                  );
                })}
              </div>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant={simulador ? "secondary" : "outline"} size="sm" className="gap-1" onClick={() => setSimulador((v) => !v)}>
          <FlaskConical className="h-4 w-4" /> Testar
        </Button>
        <Button size="sm" className="gap-1" onClick={gravar} disabled={salvar.isPending || !sujo}>
          <Save className="h-4 w-4" /> {salvar.isPending ? "Salvando…" : "Salvar"}
        </Button>
      </div>

      {avisos.length > 0 && (
        <div className="px-3 py-1.5 border-b bg-amber-50 text-amber-900 text-xs flex items-start gap-2 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span className="line-clamp-2">{avisos.join(" · ")}</span>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Área de desenho */}
        <div
          ref={area}
          className="relative flex-1 overflow-hidden bg-[radial-gradient(circle,_hsl(var(--border))_1px,_transparent_1px)] [background-size:20px_20px] cursor-grab active:cursor-grabbing select-none touch-none"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("[data-no-id]")) return;
            setSelecionado(null);
            arrasto.current = { tipo: "pan", cliente: { x: e.clientX, y: e.clientY }, inicio: pan };
          }}
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              const z = Math.max(0.35, Math.min(1.6, zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
              const r = area.current!.getBoundingClientRect();
              const px = e.clientX - r.left, py = e.clientY - r.top;
              setPan({ x: px - ((px - pan.x) * z) / zoom, y: py - ((py - pan.y) * z) / zoom });
              setZoom(z);
            } else {
              setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
            }
          }}
          role="application"
          aria-label="Desenho do fluxo. Arraste as caixas para organizar e puxe as bolinhas da direita até outro passo para ligar."
        >
          <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
            <svg className="absolute left-0 top-0 overflow-visible pointer-events-none" width="1" height="1">
              <defs>
                <marker id="seta" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
                </marker>
                <marker id="seta-ativa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#7c3aed" />
                </marker>
              </defs>
              {setas.map((s) => (
                <path key={s.chave} d={s.d} fill="none" stroke={s.destacada ? "#7c3aed" : "#94a3b8"} strokeWidth={s.destacada ? 2.5 : 2} markerEnd={`url(#${s.destacada ? "seta-ativa" : "seta"})`} />
              ))}
              {setaProvisoria && <path d={setaProvisoria} fill="none" stroke="#7c3aed" strokeWidth={2} strokeDasharray="6 4" />}
            </svg>

            {nos.map((n) => {
              const tipo = n.conteudo.tipo as TipoNo;
              const estilo = ESTILO_TIPO[tipo] ?? ESTILO_TIPO.mensagem;
              const Icone = ICONE[tipo] ?? MessageSquare;
              const pos = n.conteudo.posicao!;
              const saidas = saidasDoNo(n.conteudo);
              const ativoSim = passoSimulado === n.id;
              return (
                <div
                  key={n.id}
                  data-no-id={n.id}
                  className={`absolute rounded-lg border-2 bg-card shadow-sm transition-shadow ${estilo.borda} ${
                    selecionado === n.id ? "ring-2 ring-violet-500 shadow-lg" : ""
                  } ${ativoSim ? "ring-4 ring-green-400" : ""}`}
                  style={{ left: pos.x, top: pos.y, width: LARGURA_NO, height: alturaNo(n.conteudo) }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelecionado(n.id);
                  }}
                >
                  {tipo !== "inicio" && (
                    <span className="absolute -left-[7px] rounded-full border-2 border-white bg-slate-400" style={{ top: ALTURA_CABECALHO / 2 - 6, width: 12, height: 12 }} aria-hidden />
                  )}
                  <div
                    className={`flex items-center gap-2 px-2 rounded-t-md text-white cursor-move ${estilo.cor}`}
                    style={{ height: ALTURA_CABECALHO }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelecionado(n.id);
                      arrasto.current = { tipo: "no", id: n.id, cliente: { x: e.clientX, y: e.clientY }, inicio: pos, moveu: false };
                    }}
                  >
                    <Icone className="h-4 w-4 shrink-0" />
                    <span className="text-sm font-medium truncate">{n.titulo}</span>
                  </div>
                  <p className="px-2 pt-1 text-[11px] leading-snug text-muted-foreground line-clamp-3 whitespace-pre-line" style={{ height: ALTURA_PREVIA }}>
                    {previaDoNo(n.conteudo)}
                  </p>
                  {saidas.length === 0 ? (
                    <p className={`px-2 text-[11px] font-medium ${estilo.texto}`} style={{ height: ALTURA_SAIDA, lineHeight: `${ALTURA_SAIDA}px` }}>
                      {tipo === "transferir" ? "→ Fila de atendimento" : "■ Fim"}
                    </p>
                  ) : (
                    saidas.map((l) => (
                      <div key={l.saida} className="relative flex items-center justify-end pr-4 pl-2 text-[11px] border-t border-dashed" style={{ height: ALTURA_SAIDA }}>
                        <span className="truncate" title={l.rotulo}>{l.rotulo}</span>
                        <button
                          type="button"
                          className="group absolute -right-[13px] flex items-center justify-center rounded-full cursor-crosshair"
                          style={{ width: 26, height: 26, top: ALTURA_SAIDA / 2 - 13 }}
                          title="Arraste até outro passo para ligar; solte no vazio para desligar"
                          aria-label={`Ligar a saída ${l.rotulo}`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            arrasto.current = { tipo: "ligacao", origemId: n.id, saida: l.saida };
                            setPonteiro(paraCanvas(e.clientX, e.clientY));
                          }}
                        >
                          <span
                            className={`block rounded-full border-2 border-white shadow transition-transform group-hover:scale-125 ${l.destinoId != null ? "bg-violet-500" : "bg-slate-300 group-hover:bg-violet-400"}`}
                            style={{ width: 14, height: 14 }}
                          />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>

          {/* Zoom */}
          <div className="absolute left-3 bottom-3 flex flex-col gap-1 rounded-md border bg-background/95 p-1 shadow">
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setZoom((z) => Math.min(1.6, z * 1.15))} aria-label="Aproximar"><ZoomIn className="h-4 w-4" /></Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setZoom((z) => Math.max(0.35, z / 1.15))} aria-label="Afastar"><ZoomOut className="h-4 w-4" /></Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={enquadrar} aria-label="Mostrar tudo"><Maximize2 className="h-4 w-4" /></Button>
          </div>
          <p className="absolute right-3 bottom-3 text-[11px] text-muted-foreground bg-background/80 rounded px-2 py-1 hidden md:block">
            Arraste o fundo para mover · Ctrl + roda para zoom · Puxe as bolinhas roxas para ligar
          </p>
        </div>

        {/* Painel lateral */}
        <aside className="w-[340px] shrink-0 border-l bg-background flex flex-col min-h-0">
          {simulador ? (
            <SimuladorFluxo nos={nos.map((n) => ({ id: n.id, titulo: n.titulo || "Passo", ordem: n.ordem, conteudo: n.conteudo }))} onPassoAtual={setPassoSimulado} />
          ) : noSelecionado ? (
            <div className="overflow-y-auto p-4">
              <PainelPasso
                key={noSelecionado.id}
                no={noSelecionado}
                nos={nos}
                onChange={(c: ConteudoNo) => alterar((atual) => atual.map((n) => (n.id === noSelecionado.id ? { ...n, conteudo: { ...c, posicao: n.conteudo.posicao } } : n)))}
                onTitulo={(t) => alterar((atual) => atual.map((n) => (n.id === noSelecionado.id ? { ...n, titulo: t } : n)))}
                onExcluir={() => excluir(noSelecionado.id)}
              />
            </div>
          ) : (
            <div className="p-4 text-sm text-muted-foreground space-y-3">
              <p className="font-medium text-foreground">Como montar o fluxo</p>
              <ul className="list-disc pl-4 space-y-1.5 text-xs">
                <li>Clique numa caixa para editar o texto e as opções.</li>
                <li>Puxe a bolinha da direita de uma saída até outra caixa para ligar.</li>
                <li>Os passos de cobrança identificam o devedor sozinhos quando preciso.</li>
                <li>O cliente pode digitar <strong>0</strong> para voltar ao menu ou <strong>atendente</strong> a qualquer momento.</li>
                <li>Use <strong>Testar</strong> para conversar com o bot antes de ligar o fluxo.</li>
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
