import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { Lock, Scale, User } from "lucide-react";

/**
 * Tela única de login para todos os perfis (admin, síndico e colaboradores).
 * O servidor descobre o perfil pelo usuário e a rota "/" leva cada um ao seu painel.
 */
export default function Login() {
  const [, navigate] = useLocation();
  const [identificador, setIdentificador] = useState("");
  const [password, setPassword] = useState("");

  const loginMutation = trpc.auth.login.useMutation({
    onSuccess: (result) => {
      if (result.success) {
        toast.success("Login realizado com sucesso!");
        // Recarrega para atualizar o contexto de autenticação; "/" redireciona pelo perfil.
        window.location.href = "/";
      } else {
        toast.error(result.message || "Usuário ou senha inválidos");
      }
    },
    onError: (error) => {
      toast.error(error.message || "Erro ao fazer login");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!identificador.trim()) {
      toast.error("Digite seu e-mail ou usuário");
      return;
    }
    if (!password) {
      toast.error("Digite sua senha");
      return;
    }
    loginMutation.mutate({ identificador: identificador.trim(), password });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-secondary/5 flex items-center justify-center p-4">
      <Card className="w-full max-w-md shadow-2xl border-secondary/20">
        <CardHeader className="space-y-4 text-center pb-8">
          <div className="mx-auto w-16 h-16 rounded-full bg-secondary/10 flex items-center justify-center">
            <Scale className="w-8 h-8 text-secondary" />
          </div>
          <div>
            <CardTitle className="text-3xl font-bold text-primary" style={{ fontFamily: "'Playfair Display', serif" }}>
              Gomes & Silva
            </CardTitle>
            <CardDescription className="text-base mt-2">
              Sistema de Gestão de Cobranças Condominiais
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="identificador" className="flex items-center gap-2">
                <User className="w-4 h-4" />
                E-mail ou usuário
              </Label>
              <Input
                id="identificador"
                name="username"
                value={identificador}
                onChange={(e) => setIdentificador(e.target.value)}
                placeholder="Digite seu e-mail ou usuário"
                autoComplete="username"
                autoFocus
                required
                className="h-12"
                disabled={loginMutation.isPending}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password" className="flex items-center gap-2">
                <Lock className="w-4 h-4" />
                Senha
              </Label>
              <Input
                id="password"
                name="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite sua senha"
                autoComplete="current-password"
                required
                className="h-12"
                disabled={loginMutation.isPending}
              />
            </div>

            <Button
              type="submit"
              className="w-full h-12 text-lg font-semibold"
              disabled={loginMutation.isPending}
            >
              {loginMutation.isPending ? "Entrando..." : "Entrar"}
            </Button>

            <div className="text-center text-sm pt-2">
              <button
                type="button"
                onClick={() => navigate("/esqueci-senha")}
                className="text-primary hover:underline"
              >
                Esqueceu sua senha?
              </button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
