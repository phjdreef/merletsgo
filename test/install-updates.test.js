import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function migration(scenario) {
  const dir = await mkdtemp(join(tmpdir(), "merletsgo-migration-"));
  const home = join(dir, "home");
  const bin = join(dir, "bin");
  const state = join(dir, "state");
  const calls = join(dir, "calls");
  try {
    await mkdir(home);
    await mkdir(bin);
    await mkdir(state);
    await mkdir(join(home, ".zermelo-rooster"));
    await writeFile(join(home, ".zermelo-rooster", "connection.json"), "oude koppeling");
    await writeFile(join(home, ".zermelo-rooster", "settings.json"), "oude instellingen");
    await writeFile(join(state, "meroosterlet"), "");
    if (scenario === "conflict") {
      await mkdir(join(home, ".merletsgo"));
      await writeFile(join(home, ".merletsgo", "settings.json"), "nieuwe instellingen");
    }

    const scripts = {
      id: `#!/bin/sh
case "$1" in -u|-g) echo 1000 ;; *) exit 1 ;; esac
`,
      systemctl: "#!/bin/sh\nexit 0\n",
      curl: `#!/bin/sh
printf '%s\\n' fixture > "$4"
`,
      sudo: `#!/bin/sh
printf '%s\\n' "$*" >> "$CALLS"
case "$1" in
  docker) shift; exec docker "$@" ;;
  install) exit 0 ;;
  systemctl)
    case "$2" in
      is-enabled) [ "$4" = meroosterlet-update.timer ]; exit ;;
      is-active) exit 1 ;;
      *) exit 0 ;;
    esac ;;
  *) exit 1 ;;
esac
`,
      docker: `#!/bin/sh
case "$1" in
  info) exit 0 ;;
  inspect)
    if [ "$2" = --format ]; then
      [ -f "$STATE/$4" ] || exit 1
      case "$3" in
        '{{.Config.User}}') echo 1000:1000 ;;
        '{{.HostConfig.NetworkMode}}') echo host ;;
        '{{len .Mounts}}') echo 1 ;;
        '{{.State.Running}}') echo true ;;
        *'.zermelo-rooster'*) echo "$HOME/.zermelo-rooster" ;;
        *'.merletsgo'*) echo "$HOME/.merletsgo" ;;
        *) exit 1 ;;
      esac
    else
      [ -f "$STATE/$2" ]
    fi ;;
  compose)
    case "$*" in
      *' up '*)
        : > "$STATE/merletsgo"
        [ "$SCENARIO" != failed-start ] ;;
      *) exit 0 ;;
    esac ;;
  stop|start) [ -f "$STATE/$2" ] ;;
  rename) /bin/mv "$STATE/$2" "$STATE/$3" ;;
  rm)
    if [ "$2" = -f ]; then /bin/rm -f "$STATE/$3"; else /bin/rm -f "$STATE/$2"; fi ;;
  *) exit 1 ;;
esac
`,
    };
    for (const [name, content] of Object.entries(scripts)) {
      await writeFile(join(bin, name), content, { mode: 0o755 });
    }
    for (const [name, target] of Object.entries({
      mktemp: "/usr/bin/mktemp", rm: "/bin/rm", rmdir: "/bin/rmdir",
      mv: "/bin/mv", ln: "/bin/ln", install: "/usr/bin/install",
    })) await symlink(target, join(bin, name));

    const result = spawnSync("/bin/sh", ["scripts/install-updates.sh"], {
      encoding: "utf8",
      env: { ...process.env, HOME: home, PATH: bin, STATE: state, CALLS: calls, SCENARIO: scenario },
      timeout: 5000,
    });
    const log = await readFile(calls, "utf8");
    const oldData = await readFile(join(home, ".zermelo-rooster", "connection.json"), "utf8");
    const oldSettings = await readFile(join(home, ".zermelo-rooster", "settings.json"), "utf8");
    const container = await readFile(join(state, scenario === "success" ? "merletsgo" : "meroosterlet"), "utf8");
    return { result, log, oldData, oldSettings, container, home };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("migreert een bestaande installatie met behoud van koppeling en instellingen", async () => {
  const { result, log, oldData, oldSettings } = await migration("success");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(oldData, "oude koppeling");
  assert.equal(oldSettings, "oude instellingen");
  assert.match(log, /systemctl disable meroosterlet-update\.timer/);
  assert.match(log, /systemctl enable --now merletsgo-update\.timer/);
});

test("herstelt de oude container en timer als de nieuwe installatie faalt", async () => {
  const { result, log, oldData, oldSettings } = await migration("failed-start");
  assert.equal(result.status, 1);
  assert.match(log, /docker rename meroosterlet-before-merletsgo meroosterlet/);
  assert.match(log, /docker start meroosterlet/);
  assert.match(log, /systemctl start meroosterlet-update\.timer/);
  assert.equal(oldData, "oude koppeling");
  assert.equal(oldSettings, "oude instellingen");
});

test("weigert bestaande oude en nieuwe gegevens automatisch samen te voegen", async () => {
  const { result, log, oldData, oldSettings } = await migration("conflict");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /opslagmap bestaan allebei/);
  assert.doesNotMatch(log, /docker stop/);
  assert.equal(oldData, "oude koppeling");
  assert.equal(oldSettings, "oude instellingen");
});
