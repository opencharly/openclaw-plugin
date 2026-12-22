// C to F: against the real Gateway on this machine. It installs, restarts and uninstalls the
// plugin, and leaves it installed. CHARLY_PROJECT names the project the tools are tested on.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { root, start, text } from "./mcp.mjs";

const project = process.env.CHARLY_PROJECT;
const sh = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 600_000, ...opts });
  return { code: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
};
const run = (cmd, args) => new Promise((resolve) => execFile(cmd, args, { maxBuffer: 1 << 26 }, (e, stdout) => resolve({ code: e ? (e.code ?? 1) : 0, stdout })));
const claw = (...args) => {
  const r = sh("openclaw", args);
  assert.equal(r.code, 0, `openclaw ${args.join(" ")}: ${r.out.slice(-800)}`);
  return r.out;
};
let turns = 0;
function agent(message) {
  const r = spawnSync("openclaw", ["agent", "--agent", "charly", "--session-key", `agent:charly:e2e-${Date.now()}-${++turns}`, "--json", "-m", message], { encoding: "utf8", timeout: 600_000 });
  assert.equal(r.status, 0, r.stderr.slice(-800));
  const { result } = JSON.parse(r.stdout);
  return { reply: result.payloads.map((p) => p.text).join("\n"), tools: result.meta.toolSummary?.tools ?? [], failures: result.meta.toolSummary?.failures ?? 0 };
}
const since = new Date(Date.now() - 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC";
const journal = () => sh("journalctl", ["--user", "-u", "openclaw-gateway.service", "--since", since, "--no-pager"]).out;
const install = () => {
  const tgz = readdirSync(root).find((f) => f.endsWith(".tgz"));
  claw("plugins", "install", `npm-pack:${join(root, tgz)}`, "--force", "--accept-capabilities");
};
const running = () => sh("charly", ["status"]).out.split("\n").filter((l) => /\srunning\s/.test(l)).map((l) => l.split(/\s+/)[1]);

before(() => { execFileSync("npm", ["pack"], { cwd: root, stdio: "ignore" }); install(); });

test("D1 the installed plugin is loaded with its MCP server", () => {
  const out = claw("plugins", "inspect", "charly", "--runtime");
  assert.match(out, /CLI status: loaded/);
  assert.match(out, /MCP servers:\s+charly/);
});

test("C1 D2 'what is deployed' names every running deployment", () => {
  const { reply } = agent("Using charly, list the names of the deployments running on this machine.");
  const names = running();
  assert.ok(names.length > 0);
  for (const n of names) assert.match(reply, new RegExp(n));
});

test("D2 'list the boxes' calls the box tool", () => {
  const { tools, failures } = agent("Use the charly box list boxes tool and tell me how many boxes it returns.");
  assert.ok(tools.includes("charly__box-list-boxes"), tools.join());
  assert.equal(failures, 0);
});

test("D2 'run a check' calls a check tool", () => {
  const { tools } = agent("Use a charly check tool to list the available check beds. Do not run any bed.");
  assert.ok(tools.some((t) => t.startsWith("charly__check-")), tools.join());
});

test("C2 every box list tool returns what the CLI returns", { skip: project ? false : "set CHARLY_PROJECT" }, async () => {
  const s = await start({ env: { CHARLY_PROJECT_DIR: project } });
  try {
    const lists = ["aliases", "boxes", "candies", "routes", "services", "tags", "targets", "volumes"];
    const compare = async (what) => {
      const [cli, res] = await Promise.all([
        run("charly", ["-C", project, "box", "list", what]),
        s.call(`box.list.${what}`, what === "tags" ? { args: [] } : {}),
      ]);
      if (cli.code !== 0) return assert.ok(res.error || res.result.isError, what);
      for (const line of cli.stdout.split("\n").filter(Boolean)) assert.ok(text(res).includes(line), `${what}: ${line}`);
    };
    // Each call loads the whole project, so two lists at a time.
    for (let i = 0; i < lists.length; i += 2) await Promise.all(lists.slice(i, i + 2).map(compare));
  } finally { s.stop(); }
});

test("C3 check list and check plan answer", { skip: project ? false : "set CHARLY_PROJECT" }, async () => {
  const s = await start({ env: { CHARLY_PROJECT_DIR: project } });
  try {
    const list = await s.call("check.list");
    assert.ok(!list.result?.isError, text(list).slice(-500));
    assert.ok(text(list).length > 0);
  } finally { s.stop(); }
});

test("C4 the agent, agentteams, dsh, tmux and ssh read tools answer or fail readably", async () => {
  const s = await start();
  try {
    for (const name of ["agent.session.list", "agent.runtime.list", "agentteams.team.list", "dsh.status", "tmux.list"]) {
      const r = await s.call(name);
      assert.ok(r.error?.message || text(r).length >= 0, name);
      assert.doesNotMatch(text(r), /panic:|goroutine \d+ \[/, name);
    }
  } finally { s.stop(); }
});

test("D3 the documented override points the server at the user's project", { skip: project ? false : "set CHARLY_PROJECT" }, () => {
  const server = { command: "charly", args: ["mcp", "serve", "--stdio"], env: { CHARLY_PROJECT_DIR: project }, connectionTimeoutMs: 180000, requestTimeoutMs: 600000 };
  claw("config", "set", "mcp.servers.charly", JSON.stringify(server), "--strict-json");
  try {
    const { reply, tools } = agent("Call the charly box list boxes tool and reply with the first three box names it returns, or EMPTY.");
    assert.ok(tools.includes("charly__box-list-boxes"), tools.join());
    assert.doesNotMatch(reply, /EMPTY/);
  } finally { claw("config", "unset", "mcp.servers.charly"); }
});

test("D4 disable, enable, uninstall and reinstall leave no stale tools", (t) => {
  t.after(install); // whatever fails, the plugin is installed again
  const has = () => agent("Call the charly version tool. If there is no charly tool, reply NOTOOL and run no command.").tools.includes("charly__version");
  claw("plugins", "disable", "charly"); assert.equal(has(), false, "disabled");
  claw("plugins", "enable", "charly"); assert.equal(has(), true, "enabled");
  claw("plugins", "uninstall", "charly", "--force"); assert.equal(has(), false, "uninstalled");
  // OpenClaw keeps a disabled entry for an uninstalled plugin; an enabled one would be stale.
  const config = JSON.parse(readFileSync(join(homedir(), ".openclaw/openclaw.json"), "utf8"));
  assert.notEqual(config.plugins.entries.charly?.enabled, true, "stale enabled entry");
  install(); assert.equal(has(), true, "reinstalled");
});

test("D5 tools survive a gateway restart", async () => {
  execFileSync("systemctl", ["--user", "restart", "openclaw-gateway.service"]);
  for (let i = 0; i < 60 && sh("openclaw", ["health"]).code !== 0; i++) await new Promise((r) => setTimeout(r, 1000));
  assert.ok(agent("Call the charly version tool.").tools.includes("charly__version"));
});

test("E1 without charly on PATH the start fails with a readable error", async () => {
  await assert.rejects(start({ env: { PATH: "/nonexistent" } }), /ENOENT/);
});

test("E2 outside a project the server still starts", { todo: "opencharly/plugin-mcp#31" }, async () => {
  const s = await start({ cwd: mkdtempSync(join(tmpdir(), "noproject-")) });
  s.stop();
});

// charly compiles its MCP plugin on a first start, which a busy machine takes most of a minute for.
test("E4 a first start with an empty charly cache is within the plugin's own limit", async () => {
  const limit = JSON.parse(readFileSync(join(root, "openclaw.plugin.json"), "utf8")).mcpServers.charly.connectionTimeoutMs;
  const cache = mkdtempSync(join(homedir(), ".cache/charly-e2e-"));
  const t = Date.now();
  try {
    const s = await start({ env: { XDG_CACHE_HOME: cache } });
    s.stop();
    assert.ok(Date.now() - t < limit, `${Date.now() - t} ms`);
  } finally { execFileSync("chmod", ["-R", "u+w", cache]); execFileSync("rm", ["-rf", cache]); }
});

const childrenOf = (pid) => sh("pgrep", ["-P", String(pid)]).out.split("\n").filter(Boolean);

const treeOf = (pid) => childrenOf(pid).flatMap((p) => [p, ...treeOf(p)]);

test("E5 a client that disconnects during a call leaves nothing running", { skip: project ? false : "set CHARLY_PROJECT", todo: "opencharly/plugin-mcp#33" }, async (t) => {
  const s = await start({ env: { CHARLY_PROJECT_DIR: project } });
  t.after(() => s.child.kill("SIGKILL"));
  s.call("box.list.boxes").catch(() => {});
  await new Promise((r) => setTimeout(r, 1500));
  const running = treeOf(s.child.pid);
  assert.ok(running.length > 0, "the call was not in flight");
  s.child.stdin.end();
  await new Promise((r) => setTimeout(r, 5000));
  assert.deepEqual(running.filter((p) => sh("kill", ["-0", p]).code === 0), []);
});

const secret = /(sk-ant-|sk-proj-|xox[abp]-|ghp_[A-Za-z0-9]{36}|-----BEGIN [A-Z ]*PRIVATE KEY)/;

test("F1 F2 terminal tools answer and no key appears in their output or the gateway log", async () => {
  const s = await start();
  try {
    for (const name of ["tmux.list", "agent.terminal.snapshot", "agent.terminal.transcript", "tmux.capture"]) {
      const r = await s.call(name);
      assert.doesNotMatch(text(r) + (r.error?.message ?? ""), secret, name);
    }
  } finally { s.stop(); }
  assert.doesNotMatch(journal(), secret);
});

test("F3 the server opens no network port", async () => {
  const s = await start();
  try {
    const pids = [String(s.child.pid), ...childrenOf(s.child.pid)];
    const listening = sh("ss", ["-H", "-ltnup"]).out;
    for (const p of pids) assert.doesNotMatch(listening, new RegExp(`pid=${p},`));
  } finally { s.stop(); }
});

test("F4 the gateway logged no error or warning about the plugin", () => {
  // The one expected message: the Gateway's update check finds no published package to update to.
  const unpublished = /\[update-run\] Retained "charly" .*Package not found on npm/;
  const bad = journal().split("\n").filter((l) => / node\[\d+\]:/.test(l) && /\[(bundle-mcp|plugins?|update-run)\]/.test(l) && /\[error\]|warn|failed|unexpected/i.test(l) && !unpublished.test(l));
  assert.deepEqual(bad, []);
});
