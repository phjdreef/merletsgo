import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function installation(scenario) {
  const dir = await mkdtemp(join(tmpdir(), "merletsgo-install-"));
  const home = join(dir, "home");
  const bin = join(dir, "bin");
  const state = join(dir, "state");
  const calls = join(dir, "calls");
  try {
    await mkdir(home);
    await mkdir(bin);
    await mkdir(state);
    await mkdir(join(home, ".merletsgo"));
    await writeFile(join(home, ".merletsgo", "connection.json"), "bestaande koppeling");
    await writeFile(join(home, ".merletsgo", "settings.json"), "bestaande instellingen");
    await writeFile(join(state, "merletsgo"), "");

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
  install)
    if [ "$5" = /etc/merletsgo.env ]; then /bin/cat "$4" >> "$CALLS"; fi
    exit 0 ;;
  systemctl)
    case "$2" in
      is-enabled) [ "$4" = merletsgo-update.timer ]; exit ;;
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
        '{{index .Config.Labels "com.docker.compose.project"}}')
          if [ "$SCENARIO" = alternate-project ]; then echo merletsgo-alt; else echo merletsgo; fi ;;
        *'.merletsgo'*)
          if [ "$SCENARIO" = wrong-mount ]; then echo "$HOME"; else echo "$HOME/.merletsgo"; fi ;;
        *) exit 1 ;;
      esac
    else
      [ -f "$STATE/$2" ]
    fi ;;
  compose)
    case "$*" in
      *' up '*)
        project=merletsgo
        case "$*" in *'--project-name merletsgo-alt '*) project=merletsgo-alt ;; esac
        old_project=merletsgo
        if [ "$SCENARIO" = alternate-project ]; then old_project=merletsgo-alt; fi
        if [ "$project" = "$old_project" ]; then /bin/rm -f "$STATE/merletsgo-before-merletsgo"; fi
        : > "$STATE/merletsgo"
        [ "$SCENARIO" != failed-start ] ;;
      *) exit 0 ;;
    esac ;;
  stop|start) [ -f "$STATE/$2" ] ;;
  rename) /bin/mv "$STATE/$2" "$STATE/$3" ;;
  rm)
    if [ "$2" = -f ]; then /bin/rm -f "$STATE/$3"; else /bin/rm "$STATE/$2"; fi ;;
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
    const oldData = await readFile(join(home, ".merletsgo", "connection.json"), "utf8");
    const oldSettings = await readFile(join(home, ".merletsgo", "settings.json"), "utf8");
    const container = await readFile(join(state, "merletsgo"), "utf8");
    return { result, log, oldData, oldSettings, container, home };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("installeert opnieuw met behoud van koppeling en instellingen", async () => {
  const { result, log, oldData, oldSettings } = await installation("success");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(oldData, "bestaande koppeling");
  assert.equal(oldSettings, "bestaande instellingen");
  assert.match(log, /docker compose --project-name merletsgo-alt .* up /);
  assert.match(log, /COMPOSE_PROJECT_NAME=merletsgo-alt/);
  assert.match(log, /systemctl enable --now merletsgo-update\.timer/);
});

test("wisselt terug naar het andere Compose-project bij herhaalde herinstallatie", async () => {
  const { result, log } = await installation("alternate-project");
  assert.equal(result.status, 0, result.stderr);
  assert.match(log, /docker compose --project-name merletsgo .* up /);
  assert.match(log, /COMPOSE_PROJECT_NAME=merletsgo\n/);
});

test("herstelt de bestaande container en timer als de installatie faalt", async () => {
  const { result, log, oldData, oldSettings } = await installation("failed-start");
  assert.equal(result.status, 1);
  assert.match(log, /docker rename merletsgo-before-merletsgo merletsgo/);
  assert.match(log, /docker start merletsgo/);
  assert.match(log, /systemctl start merletsgo-update\.timer/);
  assert.equal(oldData, "bestaande koppeling");
  assert.equal(oldSettings, "bestaande instellingen");
});

test("weigert een container met een afwijkende opslaglocatie", async () => {
  const { result, log, oldData, oldSettings } = await installation("wrong-mount");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /wijkt af van de standaardinstallatie/);
  assert.doesNotMatch(log, /docker stop/);
  assert.equal(oldData, "bestaande koppeling");
  assert.equal(oldSettings, "bestaande instellingen");
});
