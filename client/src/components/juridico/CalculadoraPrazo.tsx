import { trpc } from "@/lib/trpc";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Calculator, Loader2 } from "lucide-react";

export type CalculoPrazoForm = {
  ativo: boolean;
  dataPublicacao: string;
  diasPrazo: string;
  contagem: "uteis" | "corridos";
  disponibilizacao: boolean;
};

export const CALCULO_VAZIO: CalculoPrazoForm = {
  ativo: true,
  dataPublicacao: "",
  diasPrazo: "15",
  contagem: "uteis",
  disponibilizacao: false,
};

const dataBR = (dia: string) => dia.split("-").reverse().join("/");

/** Dados prontos para enviar ao servidor, ou null quando o cálculo não está em uso/completo. */
export function calculoParaEnvio(c: CalculoPrazoForm) {
  const dias = Number(c.diasPrazo);
  if (!c.ativo || !c.dataPublicacao || !Number.isInteger(dias) || dias < 1 || dias > 365) return null;
  return {
    dataPublicacao: c.dataPublicacao,
    diasPrazo: dias,
    contagemPrazo: c.contagem,
    disponibilizacao: c.disponibilizacao,
  };
}

/**
 * Conta o prazo fatal a partir da publicação, em dias úteis (feriados, recesso e
 * suspensões cadastradas) ou corridos. O servidor refaz a conta ao salvar.
 */
export function CalculadoraPrazo({
  value,
  onChange,
}: {
  value: CalculoPrazoForm;
  onChange: (value: CalculoPrazoForm) => void;
}) {
  const envio = calculoParaEnvio(value);
  const calculo = trpc.prazos.calcular.useQuery(
    envio
      ? {
          data: envio.dataPublicacao,
          dias: envio.diasPrazo,
          contagem: envio.contagemPrazo,
          disponibilizacao: envio.disponibilizacao,
        }
      : { data: "2000-01-01", dias: 1, contagem: "uteis", disponibilizacao: false },
    { enabled: !!envio }
  );
  const set = (patch: Partial<CalculoPrazoForm>) => onChange({ ...value, ...patch });

  return (
    <div className="rounded-md border p-3 space-y-2">
      <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
        <input
          type="checkbox"
          className="h-4 w-4"
          checked={value.ativo}
          onChange={e => set({ ativo: e.target.checked })}
        />
        <Calculator className="w-4 h-4" />
        Calcular pela data da publicação
      </label>
      {value.ativo && (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1 col-span-1">
              <Label htmlFor="campo-publicacao" className="text-xs">Publicação</Label>
              <Input id="campo-publicacao"
                type="date"
                className="h-8"
                value={value.dataPublicacao}
                onChange={e => set({ dataPublicacao: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="campo-dias" className="text-xs">Dias</Label>
              <Input id="campo-dias"
                type="number"
                min={1}
                max={365}
                className="h-8"
                value={value.diasPrazo}
                onChange={e => set({ diasPrazo: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="campo-contagem" className="text-xs">Contagem</Label>
              <select id="campo-contagem"
                className="h-8 w-full rounded-md border bg-background px-2 text-sm"
                value={value.contagem}
                onChange={e => set({ contagem: e.target.value as CalculoPrazoForm["contagem"] })}
              >
                <option value="uteis">Dias úteis</option>
                <option value="corridos">Dias corridos</option>
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              className="h-3.5 w-3.5"
              checked={value.disponibilizacao}
              onChange={e => set({ disponibilizacao: e.target.checked })}
            />
            A data é a da disponibilização no DJe (publicação no dia útil seguinte)
          </label>
          {envio && (
            <div className="text-xs rounded bg-muted/60 p-2">
              {calculo.isLoading ? (
                <span className="flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" /> Calculando…
                </span>
              ) : calculo.data ? (
                <>
                  <p className="font-medium text-foreground">
                    Prazo fatal: {dataBR(calculo.data.vencimento)}
                  </p>
                  <p className="text-muted-foreground">
                    Contagem a partir de {dataBR(calculo.data.inicioContagem)}
                    {calculo.data.diasNaoUteis.length > 0 &&
                      ` · ${calculo.data.diasNaoUteis.length} dia(s) não útil(eis) pulado(s)`}
                  </p>
                  {calculo.data.diasNaoUteis
                    .filter(d => !/^(Sábado|Domingo)$/.test(d.motivo))
                    .slice(0, 4)
                    .map(d => (
                      <p key={d.dia} className="text-muted-foreground">
                        {dataBR(d.dia)}: {d.motivo}
                      </p>
                    ))}
                </>
              ) : (
                <span className="text-destructive">Não foi possível calcular.</span>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
