import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { trpc } from "@/lib/trpc";
import type { AcaoSaida, BotaoSaida, NoFluxo, SaidaBot } from "@shared/bot-fluxo";
import { Bot, Copy, ExternalLink, Reply, RotateCcw, Send } from "lucide-react";
import { toast } from "sonner";

type Linha = { de: "cliente" | "bot" | "sistema"; texto: string; botoes?: BotaoSaida[]; acoes?: AcaoSaida[] };

function linhaDoBot(s: SaidaBot): Linha {
  if (s.tipo === "botoes") return { de: "bot", texto: s.texto, botoes: s.botoes };
  if (s.tipo === "acoes") return { de: "bot", texto: s.texto, acoes: s.acoes };
  return { de: "bot", texto: s.texto };
}

/** Formatação simples do WhatsApp: *negrito* e _itálico_ */
function TextoWhats({ texto }: { texto: string }) {
  const partes = texto.split(/(\*[^*\n]+\*|_[^_\n]+_)/g);
  return (
    <>
      {partes.map((p, i) =>
        p.startsWith("*") && p.endsWith("*") && p.length > 2 ? (
          <strong key={i}>{p.slice(1, -1)}</strong>
        ) : p.startsWith("_") && p.endsWith("_") && p.length > 2 ? (
          <em key={i}>{p.slice(1, -1)}</em>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

export function SimuladorFluxo({
  nos,
  onPassoAtual,
}: {
  nos: Array<{ id: number; titulo: string; ordem: number; conteudo: NoFluxo["conteudo"] }>;
  onPassoAtual: (id: number | null) => void;
}) {
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [estado, setEstado] = useState<any>(null);
  const [texto, setTexto] = useState("");
  const [reconhecer, setReconhecer] = useState(true);
  const [terminou, setTerminou] = useState(false);
  const fim = useRef<HTMLDivElement>(null);
  const simular = trpc.fluxos.simular.useMutation();

  useEffect(() => {
    fim.current?.scrollIntoView({ block: "end" });
  }, [linhas.length]);

  // Só os botões da última mensagem com botões podem ser tocados, como no celular
  const ultimoComBotoes = linhas.reduce((u, l, i) => (l.botoes?.length ? i : u), -1);

  const reiniciar = () => {
    setLinhas([]);
    setEstado(null);
    setTerminou(false);
    onPassoAtual(null);
  };

  /** msg vai para o bot; exibido é o que aparece no balão do cliente (texto do botão tocado) */
  const enviar = async (msg: string, exibido?: string) => {
    const t = msg.trim();
    if (!t || simular.isPending) return;
    const anterior = terminou ? null : estado;
    setTexto("");
    setLinhas((l) => [...(terminou ? [...l, { de: "sistema" as const, texto: "— nova conversa —" }] : l), { de: "cliente", texto: exibido ?? t }]);
    setTerminou(false);
    try {
      const r = await simular.mutateAsync({ nos, estado: anterior, texto: t, reconhecerPeloTelefone: reconhecer });
      const novas: Linha[] = (r.saidas as SaidaBot[]).map(linhaDoBot);
      for (const e of r.efeitos) novas.push({ de: "sistema", texto: e });
      if (r.resultado.tipo === "transferir") {
        novas.push({ de: "sistema", texto: `Conversa vai para a fila de atendimento (${(r.resultado as any).motivo}).` });
      } else if (r.resultado.tipo === "encerrado") {
        novas.push({ de: "sistema", texto: "Atendimento automático encerrado." });
      }
      setLinhas((l) => [...l, ...novas]);
      setEstado(r.estado);
      setTerminou(r.resultado.tipo !== "aguardando");
      onPassoAtual(r.estado?.noAtualId ?? null);
    } catch (e: any) {
      setLinhas((l) => [...l, { de: "sistema", texto: `Erro: ${e?.message ?? "falha na simulação"}` }]);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Bot className="h-4 w-4 text-violet-600" /> Simulador
        </div>
        <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={reiniciar}>
          <RotateCcw className="h-3 w-3" /> Reiniciar
        </Button>
      </div>
      <label className="flex items-center justify-between gap-2 px-3 py-2 border-b text-xs">
        <span>Telefone está no cadastro de um devedor</span>
        <Switch checked={reconhecer} onCheckedChange={setReconhecer} />
      </label>
      <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-[#efeae2] dark:bg-muted/30" aria-live="polite">
        {linhas.length === 0 && (
          <p className="text-xs text-muted-foreground text-center mt-6 px-4">
            Escreva como se fosse o cliente (ex.: “oi”). Nada é enviado nem gravado. Usa uma devedora de exemplo; qualquer CPF válido é encontrado (o 111.444.777-35 simula “não encontrado”); se o fluxo pedir a unidade, use 101.
          </p>
        )}
        {linhas.map((l, i) => {
          const ultimoMenu = !terminou && i === ultimoComBotoes;
          return (
          l.de === "sistema" ? (
            <p key={i} className="text-[11px] text-center text-muted-foreground italic">{l.texto}</p>
          ) : (
            <div key={i} className={`flex ${l.de === "cliente" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-lg px-3 py-1.5 text-sm whitespace-pre-wrap break-words shadow-sm ${
                  l.de === "cliente" ? "bg-[#d9fdd3] dark:bg-green-900/60" : "bg-white dark:bg-card"
                }`}
              >
                <TextoWhats texto={l.texto} />
                {(l.botoes?.length || l.acoes?.length) && (
                  <div className="-mx-3 mt-1.5 border-t divide-y">
                    {l.botoes?.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        disabled={!ultimoMenu || simular.isPending}
                        onClick={() => enviar(b.id, b.titulo)}
                        className="w-full flex items-center justify-center gap-1.5 py-1.5 text-sm text-[#027eb5] dark:text-sky-400 enabled:hover:bg-black/5 disabled:opacity-60"
                      >
                        <Reply className="h-3.5 w-3.5" /> {b.titulo}
                      </button>
                    ))}
                    {l.acoes?.map((a, k) =>
                      a.tipo === "link" ? (
                        <a
                          key={k}
                          href={a.valor}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full flex items-center justify-center gap-1.5 py-1.5 text-sm text-[#027eb5] dark:text-sky-400 hover:bg-black/5"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> {a.titulo}
                        </a>
                      ) : (
                        <button
                          key={k}
                          type="button"
                          onClick={() => navigator.clipboard?.writeText(a.valor).then(() => toast.success("Código copiado")).catch(() => undefined)}
                          className="w-full flex items-center justify-center gap-1.5 py-1.5 text-sm text-[#027eb5] dark:text-sky-400 hover:bg-black/5"
                        >
                          <Copy className="h-3.5 w-3.5" /> {a.titulo}
                        </button>
                      ),
                    )}
                  </div>
                )}
              </div>
            </div>
          ));
        })}
        {simular.isPending && <p className="text-xs text-muted-foreground">digitando…</p>}
        <div ref={fim} />
      </div>
      <form
        className="flex gap-2 p-2 border-t"
        onSubmit={(e) => {
          e.preventDefault();
          enviar(texto);
        }}
      >
        <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Mensagem do cliente…" className="h-9 text-sm" aria-label="Mensagem do cliente" />
        <Button type="submit" size="icon" className="h-9 w-9 shrink-0" disabled={!texto.trim() || simular.isPending} aria-label="Enviar">
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}
