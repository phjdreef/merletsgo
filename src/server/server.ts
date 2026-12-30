import http from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { totalmem } from "node:os";
import { fileURLToPath } from "node:url";
import lockfile from "proper-lockfile";
import { isRecord, isSettings } from "../shared/types.js";
import { screenMode } from "../shared/screen.js";
import type { Settings } from "../shared/types.js";
import { LocalizedError, errorMessage, translate } from "../shared/i18n.js";
import type { MessageKey } from "../shared/i18n.js";
import { exchangeCode, getProjects, getSchedule } from "./zermelo.js";
import { loadConnection, loadSettings, removeConnection, saveConnection, saveSettings, storageDir } from "./storage.js";
import { authenticate, authorized, endSession, pinConfigured } from "./admin.js";
import { exitKiosk } from "./kiosk.js";

const clientDir = fileURLToPath(new URL("../client/", import.meta.url));
const metadata: unknown = JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8"));
if (!isRecord(metadata) || typeof metadata.version !== "string") throw new Error("Ongeldige appversie.");
const build = process.env.APP_BUILD || metadata.version;
const port = Number(process.env.PORT || 3210);
const origin = `http://127.0.0.1:${port}`;
let settingsWrites: Promise<void> = Promise.resolve();

function writeSettings<T>(action: () => Promise<T>): Promise<T> {
  const result = settingsWrites.then(action);
  settingsWrites = result.then(() => undefined, () => undefined);
  return result;
}

function reply(res: ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(data));
}

function replyError(res: ServerResponse, status: number, key: MessageKey): void {
  const localized = { key };
  reply(res, status, { error: translate("nl", key), localized });
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let data = "";
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 4096) throw new LocalizedError("requestTooLarge");
  }
  try {
    const parsed: unknown = JSON.parse(data || "{}");
    if (!isRecord(parsed)) throw new Error();
    return parsed;
  } catch {
    throw new LocalizedError("invalidRequest");
  }
}

async function serveFile(res: ServerResponse, path: string): Promise<boolean> {
  const asset = /^\/assets\/[a-zA-Z0-9_.-]+\.(js|css)$/.exec(path);
  const runtime = /^\/(?:piper\/piper_phonemize\.(?:wasm|data)|onnx\/ort-wasm-simd-threaded\.wasm|worker\/(?:OnnxWebWorker|PhonemizeWebWorker)\.js)$/.test(path);
  if (path !== "/" && !asset && !runtime) return false;
  const file = path === "/" ? "index.html" : path.slice(1);
  const type = path === "/" ? "text/html" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : path.endsWith(".wasm") ? "application/wasm" : "application/octet-stream";
  let content: Buffer;
  try {
    content = await readFile(join(clientDir, file));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return false;
    throw error;
  }
  res.writeHead(200, {
    "Content-Type": type.startsWith("text/") ? `${type}; charset=utf-8` : type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'self'; script-src 'self' blob: 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' blob: https://huggingface.co https://*.aws.cdn.hf.co; media-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
  });
  res.end(content);
  return true;
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.headers.host !== `127.0.0.1:${port}`) return replyError(res, 403, "invalidHost");
  const path = new URL(req.url || "/", origin).pathname;
  if (req.method === "GET" && await serveFile(res, path)) return;
  if (req.method === "GET" && path === "/screen-mode") {
    const settings = await loadSettings();
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(screenMode(settings?.screenSchedule));
    return;
  }
  if (req.method !== "POST" || !path.startsWith("/api/")) return replyError(res, 404, "notFound");
  if (req.headers.origin !== origin || req.headers["content-type"] !== "application/json") {
    return replyError(res, 403, "forbidden");
  }
  const input = await body(req);
  if (path === "/api/build") return reply(res, 200, { build });
  if (path === "/api/speech/capacity") return reply(res, 200, { maxVoices: totalmem() >= 1.5 * 1024 ** 3 ? 4 : 1 });
  if (path === "/api/settings") return reply(res, 200, { settings: await loadSettings() });
  if (path === "/api/screen/status") {
    let available = false;
    try {
      const marker = await stat(join(storageDir, "screen.ready"));
      const age = Date.now() - marker.mtimeMs;
      available = marker.isFile() && age >= 0 && age < 30_000;
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
    return reply(res, 200, { available });
  }
  if (path === "/api/admin/status") return reply(res, 200, { configured: await pinConfigured() });
  if (path === "/api/admin/auth") {
    if (typeof input.setup !== "boolean") return replyError(res, 400, "invalidRequest");
    return reply(res, 200, { token: await authenticate(input.pin, input.setup) });
  }
  if (path === "/api/admin/end") {
    endSession(req.headers["x-admin-token"]);
    return reply(res, 200, { ended: true });
  }
  if (path === "/api/settings/language") {
    if ((input.language !== "nl" && input.language !== "en") || Object.keys(input).length !== 1) return replyError(res, 400, "invalidSettings");
    const language = input.language;
    const settings = await writeSettings(async () => {
      const stored = await loadSettings();
      const next: Settings = { ...(stored ?? { inactivitySeconds: 10, reminderMinutes: 5, project: "", selectedProject: "" }), language };
      await saveSettings(next);
      return next;
    });
    return reply(res, 200, { settings });
  }
  if (["/api/settings/save", "/api/connect", "/api/disconnect", "/api/kiosk/exit"].includes(path) &&
      !authorized(req.headers["x-admin-token"])) return replyError(res, 401, "pinRequired");
  if (path === "/api/kiosk/exit") {
    await exitKiosk();
    return reply(res, 200, { closed: true });
  }
  if (path === "/api/settings/save") {
    if (!isSettings(input)) return replyError(res, 400, "invalidSettings");
    const { language, inactivitySeconds, reminderMinutes, project, selectedProject, screenSchedule } = input;
    const settings = { language, inactivitySeconds, reminderMinutes, project, selectedProject, ...(screenSchedule && { screenSchedule }) };
    await writeSettings(() => saveSettings(settings));
    return reply(res, 200, { settings });
  }
  if (path === "/api/connect") {
    const connection = await exchangeCode(input.portal, input.code);
    try {
      await saveConnection(connection);
    } catch (error) {
      console.error("Opslaan van de verbinding is mislukt:", error);
      throw new LocalizedError("saveConnectionFailed");
    }
    return reply(res, 200, { portal: connection.portal });
  }
  if (path === "/api/disconnect") {
    await removeConnection();
    return reply(res, 200, { connected: false });
  }
  const connection = await loadConnection();
  if (path === "/api/status") return reply(res, 200, { connected: !!connection, portal: connection?.portal });
  if (!connection) return replyError(res, 401, "connectFirst");
  if (path === "/api/projects") return reply(res, 200, { projects: await getProjects(connection) });
  if (path === "/api/schedule") return reply(res, 200, { appointments: await getSchedule(connection, input) });
  return replyError(res, 404, "notFound");
}

if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT moet tussen 1 en 65535 liggen.");
await mkdir(storageDir, { recursive: true, mode: 0o700 });
try {
  await lockfile.lock(storageDir, { lockfilePath: join(storageDir, "server.lock") });
} catch (error) {
  if (error instanceof Error && "code" in error && error.code === "ELOCKED") {
    console.error("MerLet's Go! draait al. Stop eerst de bestaande instantie.");
    process.exit(1);
  }
  throw error;
}

http.createServer((req, res) => {
  handle(req, res).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Er is een fout opgetreden.";
    console.error("Verzoek mislukt:", message);
    if (!res.headersSent) reply(res, 400, { error: message, localized: errorMessage(error) });
    else res.destroy();
  });
}).listen(port, "127.0.0.1", () => console.log(`MerLet's Go! staat klaar op ${origin}`));
