import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultScreenSchedule, screenMode } from "../dist/shared/screen.js";

test("kiosk wacht op de app en opent Chromium met het lokale adres", async () => {
  const dir = await mkdtemp(join(tmpdir(), "merletsgo-kiosk-"));
  try {
    const marker = join(dir, "ready");
    await writeFile(join(dir, "curl"), "#!/bin/sh\n[ -e \"$MARKER\" ] && exit 0\n: > \"$MARKER\"\nexit 1\n", { mode: 0o755 });
    await writeFile(join(dir, "sleep"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    await writeFile(join(dir, "chromium"), "#!/bin/sh\nprintf '%s\\n' \"$@\"\n", { mode: 0o755 });
    const result = spawnSync("/bin/sh", ["scripts/kiosk.sh"], {
      encoding: "utf8",
      env: { ...process.env, HOME: dir, PATH: `${dir}:/usr/bin:/bin`, MARKER: marker },
      timeout: 5000,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /--kiosk/);
    assert.match(result.stdout, /--password-store=basic/);
    assert.match(result.stdout, /http:\/\/127\.0\.0\.1:3210\//);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("kiosk negeert oude verzoeken en sluit na een nieuw verzoek", { timeout: 10000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "merletsgo-kiosk-exit-"));
  let child;
  try {
    const data = join(dir, ".merletsgo");
    await mkdir(data);
    await writeFile(join(data, "kiosk.request"), "11111111-1111-1111-1111-111111111111");
    await writeFile(join(dir, "curl"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    await writeFile(join(dir, "chromium"), "#!/bin/sh\nexec /bin/sleep 60\n", { mode: 0o755 });
    child = spawn("/bin/sh", ["scripts/kiosk.sh"], {
      env: { ...process.env, HOME: dir, PATH: `${dir}:/usr/bin:/bin` },
      stdio: "ignore",
    });
    const exited = once(child, "exit");
    for (let i = 0; i < 50; i++) {
      try { await readFile(join(data, "kiosk.ready")); break; }
      catch (error) { if (error.code !== "ENOENT") throw error; }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(child.exitCode, null);
    const id = "22222222-2222-2222-2222-222222222222";
    await writeFile(join(data, "kiosk.request"), id);
    const [code] = await exited;
    assert.equal(code, 0);
    assert.equal((await readFile(join(data, "kiosk.ack"), "utf8")).trim(), id);
    await assert.rejects(readFile(join(data, "kiosk.ready")), { code: "ENOENT" });
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await once(child, "exit");
    }
    await rm(dir, { recursive: true, force: true });
  }
});

test("kiosk meldt ontbrekende vereisten", async () => {
  const dir = await mkdtemp(join(tmpdir(), "merletsgo-kiosk-"));
  try {
    const result = spawnSync("/bin/sh", ["scripts/kiosk.sh"], {
      encoding: "utf8",
      env: { ...process.env, PATH: dir },
      timeout: 5000,
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /Chromium is niet gevonden/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("schooltijden volgen de Amsterdamse tijd en respecteren dag en eindtijd", () => {
  const schedule = defaultScreenSchedule();
  assert.equal(screenMode(schedule, new Date("2026-12-14T08:00:00Z")), "legacy");
  schedule.enabled = true;
  assert.equal(screenMode(schedule, new Date("2026-12-14T06:29:00Z")), "outside");
  assert.equal(screenMode(schedule, new Date("2026-12-14T06:30:00Z")), "school");
  assert.equal(screenMode(schedule, new Date("2026-12-14T14:00:00Z")), "outside");
  assert.equal(screenMode(schedule, new Date("2026-07-06T05:30:00Z")), "school");
  assert.equal(screenMode(schedule, new Date("2026-12-13T10:00:00Z")), "outside");
  schedule.days[1].enabled = false;
  assert.equal(screenMode(schedule, new Date("2026-12-15T10:00:00Z")), "outside");
});

test("houdt het scherm aan op school, schakelt het daarbuiten uit en wekt bij invoer", { timeout: 10000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "merletsgo-screen-"));
  let child;
  try {
    const mode = join(dir, "mode");
    const calls = join(dir, "calls");
    const runtimeFile = join(dir, "runtime");
    const args = join(dir, "args");
    await writeFile(mode, "school");
    await writeFile(calls, "");
    await writeFile(join(dir, "wlopm"), "#!/bin/sh\n[ \"$#\" -eq 0 ] || printf '%s\\n' \"$*\" >> \"$CALLS\"\n", { mode: 0o755 });
    await writeFile(join(dir, "flock"), "#!/bin/sh\nshift 2\nexec \"$@\"\n", { mode: 0o755 });
    await writeFile(join(dir, "curl"), "#!/bin/sh\nmode=$(/bin/cat \"$MODE_FILE\")\n[ \"$mode\" != offline ] || exit 1\nprintf '%s' \"$mode\"\n", { mode: 0o755 });
    await writeFile(join(dir, "sleep"), "#!/bin/sh\nexec /bin/sleep 0.05\n", { mode: 0o755 });
    await writeFile(join(dir, "swayidle"), "#!/bin/sh\nprintf '%s\\n' \"$@\" > \"$ARGS\"\nprintf '%s' \"$MERLETSGO_SCREEN_RUNTIME\" > \"$RUNTIME_FILE\"\nexec /bin/sleep 60\n", { mode: 0o755 });
    const env = {
      ...process.env, HOME: dir, PATH: `${dir}:/usr/bin:/bin`, WAYLAND_DISPLAY: "wayland-0",
      XDG_RUNTIME_DIR: dir, CALLS: calls, MODE_FILE: mode, RUNTIME_FILE: runtimeFile, ARGS: args,
    };
    child = spawn("/bin/sh", ["scripts/screen-idle.sh"], { env, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    async function waitFor(check) {
      for (let i = 0; i < 100; i++) {
        if (await check()) return;
        if (child.exitCode !== null) throw new Error(stderr);
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      assert.fail(`Schermstatus veranderde niet: ${stderr}`);
    }
    await waitFor(async () => {
      try { await readFile(join(dir, ".merletsgo", "screen.ready")); return true; }
      catch (error) { if (error.code === "ENOENT") return false; throw error; }
    });
    const runtime = await readFile(runtimeFile, "utf8");
    const helperEnv = { ...env, MERLETSGO_SCREEN_RUNTIME: runtime, MERLETSGO_SCREEN_SCRIPT: join(process.cwd(), "scripts/screen-idle.sh") };
    function event(...arguments_) {
      const result = spawnSync("/bin/sh", ["scripts/screen-idle.sh", ...arguments_], { env: helperEnv, encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
    }
    assert.match(await readFile(args, "utf8"), /timeout\n60\n/);
    event("idle");
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(await readFile(calls, "utf8"), "");
    await writeFile(mode, "outside");
    await waitFor(async () => (await readFile(calls, "utf8")).includes("--off *"));
    event("resume");
    await waitFor(async () => (await readFile(calls, "utf8")).includes("--on *"));
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal((await readFile(calls, "utf8")).match(/--off/g)?.length, 1);
    event("idle");
    await waitFor(async () => (await readFile(calls, "utf8")).match(/--off/g)?.length === 2);
    await writeFile(mode, "school");
    await waitFor(async () => (await readFile(calls, "utf8")).match(/--on/g)?.length === 2);
    event("resume");
    await writeFile(mode, "outside");
    event("idle");
    await waitFor(async () => (await readFile(calls, "utf8")).match(/--off/g)?.length === 3);
    await writeFile(mode, "legacy");
    await waitFor(async () => (await readFile(calls, "utf8")).match(/--on/g)?.length === 3);
    await new Promise((resolve) => setTimeout(resolve, 150));
    event("update", "legacy");
    assert.equal((await readFile(calls, "utf8")).match(/--off/g)?.length, 3);
    event("long-idle");
    event("update", "legacy");
    assert.equal((await readFile(calls, "utf8")).match(/--off/g)?.length, 4);
    event("resume");
    await writeFile(mode, "outside");
    event("idle");
    await waitFor(async () => (await readFile(calls, "utf8")).match(/--off/g)?.length === 5);
    await writeFile(mode, "offline");
    await waitFor(async () => (await readFile(calls, "utf8")).match(/--on/g)?.length === 5);
    await waitFor(async () => {
      try { await readFile(join(dir, ".merletsgo", "screen.ready")); return false; }
      catch (error) { if (error.code === "ENOENT") return true; throw error; }
    });
    assert.match(stderr, /standby na 15 minuten/);
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await once(child, "exit");
    }
    await rm(dir, { recursive: true, force: true });
  }
});

test("meldt wanneer de desktop geen schermstandby ondersteunt", async () => {
  const dir = await mkdtemp(join(tmpdir(), "merletsgo-screen-"));
  try {
    await writeFile(join(dir, "wlopm"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    await writeFile(join(dir, "swayidle"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    await writeFile(join(dir, "flock"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    await writeFile(join(dir, "curl"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    const result = spawnSync("/bin/sh", ["scripts/screen-idle.sh"], {
      encoding: "utf8",
      env: { ...process.env, PATH: dir, WAYLAND_DISPLAY: "wayland-0" },
      timeout: 5000,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /niet ondersteund/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
