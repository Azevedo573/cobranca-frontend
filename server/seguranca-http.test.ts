import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import express from "express";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aplicarSegurancaHttp } from "./_core/seguranca-http";
import { serveStatic } from "./_core/vite";

// Pasta de build de teste, com um JS e as versões .br/.gz geradas no build.
let base = "";
let pasta = "";
const conteudoJs = "console.log('ok');".repeat(200);

beforeAll(async () => {
  pasta = fs.mkdtempSync(path.join(os.tmpdir(), "seg-http-"));
  fs.mkdirSync(path.join(pasta, "assets"));
  fs.writeFileSync(path.join(pasta, "index.html"), "<!doctype html><title>t</title>");
  fs.writeFileSync(path.join(pasta, "assets", "app-abc123.js"), conteudoJs);
  fs.writeFileSync(path.join(pasta, "assets", "app-abc123.js.br"), zlib.brotliCompressSync(conteudoJs));
  fs.writeFileSync(path.join(pasta, "assets", "app-abc123.js.gz"), zlib.gzipSync(conteudoJs));
  const app = express();
  aplicarSegurancaHttp(app);
  app.get("/api/ping", (_req, res) => { res.json({ ok: true }); });
  serveStatic(app, pasta);
  await new Promise<void>((ok) => {
    const servidor = app.listen(0, () => { base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`; ok(); });
    afterAll(() => servidor.close());
  });
});

describe("cabeçalhos de segurança", () => {
  it("aplica os cabeçalhos e remove X-Powered-By", async () => {
    const r = await fetch(`${base}/api/ping`);
    expect(r.headers.get("x-powered-by")).toBeNull();
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(r.headers.get("content-security-policy")).toBe("frame-ancestors 'self'");
    expect(r.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(r.headers.get("strict-transport-security")).toBeNull();
  });

  it("envia HSTS só quando a requisição veio por HTTPS (proxy)", async () => {
    const r = await fetch(`${base}/api/ping`, { headers: { "x-forwarded-proto": "https" } });
    expect(r.headers.get("strict-transport-security")).toBe("max-age=31536000");
  });
});

describe("arquivos estáticos", () => {
  it("entrega brotli com cache longo quando o navegador aceita", async () => {
    const r = await fetch(`${base}/assets/app-abc123.js`, { headers: { "accept-encoding": "br, gzip" } });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-encoding")).toBe("br");
    expect(r.headers.get("content-type")).toContain("text/javascript");
    expect(r.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(await r.text()).toBe(conteudoJs); // fetch descomprime
  });

  it("usa gzip quando brotli não é aceito e o original quando nada é aceito", async () => {
    const gz = await fetch(`${base}/assets/app-abc123.js`, { headers: { "accept-encoding": "gzip" } });
    expect(gz.headers.get("content-encoding")).toBe("gzip");
    const puro = await fetch(`${base}/assets/app-abc123.js`, { headers: { "accept-encoding": "identity" } });
    expect(puro.headers.get("content-encoding")).toBeNull();
    expect(puro.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(await puro.text()).toBe(conteudoJs);
  });

  it("não sai da pasta de assets", async () => {
    const r = await fetch(`${base}/assets/..%2findex.html`, { headers: { "accept-encoding": "br" } });
    expect(r.headers.get("content-encoding")).toBeNull();
  });

  it("arquivo de /assets inexistente responde 404, e não o HTML", async () => {
    const r = await fetch(`${base}/assets/versao-antiga-xyz.js`);
    expect(r.status).toBe(404);
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("o HTML sempre é revalidado", async () => {
    const r = await fetch(`${base}/devedores`);
    expect(r.headers.get("cache-control")).toBe("no-cache");
    expect(await r.text()).toContain("<title>t</title>");
  });
});
