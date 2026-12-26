import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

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

test("stelt schermstandby na 15 minuten en wekken bij invoer in", async () => {
  const dir = await mkdtemp(join(tmpdir(), "merletsgo-screen-"));
  try {
    await writeFile(join(dir, "wlopm"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    await writeFile(join(dir, "swayidle"), "#!/bin/sh\nprintf '%s\\n' \"$@\"\n", { mode: 0o755 });
    const result = spawnSync("/bin/sh", ["scripts/screen-idle.sh"], {
      encoding: "utf8",
      env: { ...process.env, PATH: dir, WAYLAND_DISPLAY: "wayland-0" },
      timeout: 5000,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.stdout.trim().split("\n"), [
      "-C", "/dev/null", "-w", "timeout", "900", 'wlopm --off "*"', "resume", 'wlopm --on "*"',
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("meldt wanneer de desktop geen schermstandby ondersteunt", async () => {
  const dir = await mkdtemp(join(tmpdir(), "merletsgo-screen-"));
  try {
    await writeFile(join(dir, "wlopm"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    await writeFile(join(dir, "swayidle"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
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
