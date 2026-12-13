/**
 * Instâncias de WhatsApp na Evolution: criação, webhook e conexão por QR Code.
 *
 * Cada linha de whatsappInstancias vira a instância "luminus-<id>" na Evolution.
 * Linhas antigas da Z-API são migradas no primeiro "Conectar": o histórico de
 * conversas continua, porque o id da linha não muda.
 */

import crypto from "node:crypto";
import type { Request } from "express";
import { eq } from "drizzle-orm";
import { whatsappInstancias } from "../drizzle/schema";
import type { getDb } from "./db";
import {
  configurarWebhookInstancia,
  criarInstancia,
  getQRCode,
  instanciaExiste,
  nomeInstanciaEvolution,
  type WebhookConfigEvolution,
} from "./evolution-service";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Instancia = typeof whatsappInstancias.$inferSelect;

export function instanciaMigrada(inst: Pick<Instancia, "id" | "instanceId">): boolean {
  return inst.instanceId === nomeInstanciaEvolution(inst.id);
}

export function segredoValido(s: string | null | undefined): boolean {
  return typeof s === "string" && /^[a-f0-9]{48}$/.test(s);
}

export function novoSegredo(): string {
  return crypto.randomBytes(24).toString("hex");
}

/** Endereço público do sistema, para a Evolution chamar o webhook. */
export function urlPublicaSistema(req?: Pick<Request, "headers"> | null): string {
  const env =
    process.env.EVOLUTION_WEBHOOK_BASE_URL?.trim() || process.env.PUBLIC_URL?.trim() || process.env.VITE_APP_URL?.trim() || "";
  if (env) return env.replace(/\/+$/, "");
  const h = req?.headers ?? {};
  const host = String(h["x-forwarded-host"] ?? h.host ?? "").split(",")[0].trim();
  if (!host) throw new Error("Não foi possível descobrir o endereço do sistema. Defina PUBLIC_URL no .env.");
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const proto = String(h["x-forwarded-proto"] ?? (local ? "http" : "https")).split(",")[0].trim();
  return `${proto}://${host}`;
}

export function urlWebhook(base: string, instanciaId: number, segredo: string): string {
  return `${base}/api/webhook/whatsapp/${instanciaId}/${segredo}`;
}

/** URL para exibir na tela (sem o segredo). */
export function urlWebhookExibicao(base: string, instanciaId: number): string {
  return `${base}/api/webhook/whatsapp/${instanciaId}/••••••`;
}

/**
 * Garante a instância na Evolution com o webhook certo e grava nome, token e
 * segredo na linha. Não mostra segredos para ninguém.
 */
export async function prepararInstanciaEvolution(db: Db, inst: Instancia, baseUrl: string): Promise<Instancia> {
  const nome = nomeInstanciaEvolution(inst.id);
  const migrada = instanciaMigrada(inst);
  const segredo = migrada && segredoValido(inst.clientToken) ? inst.clientToken : novoSegredo();
  const webhook: WebhookConfigEvolution = { url: urlWebhook(baseUrl, inst.id, segredo), segredo };

  let token = migrada ? inst.token : "";
  if (!(await instanciaExiste(nome))) {
    token = (await criarInstancia(nome, webhook)).token;
  }
  const atualizada = { instanceId: nome, token: token || inst.token || "", clientToken: segredo, webhookUrl: urlWebhookExibicao(baseUrl, inst.id) };
  // Grava antes de configurar o webhook: mensagens que chegarem já encontram o segredo novo.
  await db.update(whatsappInstancias).set(atualizada).where(eq(whatsappInstancias.id, inst.id));
  await configurarWebhookInstancia({ instanceId: nome, token: atualizada.token }, webhook);
  return { ...inst, ...atualizada };
}

export async function conectarInstancia(db: Db, inst: Instancia, baseUrl: string) {
  const pronta = await prepararInstanciaEvolution(db, inst, baseUrl);
  const qr = await getQRCode({ instanceId: pronta.instanceId, token: pronta.token });
  return { ...qr, instanceName: pronta.instanceId };
}

/** Linha sem credenciais, para enviar à tela. */
export function instanciaPublica(inst: Instancia) {
  const { token: _t, clientToken: _c, ...resto } = inst;
  return { ...resto, migrada: instanciaMigrada(inst) };
}
