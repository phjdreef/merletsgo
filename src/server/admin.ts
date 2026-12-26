import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { link, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { isRecord } from "../shared/types.js";
import { LocalizedError } from "../shared/i18n.js";
import { storageDir } from "./storage.js";

const scrypt = promisify(scryptCallback);
const pinFile = join(storageDir, "admin-pin.json");
const sessions = new Map<string, { last: number; created: number }>();
let busy = false;
let failures = 0;
let blockedUntil = 0;

function missing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function loadPin(): Promise<{ salt: string; hash: string } | null> {
  let contents: string;
  try {
    contents = await readFile(pinFile, "utf8");
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
  const data: unknown = JSON.parse(contents);
  if (!isRecord(data) || typeof data.salt !== "string" || !/^[0-9a-f]{32}$/.test(data.salt) ||
      typeof data.hash !== "string" || !/^[0-9a-f]{128}$/.test(data.hash)) {
    throw new LocalizedError("invalidStoredPin");
  }
  return { salt: data.salt, hash: data.hash };
}

export async function pinConfigured(): Promise<boolean> {
  return (await loadPin()) !== null;
}

export async function authenticate(pin: unknown, setup: boolean): Promise<string> {
  if (busy || Date.now() < blockedUntil) throw new LocalizedError("pinRateLimited");
  if (typeof pin !== "string" || !/^\d{6,10}$/.test(pin)) throw new LocalizedError("invalidPin");
  busy = true;
  try {
    const stored = await loadPin();
    if (setup) {
      if (stored) throw new LocalizedError("pinAlreadySet");
      const salt = randomBytes(16).toString("hex");
      const hash = (await scrypt(pin, salt, 64) as Buffer).toString("hex");
      const temporary = join(storageDir, `${randomBytes(16).toString("hex")}.pin.tmp`);
      try {
        await writeFile(temporary, JSON.stringify({ salt, hash }), { mode: 0o600, flag: "wx" });
        await link(temporary, pinFile);
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "EEXIST") throw new LocalizedError("pinAlreadySet");
        throw error;
      } finally {
        try {
          await unlink(temporary);
        } catch (error) {
          if (!missing(error)) console.error("Tijdelijk pincodebestand verwijderen mislukt:", error);
        }
      }
    } else {
      if (!stored) throw new LocalizedError("pinNotSet");
      const actual = await scrypt(pin, stored.salt, 64) as Buffer;
      if (!timingSafeEqual(actual, Buffer.from(stored.hash, "hex"))) {
        failures++;
        if (failures >= 5) {
          failures = 0;
          blockedUntil = Date.now() + 60_000;
        }
        throw new LocalizedError("wrongPin");
      }
    }
    failures = 0;
    const now = Date.now();
    for (const [token, session] of sessions) {
      if (now - session.last > 120_000 || now - session.created > 900_000) sessions.delete(token);
    }
    const token = randomBytes(32).toString("hex");
    sessions.set(token, { last: now, created: now });
    return token;
  } finally {
    busy = false;
  }
}

export function authorized(token: unknown): boolean {
  if (typeof token !== "string") return false;
  const session = sessions.get(token);
  const now = Date.now();
  if (!session) return false;
  if (now - session.last > 120_000 || now - session.created > 900_000) {
    sessions.delete(token);
    return false;
  }
  session.last = now;
  return true;
}

export function endSession(token: unknown): void {
  if (typeof token === "string") sessions.delete(token);
}
