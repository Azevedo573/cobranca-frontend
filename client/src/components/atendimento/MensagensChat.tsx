import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  AlertTriangle, ArrowDown, Bot, Check, CheckCheck, Clock, Download, FileText,
  MessageCircle, Pause, Play, RefreshCw, Video,
} from "lucide-react";
import { horaLocal, rotuloDia, diaLocal, trechosWhatsApp, type TrechoTexto } from "@shared/atendimento-formatos";

// ─── Texto com formatação do WhatsApp ─────────────────────────────────────────

function Trechos({ trechos }: { trechos: TrechoTexto[] }) {
  return (
    <>
      {trechos.map((t, i) => {
        if (t.t === "texto") return <Fragment key={i}>{t.v}</Fragment>;
        if (t.t === "link")
          return (
            <a key={i} href={t.v} target="_blank" rel="noopener noreferrer" className="underline break-all text-sky-700 dark:text-sky-400 hover:opacity-80">
              {t.v}
            </a>
          );
        if (t.t === "mono") return <code key={i} className="font-mono text-[13px] bg-black/5 dark:bg-white/10 rounded px-1">{t.v}</code>;
        const Tag = t.t === "negrito" ? "strong" : t.t === "italico" ? "em" : "s";
        return <Tag key={i} className={t.t === "negrito" ? "font-semibold" : undefined}><Trechos trechos={t.filhos} /></Tag>;
      })}
    </>
  );
}

export function TextoWhatsApp({ texto }: { texto: string | null | undefined }) {
  return <Trechos trechos={trechosWhatsApp(texto)} />;
}

// ─── Player de áudio ──────────────────────────────────────────────────────────

const mmss = (s: number) => `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, "0")}`;

function AudioPlayer({ src }: { src: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [tocando, setTocando] = useState(false);
  const [atual, setAtual] = useState(0);
  const [duracao, setDuracao] = useState(0);
  const progresso = duracao ? (atual / duracao) * 100 : 0;
  return (
    <div className="flex items-center gap-2 min-w-[220px] py-1">
      <audio
        ref={ref}
        src={src}
        preload="metadata"
        onPlay={() => setTocando(true)}
        onPause={() => setTocando(false)}
        onEnded={() => { setTocando(false); setAtual(0); }}
        onTimeUpdate={() => setAtual(ref.current?.currentTime ?? 0)}
        onLoadedMetadata={() => setDuracao(Number.isFinite(ref.current?.duration) ? ref.current!.duration : 0)}
      />
      <button
        type="button"
        aria-label={tocando ? "Pausar áudio" : "Ouvir áudio"}
        onClick={() => {
          const a = ref.current;
          if (!a) return;
          if (tocando) a.pause();
          else a.play().catch(() => toast.error("Não foi possível reproduzir o áudio"));
        }}
        className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
      >
        {tocando ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
      </button>
      <div className="flex-1 flex flex-col gap-1">
        <div
          className="w-full h-1.5 rounded-full cursor-pointer bg-black/10 dark:bg-white/15"
          onClick={(e) => {
            const a = ref.current;
            if (!a || !a.duration) return;
            const r = e.currentTarget.getBoundingClientRect();
            a.currentTime = ((e.clientX - r.left) / r.width) * a.duration;
          }}
        >
          <div className="h-full rounded-full bg-emerald-600" style={{ width: `${progresso}%` }} />
        </div>
        <span className="text-[11px] text-muted-foreground">{duracao > 0 ? `${mmss(atual)} / ${mmss(duracao)}` : "Áudio"}</span>
      </div>
    </div>
  );
}

// ─── Balão ────────────────────────────────────────────────────────────────────

export type MensagemChat = {
  id: number | string;
  direction: "in" | "out";
  tipo: string;
  conteudo?: string | null;
  mediaUrl?: string | null;
  nomeArquivo?: string | null;
  status?: string | null;
  createdAt: string | Date;
  enviadoPorId?: number | null;
  enviadoPorNome?: string | null;
  _tempId?: string;
  _otimista?: boolean;
  _erro?: boolean;
};

/** Mensagem que saiu sem atendente: bot, régua ou fila de envio. */
const automatica = (m: MensagemChat) => m.direction === "out" && !m._tempId && !m.enviadoPorId;
const remetente = (m: MensagemChat) => (m.direction === "in" ? "cliente" : automatica(m) ? "auto" : `op-${m.enviadoPorId ?? "eu"}`);

function Status({ m }: { m: MensagemChat }) {
  if (m.direction !== "out") return null;
  if (m._erro) return <AlertTriangle className="h-3.5 w-3.5 text-red-600" aria-label="Não enviada" />;
  if (m._otimista) return <Clock className="h-3.5 w-3.5 animate-pulse" aria-label="Enviando" />;
  if (m.status === "lida") return <CheckCheck className="h-3.5 w-3.5 text-sky-500" aria-label="Lida" />;
  if (m.status === "entregue") return <CheckCheck className="h-3.5 w-3.5" aria-label="Entregue" />;
  if (m.status === "erro") return <AlertTriangle className="h-3.5 w-3.5 text-red-600" aria-label="Erro no envio" />;
  return <Check className="h-3.5 w-3.5" aria-label="Enviada" />;
}

function Balao({ m, inicioGrupo, onReenviar }: { m: MensagemChat; inicioGrupo: boolean; onReenviar?: (m: MensagemChat) => void }) {
  const saida = m.direction === "out";
  const auto = automatica(m);
  const hora = horaLocal(m._otimista || m._erro ? new Date() : m.createdAt);
  const temTexto = !!m.conteudo && m.tipo !== "audio";
  const rotulo = saida && inicioGrupo ? (auto ? "Automático" : m.enviadoPorNome || null) : null;

  return (
    <div className={cn("flex flex-col", saida ? "items-end" : "items-start", inicioGrupo ? "mt-2" : "mt-0.5")}>
      <div
        className={cn(
          "relative max-w-[78%] rounded-lg px-2.5 pt-1.5 pb-1.5 shadow-sm text-[14px] leading-[1.35] text-foreground",
          !saida && "bg-white dark:bg-zinc-800 border border-black/5",
          saida && !auto && "bg-[#d9fdd3] dark:bg-emerald-900/70",
          saida && auto && "bg-violet-50 dark:bg-violet-950/60 border border-violet-200/70 dark:border-violet-800",
          inicioGrupo && (saida ? "rounded-tr-sm" : "rounded-tl-sm"),
          m._otimista && "opacity-70",
          m._erro && "ring-1 ring-red-400",
        )}
      >
        {rotulo && (
          <p className={cn("text-[11px] font-semibold mb-0.5 flex items-center gap-1", auto ? "text-violet-700 dark:text-violet-300" : "text-emerald-800 dark:text-emerald-300")}>
            {auto && <Bot className="h-3 w-3" />}
            {rotulo}
          </p>
        )}

        {m.tipo === "image" && m.mediaUrl && (
          <a href={m.mediaUrl} target="_blank" rel="noopener noreferrer" className="block -mx-1 mb-1">
            <img src={m.mediaUrl} alt={m.nomeArquivo ?? "Imagem"} className="rounded-md max-w-full max-h-72 object-cover hover:opacity-90 transition-opacity" />
          </a>
        )}
        {m.tipo === "sticker" && m.mediaUrl && <img src={m.mediaUrl} alt="Figurinha" className="w-32 h-32 object-contain mb-1" />}
        {m.tipo === "video" && m.mediaUrl && (
          <video src={m.mediaUrl} controls preload="metadata" className="rounded-md max-w-full max-h-72 mb-1 bg-black" />
        )}
        {m.tipo === "audio" && m.mediaUrl && <AudioPlayer src={m.mediaUrl} />}
        {m.tipo === "document" && (
          <a
            href={m.mediaUrl ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2.5 rounded-md px-2.5 py-2 mb-1 bg-black/5 dark:bg-white/10 hover:bg-black/10 transition-colors min-w-[220px]"
          >
            <span className="w-9 h-9 rounded-md flex items-center justify-center shrink-0 bg-red-500/90 text-white">
              <FileText className="h-5 w-5" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-[13px] font-medium truncate">{m.nomeArquivo || "Documento"}</span>
              <span className="block text-[11px] text-muted-foreground">{m.mediaUrl ? "Abrir arquivo" : "Arquivo não disponível"}</span>
            </span>
            {m.mediaUrl && <Download className="h-4 w-4 shrink-0 text-muted-foreground" />}
          </a>
        )}
        {(m.tipo === "image" || m.tipo === "video" || m.tipo === "audio" || m.tipo === "sticker") && !m.mediaUrl && !m.conteudo && (
          <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground italic">
            {m.tipo === "video" ? <Video className="h-4 w-4" /> : <MessageCircle className="h-4 w-4" />}
            Mídia não disponível: veja no celular
          </p>
        )}

        {temTexto && (
          <p className="whitespace-pre-wrap break-words">
            <TextoWhatsApp texto={m.conteudo} />
            {/* Reserva o espaço da hora na última linha */}
            <span className={cn("inline-block align-bottom", saida ? "w-[62px]" : "w-[42px]")} aria-hidden />
          </p>
        )}

        <span
          className={cn(
            "flex items-center gap-1 text-[11px] text-muted-foreground whitespace-nowrap",
            temTexto ? "absolute bottom-1 right-2" : "justify-end",
          )}
        >
          {hora}
          <Status m={m} />
        </span>
      </div>
      {m._erro && onReenviar && (
        <button type="button" onClick={() => onReenviar(m)} className="flex items-center gap-1 text-[11px] text-red-600 hover:text-red-700 mt-0.5 px-1">
          <RefreshCw className="h-3 w-3" /> Não enviada. Clique para tentar de novo
        </button>
      )}
    </div>
  );
}

// ─── Área de mensagens ────────────────────────────────────────────────────────

const PERTO_DO_FIM = 120;

export function AreaMensagens({
  chave,
  mensagens,
  carregando,
  temMais,
  onCarregarAnteriores,
  onReenviar,
  vazio,
}: {
  /** Muda quando a conversa muda (rola para o fim). */
  chave: string | number;
  mensagens: MensagemChat[];
  carregando?: boolean;
  temMais?: boolean;
  onCarregarAnteriores?: () => void;
  onReenviar?: (m: MensagemChat) => void;
  vazio?: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const noFim = useRef(true);
  const [novas, setNovas] = useState(0);
  const total = useRef(0);
  const alturaAntes = useRef<number | null>(null);
  const ultimaId = mensagens.length ? String(mensagens[mensagens.length - 1].id) : "";

  const rolarAoFim = (suave = false) => {
    const el = ref.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: suave ? "smooth" : "auto" });
    noFim.current = true;
    setNovas(0);
  };

  // Conversa nova: vai para o fim
  useLayoutEffect(() => {
    total.current = 0;
    noFim.current = true;
    setNovas(0);
  }, [chave]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Carregou mensagens antigas: mantém a posição de leitura
    if (alturaAntes.current != null) {
      el.scrollTop += el.scrollHeight - alturaAntes.current;
      alturaAntes.current = null;
      total.current = mensagens.length;
      return;
    }
    const chegaram = mensagens.length - total.current;
    total.current = mensagens.length;
    // Mensagem que eu acabei de mandar: sempre mostra
    const minhaNova = mensagens.length > 0 && !!mensagens[mensagens.length - 1]._tempId;
    if (noFim.current || minhaNova) rolarAoFim(false);
    else if (chegaram > 0) setNovas((n) => n + chegaram);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ultimaId, mensagens.length, chave]);

  // Imagens que terminam de carregar mudam a altura: mantém no fim se já estava
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const aoCarregar = () => { if (noFim.current) el.scrollTop = el.scrollHeight; };
    el.addEventListener("load", aoCarregar, true);
    return () => el.removeEventListener("load", aoCarregar, true);
  }, []);

  const itens: React.ReactNode[] = [];
  let diaAnterior = "";
  let anterior: MensagemChat | null = null;
  for (const m of mensagens) {
    const quando = m._otimista || m._erro ? new Date() : m.createdAt;
    const dia = diaLocal(quando);
    if (dia !== diaAnterior) {
      itens.push(
        <div key={`dia-${dia}`} className="flex justify-center my-3 sticky top-1 z-[1]">
          <span className="text-[11px] font-medium text-muted-foreground bg-white/90 dark:bg-zinc-800/90 shadow-sm rounded-md px-2.5 py-1">
            {rotuloDia(quando)}
          </span>
        </div>,
      );
      anterior = null;
    }
    const inicioGrupo =
      !anterior ||
      remetente(anterior) !== remetente(m) ||
      new Date(quando).getTime() - new Date(anterior._otimista ? new Date() : anterior.createdAt).getTime() > 5 * 60_000;
    itens.push(<Balao key={m._tempId ?? m.id} m={m} inicioGrupo={inicioGrupo} onReenviar={onReenviar} />);
    diaAnterior = dia;
    anterior = m;
  }

  return (
    <div className="relative flex-1 min-h-0">
      <div
        ref={ref}
        onScroll={(e) => {
          const el = e.currentTarget;
          noFim.current = el.scrollHeight - el.scrollTop - el.clientHeight < PERTO_DO_FIM;
          if (noFim.current && novas) setNovas(0);
        }}
        className="h-full overflow-y-auto px-[4%] py-3 bg-[#efeae2] dark:bg-zinc-900"
        role="log"
        aria-live="polite"
        aria-label="Mensagens da conversa"
      >
        {temMais && onCarregarAnteriores && (
          <div className="flex justify-center my-2">
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs bg-white/90 dark:bg-zinc-800"
              onClick={() => {
                alturaAntes.current = ref.current?.scrollHeight ?? null;
                onCarregarAnteriores();
              }}
            >
              Carregar mensagens anteriores
            </Button>
          </div>
        )}
        {mensagens.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground">
            {carregando ? <RefreshCw className="h-6 w-6 animate-spin" /> : vazio ?? (
              <>
                <MessageCircle className="h-10 w-10 opacity-30 mb-2" />
                <p className="text-sm">Nenhuma mensagem ainda</p>
              </>
            )}
          </div>
        ) : (
          itens
        )}
      </div>
      {novas > 0 && (
        <button
          type="button"
          onClick={() => rolarAoFim(true)}
          className="absolute bottom-3 right-5 flex items-center gap-1.5 rounded-full bg-white dark:bg-zinc-800 shadow-md border px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50"
        >
          <ArrowDown className="h-3.5 w-3.5" />
          {novas === 1 ? "1 mensagem nova" : `${novas} mensagens novas`}
        </button>
      )}
    </div>
  );
}
