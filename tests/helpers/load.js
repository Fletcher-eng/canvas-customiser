"use strict";
// Runs the classic extension scripts inside one vm context, the same way the
// browser shares one global between content scripts, so tests see the real CO.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SRC = path.join(__dirname, "..", "..", "src");

function loadCO(files, globals = {}) {
  const sandbox = { console, ...globals };
  const context = vm.createContext(sandbox);
  for (const file of files) {
    const full = path.join(SRC, file);
    vm.runInContext(fs.readFileSync(full, "utf8"), context, { filename: full });
  }
  return context.CO;
}

// Plain copies, because objects made inside the vm have a different
// Object.prototype and deepStrictEqual would treat them as unequal.
function plain(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

module.exports = { loadCO, plain, SRC };
