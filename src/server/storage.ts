import { chmod, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { isRecord } from "../shared/types.js";
import { LocalizedError } from "../shared/i18n.js";
import type { Connection } from "../shared/types.js";
import { portalUrl } from "./zermelo.js";

const storageDir = join(homedir(), ".zermelo-rooster");
const storageFile = join(storageDir, "connection.json");

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export async function loadConnection(): Promise<Connection | null> {
  let contents: string;
  try {
    contents = await readFile(storageFile, "utf8");
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
  const connection: unknown = JSON.parse(contents);
  if (!isRecord(connection) || typeof connection.portal !== "string" ||
      typeof connection.token !== "string" || !connection.token) {
    throw new LocalizedError("invalidStoredConnection");
  }
  portalUrl(connection.portal);
  return { portal: connection.portal, token: connection.token };
}

export async function saveConnection(connection: Connection): Promise<void> {
  await mkdir(storageDir, { recursive: true, mode: 0o700 });
  await chmod(storageDir, 0o700);
  const temporary = join(storageDir, `connection-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, JSON.stringify(connection), { mode: 0o600, flag: "wx" });
    await rename(temporary, storageFile);
  } catch (error) {
    await unlink(temporary).catch((cleanupError: unknown) => {
      if (!isMissing(cleanupError)) console.error("Tijdelijk bestand verwijderen mislukt:", cleanupError);
    });
    throw error;
  }
}

export async function removeConnection(): Promise<void> {
  try {
    await unlink(storageFile);
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}
