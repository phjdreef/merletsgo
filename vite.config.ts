import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { readFileSync } from "node:fs";
import { isRecord } from "./src/shared/types.js";
import { viteStaticCopy } from "vite-plugin-static-copy";

const metadata: unknown = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
if (!isRecord(metadata) || typeof metadata.version !== "string") throw new Error("Ongeldige appversie.");

export default defineConfig({
  plugins: [react(), tailwindcss(), viteStaticCopy({
    targets: [
      { src: "node_modules/piper-tts-web/dist/piper/*", dest: "piper", rename: { stripBase: true } },
      { src: "node_modules/piper-tts-web/dist/onnx/ort-wasm-simd-threaded.wasm", dest: "onnx", rename: { stripBase: true } },
      { src: "node_modules/piper-tts-web/dist/worker/{OnnxWebWorker,PhonemizeWebWorker}.js", dest: "worker", rename: { stripBase: true } },
    ],
  })],
  define: {
    __APP_VERSION__: JSON.stringify(metadata.version),
    __APP_BUILD__: JSON.stringify(process.env.APP_BUILD || metadata.version),
  },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: { outDir: "dist/client", emptyOutDir: true },
});
