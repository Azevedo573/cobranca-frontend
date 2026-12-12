import { useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { useAdminCondominio } from "@/hooks/useAdminCondominio";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Building2, ChevronRight } from "lucide-react";

/**
 * Tela exibida ao síndico logo após o login.
 * Quem tem mais de um condomínio (síndico profissional) escolhe com qual vai trabalhar;
 * quem tem só um (inclusive o login do próprio condomínio) segue direto para o painel.
 * A escolha é só preferência de tela: o servidor valida o vínculo em cada consulta.
 */
export default function SindicoSelecionarCondominio() {
  const [, navigate] = useLocation();
  const { user, logout } = useAuth();
  const { condominios, condominiosLoading, condominioId, setSelectedCondominioId } = useAdminCondominio();

  const unico = !condominiosLoading && condominios?.length === 1;

  useEffect(() => {
    if (unico && condominioId) navigate("/sindico/dashboard");
  }, [unico, condominioId, navigate]);

  const escolher = (id: number) => {
    setSelectedCondominioId(id);
    navigate("/sindico/dashboard");
  };

  if (condominiosLoading || unico) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-secondary/5 flex items-center justify-center p-4">
      <Card className="w-full max-w-lg shadow-2xl border-secondary/20">
        <CardHeader className="text-center space-y-2">
          <div className="mx-auto w-14 h-14 rounded-full bg-secondary/10 flex items-center justify-center">
            <Building2 className="w-7 h-7 text-secondary" />
          </div>
          <CardTitle className="text-2xl">Escolha o condomínio</CardTitle>
          <CardDescription>
            {user?.name ? `Olá, ${user.name}. ` : ""}Selecione o condomínio que deseja acompanhar agora.
            Você pode trocar depois, no topo das telas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {!condominios?.length ? (
            <p className="text-sm text-center text-muted-foreground py-4">
              Nenhum condomínio ativo está vinculado ao seu usuário. Fale com o administrador.
            </p>
          ) : (
            condominios.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => escolher(c.id)}
                className={`w-full flex items-center justify-between rounded-lg border p-4 text-left transition-colors hover:bg-muted ${
                  c.id === condominioId ? "border-primary" : ""
                }`}
              >
                <span className="flex items-center gap-3">
                  <Building2 className="w-4 h-4 text-muted-foreground" />
                  <span className="font-medium">{c.name}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
              </button>
            ))
          )}
          <div className="pt-4 text-center">
            <Button variant="ghost" size="sm" onClick={() => logout()}>
              Sair
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
