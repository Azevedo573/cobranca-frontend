import { useLocation } from "wouter";
import { Shield, Users as UsersIcon, UserCog } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import Users from "./Users";
import Profiles from "./Profiles";

/**
 * Tela única de acessos: cadastro de usuários + atribuição do perfil de permissões (aba Usuários)
 * e criação/edição dos perfis dinâmicos (aba Perfis de acesso).
 * /admin/usuarios abre a aba Usuários; /admin/perfis abre a aba Perfis.
 */
export default function UsuariosPerfis() {
  const [location, navigate] = useLocation();
  const aba = location.startsWith("/admin/perfis") ? "perfis" : "usuarios";
  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-secondary/5">
      <div className="container mx-auto space-y-6 px-4 py-6">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-primary">
            <UserCog className="h-6 w-6" />
            Usuários e Perfis
          </h1>
          <p className="text-sm text-muted-foreground">
            Cadastre usuários, defina o perfil de permissões de cada um e gerencie os perfis, tudo nesta tela.
          </p>
        </div>
        <Tabs value={aba} onValueChange={v => navigate(v === "perfis" ? "/admin/perfis" : "/admin/usuarios")}>
          <TabsList>
            <TabsTrigger value="usuarios" className="gap-1.5">
              <UsersIcon className="h-4 w-4" /> Usuários
            </TabsTrigger>
            <TabsTrigger value="perfis" className="gap-1.5">
              <Shield className="h-4 w-4" /> Perfis de acesso
            </TabsTrigger>
          </TabsList>
          <TabsContent value="usuarios" className="mt-4">
            <Users embedded />
          </TabsContent>
          <TabsContent value="perfis" className="mt-4">
            <Profiles embedded />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
