import { jsxLocPlugin } from "@builder.io/vite-plugin-jsx-loc";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "path";
import { promisify } from "node:util";
import zlib from "node:zlib";
import { defineConfig, type Plugin } from "vite";
import { vitePluginManusRuntime } from "vite-plugin-manus-runtime";

/**
 * Script de analytics (Umami) só entra no HTML quando as duas variáveis
 * existem. Sem elas, o navegador pedia "%VITE_ANALYTICS_ENDPOINT%/umami"
 * em toda página e recebia erro.
 */
function analyticsOpcional(): Plugin {
  let endpoint = "";
  let websiteId = "";
  return {
    name: "analytics-opcional",
    configResolved(config) {
      endpoint = String(config.env.VITE_ANALYTICS_ENDPOINT ?? "").replace(/\/+$/, "");
      websiteId = String(config.env.VITE_ANALYTICS_WEBSITE_ID ?? "");
    },
    transformIndexHtml() {
      if (!/^https?:\/\//.test(endpoint) || !websiteId) return [];
      return [{
        tag: "script",
        attrs: { defer: true, src: `${endpoint}/umami`, "data-website-id": websiteId },
        injectTo: "body",
      }];
    },
  };
}

/**
 * Gera .br e .gz ao lado de cada JS/CSS/SVG do build, usando só o zlib do
 * Node. O servidor entrega a versão comprimida quando o navegador aceita.
 */
function comprimirBuild(): Plugin {
  const brotli = promisify(zlib.brotliCompress);
  const gzip = promisify(zlib.gzip);
  let outDir = "";
  return {
    name: "comprimir-build",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const pasta = path.join(outDir, "assets");
      if (!fs.existsSync(pasta)) return;
      const arquivos = fs.readdirSync(pasta).filter((nome) => /\.(js|css|svg|json)$/.test(nome));
      await Promise.all(arquivos.map(async (nome) => {
        const caminho = path.join(pasta, nome);
        const conteudo = await fs.promises.readFile(caminho);
        if (conteudo.length < 1024) return;
        const [br, gz] = await Promise.all([
          brotli(conteudo, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }),
          gzip(conteudo, { level: 9 }),
        ]);
        await Promise.all([
          fs.promises.writeFile(`${caminho}.br`, br),
          fs.promises.writeFile(`${caminho}.gz`, gz),
        ]);
      }));
    },
  };
}

// Ferramentas do editor Manus só no modo de desenvolvimento: no build de
// produção elas inseriam ~370 KB de script no HTML e atributos data-loc com
// caminhos do código-fonte em cada elemento.
const somenteDesenvolvimento = (plugin: Plugin): Plugin => ({ ...plugin, apply: "serve" });

const plugins = [
  react(),
  tailwindcss(),
  somenteDesenvolvimento(jsxLocPlugin() as Plugin),
  somenteDesenvolvimento(vitePluginManusRuntime() as Plugin),
  analyticsOpcional(),
  comprimirBuild(),
];

export default defineConfig({
  plugins,
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  envDir: path.resolve(import.meta.dirname),
  root: path.resolve(import.meta.dirname, "client"),
  publicDir: path.resolve(import.meta.dirname, "client", "public"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    host: true,
    allowedHosts: [
      ".manuspre.computer",
      ".manus.computer",
      ".manus-asia.computer",
      ".manuscomputer.ai",
      ".manusvm.computer",
      "localhost",
      "127.0.0.1",
    ],
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});
