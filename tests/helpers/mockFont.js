"use strict";
// Builds a tiny but complete TrueType font ("Mock Sans") for the font tests,
// so they need no font files on disk. Every printable ASCII character maps to
// one square glyph. Chrome sniffs the bytes, so the test server can serve it
// under a .woff2 name.
const FAMILY = "Mock Sans";

function u16(n) {
  const b = Buffer.alloc(2);
  b.writeUInt16BE(n & 0xffff);
  return b;
}
function i16(n) {
  const b = Buffer.alloc(2);
  b.writeInt16BE(n);
  return b;
}
function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}
const cat = (...parts) => Buffer.concat(parts);

function pad4(buf) {
  const extra = (4 - (buf.length % 4)) % 4;
  return extra ? Buffer.concat([buf, Buffer.alloc(extra)]) : buf;
}

function checksum(buf) {
  const b = pad4(buf);
  let sum = 0;
  for (let i = 0; i < b.length; i += 4) sum = (sum + b.readUInt32BE(i)) >>> 0;
  return sum;
}

function nameTable() {
  const names = [[1, FAMILY], [2, "Regular"], [3, "MockSans1"], [4, FAMILY], [5, "Version 1.0"], [6, "MockSans-Regular"]];
  const strings = names.map(([, s]) => Buffer.from(s, "utf16le").swap16());
  const header = cat(u16(0), u16(names.length), u16(6 + names.length * 12));
  let offset = 0;
  const records = names.map(([id], i) => {
    const r = cat(u16(3), u16(1), u16(0x409), u16(id), u16(strings[i].length), u16(offset));
    offset += strings[i].length;
    return r;
  });
  return cat(header, ...records, ...strings);
}

function makeFont() {
  const numGlyphs = 2;
  // Glyph 1: one square contour of four on curve points.
  const glyph = cat(i16(1), i16(0), i16(0), i16(400), i16(600), u16(3), u16(0),
    Buffer.from([1, 1, 1, 1]), i16(0), i16(400), i16(0), i16(-400), i16(0), i16(0), i16(600), i16(0));
  const glyf = pad4(glyph);
  const loca = cat(u16(0), u16(0), u16(glyf.length / 2));
  const head = cat(u32(0x00010000), u32(0x00010000), u32(0), u32(0x5f0f3cf5), u16(0x000b), u16(1000),
    Buffer.alloc(16), i16(0), i16(0), i16(400), i16(600), u16(0), u16(8), i16(2), i16(0), i16(0));
  const hhea = cat(u32(0x00010000), i16(800), i16(-200), i16(0), u16(500), i16(0), i16(0), i16(400),
    i16(1), i16(0), i16(0), Buffer.alloc(8), i16(0), u16(numGlyphs));
  const maxp = cat(u32(0x00010000), u16(numGlyphs), u16(4), u16(1), u16(0), u16(0), u16(2), Buffer.alloc(16));
  const os2 = cat(u16(4), i16(500), u16(400), u16(5), u16(0),
    i16(650), i16(700), i16(0), i16(140), i16(650), i16(700), i16(0), i16(480), i16(50), i16(250), i16(0),
    Buffer.alloc(10), u32(1), u32(0), u32(0), u32(0), Buffer.from("MOCK"), u16(0x40), u16(0x20), u16(0x7e),
    i16(800), i16(-200), i16(0), u16(800), u16(200), u32(1), u32(0), i16(500), i16(600), u16(0), u16(0x20), u16(1));
  const hmtx = cat(u16(500), i16(0), u16(500), i16(0));
  // Format 4: one segment 0x20 to 0x7e whose glyph list maps every
  // character to glyph 1, plus the required end segment.
  const count = 0x7e - 0x20 + 1;
  const ids = Buffer.concat(Array.from({ length: count }, () => u16(1)));
  const sub = cat(u16(4), u16(32 + ids.length), u16(0), u16(4), u16(4), u16(1), u16(0),
    u16(0x7e), u16(0xffff), u16(0), u16(0x20), u16(0xffff), i16(0), i16(1), u16(4), u16(0), ids);
  const cmap = cat(u16(0), u16(1), u16(3), u16(1), u32(12), sub);
  const post = cat(u32(0x00030000), u32(0), i16(-100), i16(50), u32(0), u32(0), u32(0), u32(0), u32(0));
  const tables = { "OS/2": os2, cmap, glyf, head, hhea, hmtx, loca, maxp, name: nameTable(), post };
  const tags = Object.keys(tables).sort();
  const n = tags.length;
  const entrySelector = Math.floor(Math.log2(n));
  const searchRange = 2 ** entrySelector * 16;
  const dirLen = 12 + n * 16;
  let offset = dirLen;
  const records = [];
  const bodies = [];
  for (const tag of tags) {
    const data = tables[tag];
    records.push(cat(Buffer.from(tag), u32(checksum(data)), u32(offset), u32(data.length)));
    const padded = pad4(data);
    bodies.push(padded);
    offset += padded.length;
  }
  const font = cat(u32(0x00010000), u16(n), u16(searchRange), u16(entrySelector), u16(n * 16 - searchRange), ...records, ...bodies);
  // checkSumAdjustment sits 8 bytes into head.
  const headOffset = records[tags.indexOf("head")].readUInt32BE(8);
  font.writeUInt32BE((0xb1b0afba - checksum(font)) >>> 0, headOffset + 8);
  return font;
}

module.exports = { FAMILY, makeFont };
