import { useAuth } from "@/_core/hooks/useAuth";
import Sidebar from "./Sidebar";
import { cn } from "@/lib/utils";
import { useState, useEffect, createContext, useContext } from "react";
import { useLocation } from "wouter";
import { Menu } from "lucide-react";

interface LayoutProps {
  children: React.ReactNode;
}

interface SidebarContextType {
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  /** Tela pequena: o menu vira uma gaveta por cima do conteúdo. */
  mobile: boolean;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
}

const SidebarContext = createContext<SidebarContextType>({
  collapsed: false,
  setCollapsed: () => {},
  mobile: false,
  mobileOpen: false,
  setMobileOpen: () => {},
});

export const useSidebarContext = () => useContext(SidebarContext);

const BREAKPOINT_MOBILE = 768;

export default function Layout({ children }: LayoutProps) {
  const { user } = useAuth();
  const [location] = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < BREAKPOINT_MOBILE : false
  );
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const handleResize = () => setMobile(window.innerWidth < BREAKPOINT_MOBILE);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Fecha a gaveta ao trocar de tela ou sair do modo celular
  useEffect(() => {
    setMobileOpen(false);
  }, [location, mobile]);

  // Esc fecha a gaveta
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  // Se não estiver logado, não mostrar sidebar
  if (!user) {
    return <>{children}</>;
  }

  return (
    <SidebarContext.Provider value={{ collapsed: mobile ? false : collapsed, setCollapsed, mobile, mobileOpen, setMobileOpen }}>
      <div className="h-screen overflow-hidden bg-background flex">
        <Sidebar />
        {mobile && mobileOpen && (
          <div
            className="fixed inset-0 z-30 bg-black/40"
            aria-hidden
            onClick={() => setMobileOpen(false)}
          />
        )}
        <main
          className={cn(
            "transition-[margin] duration-300 flex-1 min-h-0 flex flex-col overflow-y-auto",
            mobile ? "ml-0" : collapsed ? "ml-16" : "ml-64"
          )}
        >
          {mobile && (
            <div className="sticky top-0 z-20 flex h-14 flex-shrink-0 items-center gap-3 border-b border-border bg-card px-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-accent"
                aria-label="Abrir menu"
                aria-expanded={mobileOpen}
              >
                <Menu className="h-5 w-5" />
              </button>
              <span className="font-semibold">Gomes &amp; Silva</span>
            </div>
          )}
          {children}
        </main>
      </div>
    </SidebarContext.Provider>
  );
}
