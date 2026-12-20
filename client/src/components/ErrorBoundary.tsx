import { cn } from "@/lib/utils";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { Component, ErrorInfo, ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

const botaoBase = "inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Fica no console do navegador para diagnóstico; nunca é exibido ao cliente.
    console.error("Erro ao exibir a tela:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="flex items-center justify-center min-h-screen p-6 bg-background">
          <div role="alert" className="flex flex-col items-center text-center w-full max-w-md">
            <AlertTriangle aria-hidden="true" size={40} className="text-destructive mb-5 flex-shrink-0" />

            <h1 className="text-xl font-semibold text-foreground mb-2">Esta tela não pôde ser exibida</h1>
            <p className="text-sm text-muted-foreground mb-6">
              Recarregue a página. Se o problema continuar, volte ao início e avise o escritório
              informando qual tela você estava abrindo.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className={cn(botaoBase, "bg-primary text-primary-foreground hover:opacity-90")}
              >
                <RotateCcw aria-hidden="true" size={16} />
                Recarregar
              </button>
              <button
                type="button"
                onClick={() => window.location.assign("/")}
                className={cn(botaoBase, "border border-border bg-background text-foreground hover:bg-muted")}
              >
                <Home aria-hidden="true" size={16} />
                Voltar ao início
              </button>
            </div>

            {import.meta.env.DEV && this.state.error?.stack && (
              <pre className="mt-6 p-4 w-full text-left text-xs rounded bg-muted text-muted-foreground overflow-auto whitespace-break-spaces">
                {this.state.error.stack}
              </pre>
            )}
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
