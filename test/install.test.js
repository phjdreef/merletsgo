import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function install(scenario, existingDocker = false) {
  const dir = await mkdtemp(join(tmpdir(), "merletsgo-install-"));
  const bin = join(dir, "bin");
  const home = join(dir, "home");
  const calls = join(dir, "calls");
  try {
    await mkdir(bin);
    await mkdir(home);
    await writeFile(calls, "");
    const scripts = {
      id: "#!/bin/sh\ncase \"$1\" in -u) echo 1000 ;; -un) echo pupil ;; *) exit 1 ;; esac\n",
      dpkg: "#!/bin/sh\nif [ \"$SCENARIO\" = wrong-arch ]; then echo armhf; else echo arm64; fi\n",
      "dpkg-query": "#!/bin/sh\nexit 1\n",
      "apt-get": "#!/bin/sh\nexit 0\n",
      chromium: "#!/bin/sh\nexit 0\n",
      lightdm: "#!/bin/sh\nexit 0\n",
      systemctl: `#!/bin/sh
case "$1" in
  show) echo lightdm.service ;;
  is-enabled) exit 0 ;;
  *) exit 1 ;;
esac
`,
      awk: `#!/bin/sh
case "$*" in
  *'/etc/os-release'*) if [ "$SCENARIO" = trixie ]; then echo trixie; else echo bookworm; fi ;;
  *) exec /usr/bin/awk "$@" ;;
esac
`,
      sudo: `#!/bin/sh
printf '%s\\n' "$*" >> "$CALLS"
case "$1" in
  apt-get)
    if [ "$SCENARIO" = apt-fails ]; then exit 1; fi ;;
  env)
    case "$*" in
      *docker-ce*) /bin/cp "$BIN/docker-template" "$BIN/docker" ;;
    esac ;;
  lightdm)
    if [ "$SCENARIO" = wrong-autologin ]; then
      printf '   [Seat:*]\\nA  autologin-user=ander\\nA  autologin-user-timeout=0\\n' >&2
    else
      printf '   [Seat:*]\\nA  autologin-user=pupil\\nA  autologin-user-timeout=0\\n' >&2
    fi ;;
  *) exit 0 ;;
esac
`,
      curl: `#!/bin/sh
url=
output=
while [ "$#" -gt 0 ]; do
  case "$1" in
    http*) url=$1 ;;
    -o) shift; output=$1 ;;
  esac
  shift
done
case "$url" in
  *kiosk.sh) printf '#!/bin/sh\\nexit 0\\n' > "$output" ;;
  *screen-idle.sh) printf '#!/bin/sh\\nexit 0\\n' > "$output" ;;
  *install-updates.sh) printf '#!/bin/sh\\nprintf "updates-installed\\\\n" >> "$CALLS"\\n' > "$output" ;;
  *docker.com*) printf 'test-key\\n' > "$output" ;;
  http://127.0.0.1:3210/) exit 0 ;;
  *) exit 1 ;;
esac
`,
      "docker-template": "#!/bin/sh\nexit 0\n",
    };
    for (const [name, content] of Object.entries(scripts)) {
      await writeFile(join(bin, name), content, { mode: 0o755 });
    }
    if (existingDocker) await symlink(join(bin, "docker-template"), join(bin, "docker"));
    for (const [name, target] of Object.entries({
      sh: "/bin/sh", mktemp: "/usr/bin/mktemp", rm: "/bin/rm", rmdir: "/bin/rmdir",
      install: "/usr/bin/install", mv: "/bin/mv", cat: "/bin/cat",
    })) await symlink(target, join(bin, name));
    const result = spawnSync("/bin/sh", ["scripts/install.sh"], {
      encoding: "utf8",
      env: { ...process.env, HOME: home, PATH: bin, BIN: bin, CALLS: calls, SCENARIO: scenario },
      timeout: 5000,
    });
    const log = await readFile(calls, "utf8");
    let desktop = "";
    let screenDesktop = "";
    let executable = false;
    try {
      desktop = await readFile(join(home, ".config", "autostart", "merletsgo.desktop"), "utf8");
      await access(join(home, ".local", "bin", "merletsgo-kiosk"), constants.X_OK);
      executable = true;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    try {
      screenDesktop = await readFile(join(home, ".config", "autostart", "merletsgo-screen-idle.desktop"), "utf8");
      await access(join(home, ".local", "bin", "merletsgo-screen-idle"), constants.X_OK);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    return { result, log, desktop, screenDesktop, executable };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("configureert een desktop-Pi met een bestaande Docker-installatie", async () => {
  const { result, log, desktop, executable } = await install("success", true);
  assert.equal(result.status, 0, result.stderr);
  assert.match(log, /apt-get install -y ca-certificates curl chromium/);
  assert.match(log, /updates-installed/);
  assert.match(log, /systemctl enable lightdm/);
  assert.match(log, /systemctl set-default graphical.target/);
  assert.match(desktop, /Name=MerLet's Go!/);
  assert.match(desktop, /merletsgo-kiosk/);
  assert.equal(executable, true);
});

test("configureert schermstandby voor Trixie", async () => {
  const { result, log, screenDesktop } = await install("trixie", true);
  assert.equal(result.status, 0, result.stderr);
  assert.match(log, /apt-get install -y swayidle wlopm/);
  assert.match(screenDesktop, /merletsgo-screen-idle/);
});

test("installeert Docker en Compose als deze nog niet aanwezig zijn", async (t) => {
  if (["/etc/apt/sources.list.d/docker.sources", "/etc/apt/sources.list.d/docker.list", "/etc/apt/keyrings/docker.asc"].some(existsSync)) {
    t.skip("De testhost heeft al een Docker-pakketbron.");
    return;
  }
  const { result, log } = await install("success");
  assert.equal(result.status, 0, result.stderr);
  assert.match(log, /apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin/);
});

test("stopt bij 32-bit, pakketfouten en conflicterende autologin", async () => {
  const arch = await install("wrong-arch", true);
  assert.equal(arch.result.status, 1);
  assert.match(arch.result.stderr, /64-bit/);
  assert.equal(arch.log, "");

  const packages = await install("apt-fails", true);
  assert.equal(packages.result.status, 1);
  assert.doesNotMatch(packages.log, /updates-installed/);

  const autologin = await install("wrong-autologin", true);
  assert.equal(autologin.result.status, 1);
  assert.match(autologin.result.stderr, /overschrijft automatisch aanmelden/);
  assert.doesNotMatch(autologin.log, /systemctl set-default/);
});
