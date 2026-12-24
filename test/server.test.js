import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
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

  test("een bestaande koppeling blijft werken op de oude opslaglocatie", { timeout: 10000 }, async () => {
    const home = await mkdtemp(join(tmpdir(), "merletsgo-legacy-test-"));
    const legacy = join(home, ".zermelo-rooster");
    await mkdir(legacy);
    await writeFile(join(legacy, "connection.json"), JSON.stringify({ portal: "school", token: "test-token" }));
    const port = await availablePort();
    const origin = `http://127.0.0.1:${port}`;
    const child = spawn(process.execPath, ["dist/server/server.js"], {
      env: { ...process.env, HOME: home, PORT: String(port) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    try {
      await once(child.stdout, "data");
      const request = (path, data = {}) => fetch(`${origin}/api/${path}`, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      assert.deepEqual(await (await request("status")).json(), { connected: true, portal: "school" });
      const settings = { language: "nl", inactivitySeconds: 15, project: "", selectedProject: "" };
      assert.equal((await request("settings/save", settings)).status, 200);
      assert.deepEqual(JSON.parse(await readFile(join(legacy, "settings.json"), "utf8")), settings);
    } finally {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGTERM");
        await once(child, "exit");
      }
      await rm(home, { recursive: true, force: true });
    }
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
    const html = await page.text();
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]);
    assert.equal(assets.length, 2);
    for (const asset of assets) assert.equal((await fetch(origin + asset)).status, 200);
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
    const settingsRequest = (path, data = {}) => fetch(`${origin}/api/${path}`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    assert.deepEqual(await (await settingsRequest("settings")).json(), { settings: null });
    const settings = { language: "en", inactivitySeconds: 45, project: "123", selectedProject: "" };
    assert.equal((await settingsRequest("settings/save", { ...settings, inactivitySeconds: 4 })).status, 400);
    assert.equal((await settingsRequest("settings/save", settings)).status, 200);
    assert.equal((await stat(join(home, ".merletsgo", "settings.json"))).mode & 0o777, 0o600);
    child.kill("SIGTERM");
    await once(child, "exit");
    child = spawn(process.execPath, ["dist/server/server.js"], {
      env: { ...process.env, HOME: home, PORT: String(port) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await once(child.stdout, "data");
    assert.deepEqual(await (await settingsRequest("settings")).json(), { settings });
  } finally {
    if (child.exitCode === null) {
      child.kill();
      await once(child, "exit");
    }
    await rm(home, { recursive: true, force: true });
  }
});
