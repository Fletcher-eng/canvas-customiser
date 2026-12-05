/*
 * coursePictures.js: a picture of the student's choosing for a course card
 * in the Courses widget. The file never leaves this device: it is decoded,
 * cut to the card's 16 by 9 shape, made small (480 by 270 at most, about
 * 40 KB) and kept under its own storage key, like the background picture.
 * Pictures from a web address are not offered, because showing one would
 * ask a site the student never chose for it.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  if (CO.coursePictures) return;

  const MAX_W = 480;
  const MAX_H = 270;
  const MAX_EACH = 40 * 1024;
  const MAX_TOTAL = 400 * 1024;
  const MAX_UPLOAD = 25 * 1024 * 1024;
  const ID_RE = /^\d{1,20}$/;
  const DATA_RE = /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/;

  // The centre of the picture in the card's shape, and the size to draw it.
  function cover(srcW, srcH, maxW = MAX_W, maxH = MAX_H) {
    if (!(srcW > 0 && srcH > 0)) return null;
    const want = maxW / maxH;
    let sw = srcW;
    let sh = srcW / want;
    if (sh > srcH) {
      sh = srcH;
      sw = srcH * want;
    }
    const k = Math.min(1, maxW / sw);
    return {
      sx: Math.round((srcW - sw) / 2), sy: Math.round((srcH - sh) / 2), sw: Math.round(sw), sh: Math.round(sh),
      w: Math.max(1, Math.round(sw * k)), h: Math.max(1, Math.round(sh * k)),
    };
  }

  // Only well formed entries for real course ids survive a read.
  function clean(raw) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    for (const id of Object.keys(raw)) {
      const p = raw[id];
      if (!ID_RE.test(id) || !p || typeof p.dataUrl !== "string" || !DATA_RE.test(p.dataUrl)) continue;
      if (!(p.w > 0 && p.w <= MAX_W && p.h > 0 && p.h <= MAX_H && p.bytes > 0 && p.bytes <= MAX_EACH)) continue;
      out[id] = { dataUrl: p.dataUrl, w: p.w, h: p.h, bytes: p.bytes };
    }
    return out;
  }

  function used(pictures, except) {
    return Object.entries(clean(pictures)).reduce((sum, [id, p]) => sum + (id === except ? 0 : p.bytes), 0);
  }

  // Whether one more picture for this course fits under the total cap; a
  // course's old picture does not count, because it is replaced.
  function fits(pictures, id, bytes) {
    return bytes > 0 && bytes <= MAX_EACH && used(pictures, id) + bytes <= MAX_TOTAL;
  }

  function readAsDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error("The picture could not be read."));
      r.readAsDataURL(blob);
    });
  }

  // Decoded and painted again, so a GIF keeps one frame, an SVG never runs
  // and a broken file is refused. Quality steps down, then the size, until
  // it fits in about 40 KB.
  async function prepare(file) {
    if (!file || typeof file.size !== "number") throw new Error("Pick a picture file.");
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type || "")) throw new Error("Pick a JPG, PNG, WebP or GIF picture.");
    if (file.size > MAX_UPLOAD) throw new Error("This picture is too big. Pick one under 25 MB.");
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch (_) {
      throw new Error("This file is not a picture Easel can use. Try a JPG, PNG or WebP.");
    }
    try {
      const c = cover(bitmap.width, bitmap.height);
      if (!c) throw new Error("This picture is empty.");
      for (let scale = 1; scale >= 0.4; scale -= 0.2) {
        const w = Math.max(1, Math.round(c.w * scale));
        const h = Math.max(1, Math.round(c.h * scale));
        const canvas = new OffscreenCanvas(w, h);
        canvas.getContext("2d").drawImage(bitmap, c.sx, c.sy, c.sw, c.sh, 0, 0, w, h);
        for (const q of [0.82, 0.7, 0.58, 0.46]) {
          const blob = await canvas.convertToBlob({ type: "image/webp", quality: q });
          if (blob.type !== "image/webp") throw new Error("This browser could not save the picture.");
          if (blob.size > MAX_EACH) continue;
          const dataUrl = await readAsDataUrl(blob);
          if (!DATA_RE.test(dataUrl)) throw new Error("The picture could not be read.");
          return { dataUrl, w, h, bytes: blob.size };
        }
      }
      throw new Error("Even after shrinking, this picture is too detailed. Try a simpler one.");
    } finally {
      bitmap.close();
    }
  }

  CO.coursePictures = { MAX_W, MAX_H, MAX_EACH, MAX_TOTAL, cover, clean, used, fits, prepare };
})();
