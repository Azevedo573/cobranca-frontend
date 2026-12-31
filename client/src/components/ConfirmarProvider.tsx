import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

/**
 * Confirmação no padrão visual do app, no lugar do `confirm()` do navegador
 * (que aparece sem a identidade do sistema e com botões no idioma do navegador).
 *
 *   const confirmar = useConfirmar();
 *   if (!(await confirmar({ titulo: "Excluir esta régua?", acao: "Excluir", destrutivo: true }))) return;
 */
export interface OpcoesConfirmacao {
  titulo: string;
  descricao?: ReactNode;
  /** Texto do botão que confirma — o verbo da ação ("Excluir", "Confirmar pagamento"). */
  acao?: string;
  cancelar?: string;
  destrutivo?: boolean;
}

type Confirmar = (opcoes: OpcoesConfirmacao | string) => Promise<boolean>;

const ConfirmarContext = createContext<Confirmar | null>(null);

export function ConfirmarProvider({ children }: { children: ReactNode }) {
  const [opcoes, setOpcoes] = useState<OpcoesConfirmacao | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirmar = useCallback<Confirmar>((entrada) => {
    // Uma confirmação pendente é tratada como cancelada antes de abrir outra.
    resolver.current?.(false);
    setOpcoes(typeof entrada === "string" ? { titulo: entrada } : entrada);
    return new Promise<boolean>((resolve) => { resolver.current = resolve; });
  }, []);

  const responder = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpcoes(null);
  };

  return (
    <ConfirmarContext.Provider value={confirmar}>
      {children}
      <AlertDialog open={!!opcoes} onOpenChange={(aberto) => { if (!aberto) responder(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{opcoes?.titulo}</AlertDialogTitle>
            {opcoes?.descricao ? <AlertDialogDescription>{opcoes.descricao}</AlertDialogDescription> : <AlertDialogDescription className="sr-only">Confirme para continuar.</AlertDialogDescription>}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => responder(false)}>{opcoes?.cancelar ?? "Cancelar"}</AlertDialogCancel>
            <AlertDialogAction
              className={opcoes?.destrutivo ? buttonVariants({ variant: "destructive" }) : undefined}
              onClick={() => responder(true)}
            >
              {opcoes?.acao ?? "Confirmar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmarContext.Provider>
  );
}

export function useConfirmar(): Confirmar {
  const confirmar = useContext(ConfirmarContext);
  if (!confirmar) throw new Error("useConfirmar precisa estar dentro de <ConfirmarProvider>.");
  return confirmar;
}
