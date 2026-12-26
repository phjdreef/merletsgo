import { randomUUID } from "node:crypto";
import { readFile, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { LocalizedError } from "../shared/i18n.js";
import { storageDir } from "./storage.js";

const marker = join(storageDir, "kiosk.ready");
const request = join(storageDir, "kiosk.request");
const acknowledgement = join(storageDir, "kiosk.ack");
let busy = false;

function missing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function remove(path: string): Promise<void> {
  try {
    await unlink(path);
  } catch (error) {
    if (!missing(error)) throw error;
  }
}

export async function exitKiosk(): Promise<void> {
  if (busy) throw new LocalizedError("kioskFailed");
  busy = true;
  const id = randomUUID();
  let written = false;
  try {
    try {
      const info = await stat(marker);
      if (Math.abs(Date.now() - info.mtimeMs) > 4000) throw new LocalizedError("kioskUnavailable");
    } catch (error) {
      if (missing(error)) throw new LocalizedError("kioskUnavailable");
      throw error;
    }
    await remove(acknowledgement);
    await writeFile(request, id, { mode: 0o600, flag: "wx" });
    written = true;
    for (let i = 0; i < 50; i++) {
      await delay(100);
      try {
        if ((await readFile(acknowledgement, "utf8")).trim() === id) return;
      } catch (error) {
        if (!missing(error)) throw error;
      }
    }
    throw new LocalizedError("kioskFailed");
  } finally {
    try {
      if (written) await remove(request);
      await remove(acknowledgement);
    } finally {
      busy = false;
    }
  }
}
