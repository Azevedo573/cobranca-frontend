import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { mensagemDeErro } from "@/lib/mensagemDeErro";
import { Landmark } from "lucide-react";
import { Link } from "wouter";

/** A falha veio da integração BTG sem configuração (412), e não de um erro do servidor? */
export function ehBtgNaoConfigurado(erro: unknown): boolean {
  const data = (erro as { data?: { code?: string } } | null)?.data;
  return data?.code === "PRECONDITION_FAILED";
}

/**
 * Estado das listas BTG quando a consulta falha: orientação de configuração
 * quando a integração ainda não está pronta; senão, a mensagem e "Tentar de novo".
 */
export function AvisoIntegracaoBtg({ erro, onTentarDeNovo }: { erro: unknown; onTentarDeNovo?: () => void }) {
  if (ehBtgNaoConfigurado(erro)) {
    return (
      <Alert>
        <Landmark className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>Integração com o BTG ainda não configurada</AlertTitle>
        <AlertDescription>
          <p>As credenciais do BTG precisam ser cadastradas no servidor pelo responsável técnico. Depois disso, conecte a conta em Configurações do BTG.</p>
          <Button asChild size="sm" variant="outline" className="mt-2"><Link href="/configuracoes/btg">Abrir configurações do BTG</Link></Button>
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert variant="destructive">
      <AlertDescription>
        <p>{mensagemDeErro(erro)}</p>
        {onTentarDeNovo && <Button size="sm" variant="outline" className="mt-2" onClick={onTentarDeNovo}>Tentar de novo</Button>}
      </AlertDescription>
    </Alert>
  );
}
