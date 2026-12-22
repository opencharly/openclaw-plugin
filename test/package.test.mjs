// A: the package.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./mcp.mjs";

const json = (f) => JSON.parse(readFileSync(join(root, f), "utf8"));

test("A2 manifest validates and the version is semver", () => {
  const out = execFileSync("openclaw", ["plugins", "validate", "--root", root, "--entry", "./dist/index.js"], { encoding: "utf8" });
  assert.match(out, /is valid/);
  assert.match(json("package.json").version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
});

test("A3 the packed files are exactly the shipped set", () => {
  const [pack] = JSON.parse(execFileSync("npm", ["pack", "--dry-run", "--json"], { cwd: root, encoding: "utf8" }));
  assert.deepEqual(pack.files.map((f) => f.path).sort(), [
    "LICENSE", "README.md", "assets/icon.svg", "dist/index.js",
    "openclaw.plugin.json", "package.json", "project/charly.yml", "skills/charly/SKILL.md",
  ]);
});
