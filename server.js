import http from "node:http";
import { chmod, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { exchangeCode, getProjects, getSchedule, portalUrl } from "./zermelo.js";

const publicDir = fileURLToPath(new URL("./public/", import.meta.url));
const storageDir = join(homedir(), ".zermelo-rooster");
const storageFile = join(storageDir, "connection.json");
const port = Number(process.env.PORT || 3210);
const origin = `http://127.0.0.1:${port}`;
const files = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/style.css": ["style.css", "text/css; charset=utf-8"],
};

async function loadConnection() {
  let contents;
  try {
    contents = await readFile(storageFile, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  const connection = JSON.parse(contents);
  portalUrl(connection.portal);
  if (typeof connection.token !== "string" || !connection.token) throw new Error("Ongeldig opgeslagen token.");
  return connection;
}

async function saveConnection(connection) {
  await mkdir(storageDir, { recursive: true, mode: 0o700 });
  await chmod(storageDir, 0o700);
  const temporary = join(storageDir, `connection-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, JSON.stringify(connection), { mode: 0o600, flag: "wx" });
    await rename(temporary, storageFile);
  } catch (error) {
    await unlink(temporary).catch((cleanupError) => {
      if (cleanupError.code !== "ENOENT") console.error("Tijdelijk bestand verwijderen mislukt:", cleanupError.message);
    });
    throw error;
  }
}

function reply(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(data));
}

async function body(req) {
  let data = "";
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 4096) throw new Error("Het verzoek is te groot.");
  }
  try {
    const parsed = JSON.parse(data || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    throw new Error("Ongeldig verzoek.");
  }
}

async function handle(req, res) {
  if (req.headers.host !== `127.0.0.1:${port}`) return reply(res, 403, { error: "Ongeldige host." });
  const path = new URL(req.url, origin).pathname;
  if (req.method === "GET" && files[path]) {
    const [file, type] = files[path];
    const content = await readFile(join(publicDir, file));
    res.writeHead(200, {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      "Referrer-Policy": "no-referrer",
    });
    return res.end(content);
  }
  if (req.method !== "POST" || !path.startsWith("/api/")) return reply(res, 404, { error: "Niet gevonden." });
  if (req.headers.origin !== origin || req.headers["content-type"] !== "application/json") {
    return reply(res, 403, { error: "Verzoek niet toegestaan." });
  }
  const input = await body(req);
  if (path === "/api/connect") {
    const connection = await exchangeCode(input.portal, input.code);
    try {
      await saveConnection(connection);
    } catch (error) {
      console.error("Opslaan van de verbinding is mislukt:", error.message);
      throw new Error("De code is ingewisseld, maar de token kon niet worden opgeslagen. Maak een nieuwe code aan.");
    }
    return reply(res, 200, { portal: connection.portal });
  }
  if (path === "/api/disconnect") {
    try {
      await unlink(storageFile);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    return reply(res, 200, { connected: false });
  }
  const connection = await loadConnection();
  if (path === "/api/status") return reply(res, 200, { connected: !!connection, portal: connection?.portal });
  if (!connection) return reply(res, 401, { error: "Maak eerst verbinding met Zermelo." });
  if (path === "/api/projects") return reply(res, 200, { projects: await getProjects(connection) });
  if (path === "/api/schedule") return reply(res, 200, { appointments: await getSchedule(connection, input) });
  return reply(res, 404, { error: "Niet gevonden." });
}

if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT moet tussen 1 en 65535 liggen.");
http.createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error("Verzoek mislukt:", error.message);
    if (!res.headersSent) reply(res, 400, { error: error.message || "Er is een fout opgetreden." });
    else res.destroy();
  });
}).listen(port, "127.0.0.1", () => console.log(`Zermelo Rooster staat klaar op ${origin}`));
