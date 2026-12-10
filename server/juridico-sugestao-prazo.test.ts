import { describe, expect, it, vi } from "vitest";
vi.mock("./_core/env", () => ({ ENV: { forgeApiKey: "" } }));
import { analisarPorRegras, sugerirPrazo } from "./juridico-sugestao-prazo";

describe("analisarPorRegras", () => {
  it("lê prazo numérico com extenso e identifica contestação", () => {
    const r = analisarPorRegras("Cite-se o réu para, querendo, apresentar contestação no prazo de 15 (quinze) dias, sob pena de revelia.");
    expect(r.encontrouPrazo).toBe(true);
    expect(r.dias).toBe(15);
    expect(r.contagem).toBe("uteis");
    expect(r.ato).toBe("Contestação");
    expect(r.tarefas.length).toBeGreaterThan(0);
    expect(r.trecho).toContain("prazo de 15");
  });
  it("lê prazo por extenso e manifestação", () => {
    const r = analisarPorRegras("Manifeste-se a parte autora em cinco dias sobre a certidão do oficial.");
    expect(r.dias).toBe(5);
    expect(r.ato).toBe("Manifestação");
  });
  it("respeita prazo em dias corridos", () => {
    expect(analisarPorRegras("Pague o débito no prazo de 3 (três) dias corridos.").contagem).toBe("corridos");
  });
  it("detecta audiência designada sem prazo", () => {
    const r = analisarPorRegras("Designo audiência de conciliação para o dia 12/04/2027, às 14:30, na sala 3.");
    expect(r.encontrouPrazo).toBe(false);
    expect(r.audiencia).toEqual({ data: "2027-04-12", hora: "14:30" });
    expect(r.tarefas[0].titulo).toMatch(/audiência/i);
  });
  it("não inventa prazo quando o texto não tem", () => {
    const r = analisarPorRegras("Junte-se. Aguarde-se o retorno do mandado.");
    expect(r.encontrouPrazo).toBe(false);
    expect(r.dias).toBeNull();
    expect(r.tarefas).toEqual([]);
  });
});

describe("sugerirPrazo", () => {
  it("usa só as regras quando a IA não está configurada", async () => {
    const r = await sugerirPrazo("Intime-se para réplica no prazo de 15 dias.");
    expect(r.fonte).toBe("regras");
    expect(r.ato).toBe("Réplica");
  });
});
