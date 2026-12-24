import { chmod, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { isRecord, isSettings } from "../shared/types.js";
import { LocalizedError } from "../shared/i18n.js";
import type { Connection, Settings } from "../shared/types.js";
import { portalUrl } from "./zermelo.js";

const newStorageDir = join(homedir(), ".merletsgo");
const legacyStorageDir = join(homedir(), ".zermelo-rooster");
export const storageDir = existsSync(newStorageDir) || !existsSync(legacyStorageDir) ? newStorageDir : legacyStorageDir;
const storageFile = join(storageDir, "connection.json");
const settingsFile = join(storageDir, "settings.json");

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

async function saveJson(file: string, value: unknown): Promise<void> {
  await mkdir(storageDir, { recursive: true, mode: 0o700 });
  await chmod(storageDir, 0o700);
  const temporary = join(storageDir, `${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, JSON.stringify(value), { mode: 0o600, flag: "wx" });
    await rename(temporary, file);
  } catch (error) {
    await unlink(temporary).catch((cleanupError: unknown) => {
      if (!isMissing(cleanupError)) console.error("Tijdelijk bestand verwijderen mislukt:", cleanupError);
    });
    throw error;
  }
}

export async function saveConnection(connection: Connection): Promise<void> {
  await saveJson(storageFile, connection);
}

export async function loadSettings(): Promise<Settings | null> {
  let contents: string;
  try {
    contents = await readFile(settingsFile, "utf8");
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
  const settings: unknown = JSON.parse(contents);
  if (!isSettings(settings)) throw new LocalizedError("invalidStoredSettings");
  return settings;
}

export async function saveSettings(settings: Settings): Promise<void> {
  await saveJson(settingsFile, settings);
}

export async function removeConnection(): Promise<void> {
  try {
    await unlink(storageFile);
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}
