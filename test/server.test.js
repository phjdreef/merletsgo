import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, stat, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function availablePort() {
  const probe = createServer();
  await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const port = probe.address().port;
  await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  return port;
}

test("serveert de gebouwde app lokaal en bewaart de API-beveiliging", { timeout: 10000 }, async () => {
  const home = await mkdtemp(join(tmpdir(), "zermelo-server-test-"));
  const port = await availablePort();
  const origin = `http://127.0.0.1:${port}`;
  let child = spawn(process.execPath, ["dist/server/server.js"], {
    env: { ...process.env, HOME: home, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });

  test("staat maar één instantie per gebruiker toe en laat herstarten na stoppen", { timeout: 10000 }, async () => {
    const home = await mkdtemp(join(tmpdir(), "zermelo-lock-test-"));
    const start = (port) => spawn(process.execPath, ["dist/server/server.js"], {
      env: { ...process.env, HOME: home, PORT: String(port) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let first;
    let restarted;
    try {
      const port = await availablePort();
      first = start(port);
      await once(first.stdout, "data");
      const second = start(await availablePort());
      let error = "";
      second.stderr.setEncoding("utf8");
      second.stderr.on("data", (chunk) => { error += chunk; });
      const [exitCode] = await once(second, "exit");
      assert.equal(exitCode, 1);
      assert.match(error, /draait al/);
      assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 200);
      first.kill("SIGTERM");
      await once(first, "exit");
      restarted = start(port);
      await once(restarted.stdout, "data");
      assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 200);
    } finally {
      for (const child of [first, restarted]) {
        if (child && child.exitCode === null && child.signalCode === null) {
          child.kill("SIGTERM");
          await once(child, "exit");
        }
      }
      await rm(home, { recursive: true, force: true });
    }
  });
  try {
    await once(child.stdout, "data");
    const page = await fetch(origin);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-security-policy"), /default-src 'self'/);
    assert.match(page.headers.get("content-security-policy"), /connect-src 'self' blob: https:\/\/huggingface\.co/);
    assert.match(page.headers.get("content-security-policy"), /media-src 'self' blob:/);
    assert.equal(page.headers.get("cross-origin-opener-policy"), "same-origin");
    assert.equal(page.headers.get("cross-origin-embedder-policy"), "require-corp");
    const html = await page.text();
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]);
    assert.equal(assets.length, 2);
    for (const asset of assets) assert.equal((await fetch(origin + asset)).status, 200);
    for (const asset of ["/piper/piper_phonemize.wasm", "/piper/piper_phonemize.data", "/onnx/ort-wasm-simd-threaded.wasm", "/worker/OnnxWebWorker.js", "/worker/PhonemizeWebWorker.js"]) {
      const response = await fetch(origin + asset);
      assert.equal(response.status, 200, asset);
      if (asset.endsWith(".wasm")) assert.equal(response.headers.get("content-type"), "application/wasm");
    }
    assert.equal((await fetch(`${origin}/assets/ontbreekt.js`)).status, 404);
    const request = (requestOrigin) => fetch(`${origin}/api/status`, {
      method: "POST",
      headers: { Origin: requestOrigin, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal((await request("https://voorbeeld.nl")).status, 403);
    const status = await request(origin);
    assert.deepEqual(await status.json(), { connected: false });
    const schedule = await fetch(`${origin}/api/schedule`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(schedule.status, 401);
    assert.deepEqual((await schedule.json()).localized, { key: "connectFirst" });
    let token;
    const settingsRequest = (path, data = {}, authorized = true) => fetch(`${origin}/api/${path}`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json", ...(authorized && token && { "X-Admin-Token": token }) },
      body: JSON.stringify(data),
    });
    assert.deepEqual(await (await settingsRequest("settings")).json(), { settings: null });
    assert.equal((await fetch(`${origin}/screen-mode`)).status, 200);
    assert.equal(await (await fetch(`${origin}/screen-mode`)).text(), "legacy");
    assert.deepEqual(await (await settingsRequest("screen/status")).json(), { available: false });
    await writeFile(join(home, ".merletsgo", "screen.ready"), "");
    assert.deepEqual(await (await settingsRequest("screen/status")).json(), { available: true });
    await unlink(join(home, ".merletsgo", "screen.ready"));
    assert.ok([1, 4].includes((await (await settingsRequest("speech/capacity")).json()).maxVoices));
    assert.deepEqual(await (await settingsRequest("admin/status")).json(), { configured: false });
    for (const path of ["settings/save", "connect", "disconnect", "kiosk/exit"]) {
      assert.equal((await settingsRequest(path)).status, 401, path);
    }
    assert.equal((await settingsRequest("admin/auth", { setup: true, pin: "123" })).status, 400);
    const attempts = await Promise.all([
      settingsRequest("admin/auth", { setup: true, pin: "123456" }),
      settingsRequest("admin/auth", { setup: true, pin: "123456" }),
    ]);
    assert.deepEqual(attempts.map((response) => response.status).sort(), [200, 400]);
    const setup = attempts.find((response) => response.status === 200);
    assert.equal(setup.status, 200);
    token = (await setup.json()).token;
    assert.match(token, /^[0-9a-f]{64}$/);
    assert.equal((await stat(join(home, ".merletsgo", "admin-pin.json"))).mode & 0o777, 0o600);
    assert.doesNotMatch(await readFile(join(home, ".merletsgo", "admin-pin.json"), "utf8"), /123456|999999/);
    assert.equal((await settingsRequest("admin/auth", { setup: true, pin: "999999" })).status, 400);
    assert.equal((await settingsRequest("admin/auth", { setup: false, pin: "999999" })).status, 400);
    assert.equal((await settingsRequest("settings/language", { language: "en", project: "100" })).status, 400);
    const oldSettings = { language: "en", inactivitySeconds: 45, project: "123", selectedProject: "" };
    await writeFile(join(home, ".merletsgo", "settings.json"), JSON.stringify(oldSettings));
    assert.deepEqual(await (await settingsRequest("settings")).json(), { settings: { ...oldSettings, reminderMinutes: 5 } });
    const settings = { ...oldSettings, reminderMinutes: 12 };
    const screenSchedule = { enabled: true, days: Array.from({ length: 7 }, () => ({ enabled: true, start: "07:30", end: "15:00" })) };
    assert.equal((await settingsRequest("settings/save", { ...settings, screenSchedule: { ...screenSchedule, days: [] } })).status, 400);
    assert.equal((await settingsRequest("settings/save", { ...settings, screenSchedule: {
      ...screenSchedule, days: screenSchedule.days.map((day) => ({ ...day, end: "07:30" })),
    } })).status, 400);
    assert.equal((await settingsRequest("settings/save", { ...settings, screenSchedule })).status, 200);
    assert.deepEqual((await (await settingsRequest("settings")).json()).settings.screenSchedule, screenSchedule);
    assert.match(await (await fetch(`${origin}/screen-mode`)).text(), /^(school|outside)$/);
    assert.equal((await settingsRequest("settings/save", { ...settings, inactivitySeconds: 4 })).status, 400);
    for (const reminderMinutes of [0, 61, 1.5, null]) {
      assert.equal((await settingsRequest("settings/save", { ...settings, reminderMinutes })).status, 400);
    }
    assert.equal((await settingsRequest("settings/save", settings)).status, 200);
    assert.equal((await settingsRequest("settings/save", settings, false)).status, 401);
    assert.equal((await settingsRequest("settings/language", { language: "nl" }, false)).status, 200);
    assert.deepEqual((await (await settingsRequest("settings")).json()).settings, { ...settings, language: "nl" });
    assert.equal((await settingsRequest("settings/save", { ...settings, screenSchedule })).status, 200);
    assert.equal((await settingsRequest("kiosk/exit")).status, 400);
    const dataDir = join(home, ".merletsgo");
    await writeFile(join(dataDir, "kiosk.ready"), "");
    await writeFile(join(dataDir, "kiosk.ack"), "stale");
    const exitRequest = settingsRequest("kiosk/exit");
    let requestId;
    for (let i = 0; i < 50; i++) {
      try { requestId = await readFile(join(dataDir, "kiosk.request"), "utf8"); break; }
      catch (error) { if (error.code !== "ENOENT") throw error; }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.match(requestId, /^[0-9a-f-]{36}$/);
    await writeFile(join(dataDir, "kiosk.ack"), requestId);
    assert.equal((await exitRequest).status, 200);
    await unlink(join(dataDir, "kiosk.ready"));
    assert.equal((await stat(join(home, ".merletsgo", "settings.json"))).mode & 0o777, 0o600);
    child.kill("SIGTERM");
    await once(child, "exit");
    child = spawn(process.execPath, ["dist/server/server.js"], {
      env: { ...process.env, HOME: home, PORT: String(port) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await once(child.stdout, "data");
    assert.deepEqual(await (await settingsRequest("settings")).json(), { settings: { ...settings, screenSchedule } });
    assert.equal((await settingsRequest("settings/save", settings)).status, 401);
    assert.deepEqual(await (await settingsRequest("admin/status")).json(), { configured: true });
    const login = await settingsRequest("admin/auth", { setup: false, pin: "123456" });
    assert.equal(login.status, 200);
    token = (await login.json()).token;
    await settingsRequest("admin/end");
    assert.equal((await settingsRequest("disconnect")).status, 401);
    for (let i = 0; i < 5; i++) {
      const wrong = await settingsRequest("admin/auth", { setup: false, pin: "999999" });
      assert.equal((await wrong.json()).localized.key, "wrongPin");
    }
    const blocked = await settingsRequest("admin/auth", { setup: false, pin: "123456" });
    assert.equal((await blocked.json()).localized.key, "pinRateLimited");
  } finally {
    if (child.exitCode === null) {
      child.kill();
      await once(child, "exit");
    }
    await rm(home, { recursive: true, force: true });
  }
});
