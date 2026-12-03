// Decides whether the build may empty and fill a folder. A typo in --out
// once deleted the source, so the build only writes inside this repo's dist
// folder or the system temp folder, and only replaces a folder that an
// earlier build marked as its own.
import { existsSync, readdirSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

export const MARKER = ".easelBuild";

// Symlinked temp folders (macOS) must compare equal to their real path, so
// the longest part of the path that exists is resolved for real.
function real(p) {
  const abs = resolve(p);
  let head = abs;
  const tail = [];
  while (!existsSync(head)) {
    const up = dirname(head);
    if (up === head) return abs;
    tail.unshift(relative(up, head));
    head = up;
  }
  return join(realpathSync(head), ...tail);
}

function inside(child, parent) {
  const r = relative(parent, child);
  return r !== "" && !r.startsWith("..") && !isAbsolute(r);
}

function sameOrInside(child, parent) {
  return child === parent || inside(child, parent);
}

// Returns a sentence when out must not be used, or null when it is safe.
export function outProblem(outArg, { root, src, tmp }) {
  if (typeof outArg !== "string" || outArg === "" || outArg.startsWith("--")) return "--out needs a folder name";
  const out = real(outArg);
  const R = real(root);
  const S = real(src);
  const T = real(tmp);
  if (sameOrInside(out, S) || sameOrInside(S, out)) return "--out must not be or hold the source folder";
  if (sameOrInside(R, out)) return "--out must not be the repository or a folder above it";
  if (!inside(out, join(R, "dist")) && !inside(out, T)) return "--out must be inside dist or the system temp folder";
  if (!existsSync(out)) return null;
  const entries = readdirSync(out);
  if (!entries.length || entries.includes(MARKER)) return null;
  // Builds from before the marker existed left a manifest in dist.
  if (inside(out, join(R, "dist")) && entries.includes("manifest.json")) return null;
  return "--out " + outArg + " was not made by an earlier build, so it is left alone";
}

export function valueProblem(args, name) {
  const i = args.indexOf(name);
  if (i < 0) return null;
  const v = args[i + 1];
  return typeof v !== "string" || v === "" || v.startsWith("--") ? name + " needs a folder name" : null;
}
