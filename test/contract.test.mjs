// B: the MCP contract of the real charly. UPDATE_SNAPSHOT=1 rewrites the tool list for review.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { root, start, text } from "./mcp.mjs";

let server, tools, startedIn;
before(async () => {
  const t = Date.now();
  server = await start();
  startedIn = Date.now() - t;
  tools = await server.tools();
});
after(() => server.stop());

test("B1 the server starts within the client's 30 s and reports charly's version", () => {
  const version = execFileSync("charly", ["version"], { encoding: "utf8" }).trim();
  assert.equal(server.init.result.serverInfo.version, version);
  assert.ok(startedIn < 30_000, `${startedIn} ms`);
});

test("B2 the tool list matches the reviewed snapshot", () => {
  const names = tools.map((t) => t.name).sort();
  const file = join(root, "test", "tools.snapshot.json");
  if (process.env.UPDATE_SNAPSHOT) writeFileSync(file, JSON.stringify(names, null, 1) + "\n");
  assert.deepEqual(names, JSON.parse(readFileSync(file, "utf8")));
});

test("B3 deleting tools are annotated as destructive", { todo: "opencharly/plugin-mcp#30" }, () => {
  const unmarked = tools.filter((t) => /(\.|-)(delete|destroy|remove)$/.test(t.name) && !t.annotations?.destructiveHint);
  assert.deepEqual(unmarked.map((t) => t.name), []);
});

test("B4 every tool has a description and an object input schema", () => {
  assert.deepEqual(tools.filter((t) => !t.description || t.inputSchema?.type !== "object").map((t) => t.name), []);
});

test("E3 an unknown tool and a wrong argument are readable errors, and the server survives", async () => {
  const unknown = await server.call("no.such.tool");
  assert.ok(unknown.error?.message || unknown.result?.isError);
  const bad = await server.call("box.list.boxes", { nonsense: true });
  assert.ok(bad.error?.message || bad.result?.isError);
  assert.match(text(await server.call("version")), /^\d{4}\.\d+\.\d+/);
});

test("E6 parallel calls return their own results", async () => {
  const [v, b, v2] = await Promise.all([server.call("version"), server.call("box.list.boxes"), server.call("version")]);
  assert.equal(text(v), text(v2));
  assert.notEqual(text(v), text(b));
});
