import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { readFileSync } from "node:fs";
import { isRecord } from "./src/shared/types.js";

const metadata: unknown = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
if (!isRecord(metadata) || typeof metadata.version !== "string") throw new Error("Ongeldige appversie.");

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(metadata.version),
    __APP_BUILD__: JSON.stringify(process.env.APP_BUILD || metadata.version),
  },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: { outDir: "dist/client", emptyOutDir: true },
});
