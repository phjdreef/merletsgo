import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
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
      env: { ...process.env, PATH: dir, MARKER: marker },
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
