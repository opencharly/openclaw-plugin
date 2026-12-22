// A minimal MCP stdio client, so the tests drive the real server with no dependency.
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export async function start({ cwd = join(root, "project"), env = {}, command = "charly" } = {}) {
  const child = spawn(command, ["mcp", "serve", "--stdio"], { cwd, env: { ...process.env, ...env } });
  let stderr = "";
  child.stderr.on("data", (d) => (stderr += d));
  const waiting = new Map();
  createInterface({ input: child.stdout }).on("line", (line) => {
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    waiting.get(msg.id)?.resolve(msg);
    waiting.delete(msg.id);
  });
  const fail = (why) => { for (const w of waiting.values()) w.reject(new Error(`${why}: ${stderr.slice(-600)}`)); waiting.clear(); };
  child.on("error", (e) => fail(e.message));
  child.on("close", (code) => fail(`server exited ${code}`));
  let id = 0;
  const send = (m) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
  const request = (method, params = {}) =>
    new Promise((resolve, reject) => { waiting.set(++id, { resolve, reject }); send({ id, method, params }); });
  const init = await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  send({ method: "notifications/initialized" });
  return {
    child, init,
    tools: async () => (await request("tools/list")).result.tools,
    call: (name, args = {}) => request("tools/call", { name, arguments: args }),
    stop: () => child.kill(),
  };
}
export const text = (r) => r.result?.content?.map((c) => c.text).join("\n") ?? "";
