import { describe, expect, it } from "vitest";
import { etiquetasDeTexto, normalizarEtiquetas } from "../shared/juridico-tarefas";

describe("etiquetas de tarefa", () => {
  it("normaliza, remove repetidas e separadores e limita a 8", () => {
    expect(normalizarEtiquetas(["  Urgente ", "urgente", "Cliente, VIP", ""])).toEqual(["urgente", "cliente vip"]);
    expect(normalizarEtiquetas(Array.from({ length: 12 }, (_, i) => `e${i}`))).toHaveLength(8);
    expect(normalizarEtiquetas(["x".repeat(50)])[0]).toHaveLength(30);
  });
  it("lê o texto gravado", () => {
    expect(etiquetasDeTexto("urgente,cliente vip")).toEqual(["urgente", "cliente vip"]);
    expect(etiquetasDeTexto(null)).toEqual([]);
  });
});
