import { and, eq, isNull, or } from "drizzle-orm";
import { acordos } from "../drizzle/schema";

/** Condição SQL equivalente a shared/acordo-vivo.ts#acordoVivo. */
export function condicaoAcordoVivo() {
  return or(eq(acordos.status, "ativo"), and(eq(acordos.status, "inadimplente"), isNull(acordos.dataQuebra)));
}
