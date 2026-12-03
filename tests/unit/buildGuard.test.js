"use strict";
// Review part 2 I3: build --out once deleted the folder it was given, src
// included. Real refusals are run on a throwaway copy of the repo, so a
// broken guard can only ever delete the copy.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..", "..");

function repoCopy() {
  const copy = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "easelRepo")), "repo");
  for (const dir of ["src", "tools", "docs"]) fs.cpSync(path.join(ROOT, dir), path.join(copy, dir), { recursive: true });
  return copy;
}

function runIn(copy, args) {
  const r = spawnSync(process.execPath, [path.join(copy, "tools/build.mjs"), ...args], { encoding: "utf8", cwd: copy });
  return { code: r.status, all: r.stdout + r.stderr };
}

test("the guard refuses the source, the repo, its parents and places outside dist or temp", async () => {
  const { outProblem } = await import(path.join(ROOT, "tools/outGuard.mjs"));
  const base = path.join(path.parse(ROOT).root, "easelNowhere");
  const root = path.join(base, "repo");
  const ctx = { root, src: path.join(root, "src"), tmp: path.join(base, "tmp") };
  for (const bad of [ctx.src, path.join(ctx.src, "core"), root, base, path.join(root, "docs"), path.join(root, "dist"), ctx.tmp,
    path.join(base, "elsewhere"), "", "--test", undefined]) {
    assert.ok(outProblem(bad, ctx), String(bad) + " was accepted");
  }
  assert.equal(outProblem(path.join(root, "dist", "chrome"), ctx), null);
  assert.equal(outProblem(path.join(ctx.tmp, "a", "out"), ctx), null);
  const tmpSrc = { ...ctx, src: path.join(ctx.tmp, "a", "src") };
  assert.ok(outProblem(path.join(ctx.tmp, "a", "src"), tmpSrc));
  assert.ok(outProblem(path.join(ctx.tmp, "a"), tmpSrc));
});

test("a real build refuses bad --out and --dist values and deletes nothing", () => {
  const copy = repoCopy();
  const outside = path.join(copy, "docs");
  const cases = [
    ["--out", path.join(copy, "src")],
    ["--out", path.join(copy, "src", "core")],
    ["--out", copy],
    ["--out", "."],
    ["--out", outside],
    ["--out"],
    ["--out", "--test"],
    ["--dist"],
    ["--src"],
  ];
  for (const args of cases) {
    const r = runIn(copy, args);
    assert.equal(r.code, 1, args.join(" ") + " was accepted:\n" + r.all);
    assert.match(r.all, /Problem: /, args.join(" "));
    assert.ok(fs.existsSync(path.join(copy, "src", "manifest.json")), "src deleted by " + args.join(" "));
    assert.ok(fs.existsSync(path.join(copy, "docs", "PLAN.md")), "docs deleted by " + args.join(" "));
  }
});

test("--out only replaces a folder an earlier build wrote", () => {
  const copy = repoCopy();
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "easelBuild"));
  const mine = path.join(parent, "notes");
  fs.mkdirSync(mine);
  fs.writeFileSync(path.join(mine, "keep.txt"), "mine");
  const refused = runIn(copy, ["--out", mine]);
  assert.equal(refused.code, 1, refused.all);
  assert.match(refused.all, /not made by an earlier build/);
  assert.equal(fs.readFileSync(path.join(mine, "keep.txt"), "utf8"), "mine");

  const out = path.join(parent, "out");
  assert.equal(runIn(copy, ["--out", out]).code, 0);
  assert.ok(fs.existsSync(path.join(out, ".easelBuild")));
  fs.writeFileSync(path.join(out, "stale.txt"), "old");
  const again = runIn(copy, ["--out", out]);
  assert.equal(again.code, 0, again.all);
  assert.ok(!fs.existsSync(path.join(out, "stale.txt")));
});

test("the build marker is never packaged in a zip", () => {
  const copy = repoCopy();
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "easelDist"));
  const r = runIn(copy, ["--zip", "--dist", dist]);
  assert.equal(r.code, 0, r.all);
  for (const name of ["easelChrome.zip", "easelFirefox.zip"]) {
    assert.ok(!fs.readFileSync(path.join(dist, name)).includes(Buffer.from(".easelBuild")), name);
  }
});
