/*
 * background.js: the custom background picture. The options page shrinks
 * and re encodes the upload; Canvas pages draw the stored bytes on a canvas.
 * Drawing decoded bytes, instead of pointing CSS at a data or blob address,
 * is what lets the picture show on pages whose CSP blocks such images.
 */
(function () {
  const CO = (globalThis.CO = globalThis.CO || {});
  CO.look = CO.look || {};
  if (CO.look.createBackdrop) return;

  const MB = 1024 * 1024;
  const MAX_UPLOAD = 25 * MB;
  const MAX_STORED = 3.5 * MB;
  // The picture and downloaded fonts together, kept well inside the 10 MB
  // that storage.local allows an extension.
  const MAX_TOTAL = 6 * MB;
  const MAX_SIDE = 2560;
  const QUALITY = 0.82;
  const DATA_RE = /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/;
  const HOST_ID = "coBackdropHost";

  function fitRect(srcW, srcH, dstW, dstH, fit) {
    if (!(srcW > 0 && srcH > 0 && dstW > 0 && dstH > 0)) return { x: 0, y: 0, w: 0, h: 0 };
    const pick = fit === "contain" ? Math.min : Math.max;
    const k = pick(dstW / srcW, dstH / srcH);
    const w = srcW * k;
    const h = srcH * k;
    return { x: (dstW - w) / 2, y: (dstH - h) / 2, w, h };
  }

  function scaleDown(w, h, max) {
    const long = Math.max(w, h);
    if (long <= max) return { w, h };
    const k = max / long;
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  }

  function validImage(img) {
    return Boolean(img) && typeof img === "object" && typeof img.dataUrl === "string" && DATA_RE.test(img.dataUrl)
      && img.w > 0 && img.h > 0 && typeof img.bytes === "number" && img.bytes > 0;
  }

  function readAsDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error("The picture could not be read."));
      r.readAsDataURL(blob);
    });
  }

  // Every upload is decoded and painted again as a plain WebP, so a GIF
  // keeps one frame, an SVG never runs, and a broken file is refused.
  async function prepareImage(file) {
    if (!file || typeof file.size !== "number") throw new Error("Pick a picture file.");
    if (file.size > MAX_UPLOAD) throw new Error("This picture is too big. Pick one under 25 MB.");
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch (_) {
      throw new Error("This file is not a picture Easel can use. Try a JPG, PNG or WebP.");
    }
    try {
      const size = scaleDown(bitmap.width, bitmap.height, MAX_SIDE);
      const canvas = new OffscreenCanvas(size.w, size.h);
      canvas.getContext("2d").drawImage(bitmap, 0, 0, size.w, size.h);
      const blob = await canvas.convertToBlob({ type: "image/webp", quality: QUALITY });
      if (blob.type !== "image/webp") throw new Error("This browser could not save the picture.");
      if (blob.size > MAX_STORED) throw new Error("Even after shrinking, this picture is too big. Try a simpler one.");
      const dataUrl = await readAsDataUrl(blob);
      if (!DATA_RE.test(dataUrl)) throw new Error("The picture could not be read.");
      return { dataUrl, w: size.w, h: size.h, bytes: blob.size };
    } finally {
      bitmap.close();
    }
  }

  function decode(dataUrl) {
    const text = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return createImageBitmap(new Blob([bytes], { type: "image/webp" }));
  }

  function createBackdrop({ doc, win }) {
    let host = null;
    let canvas = null;
    let overlay = null;
    let bitmap = null;
    let source = null;
    let opts = { blur: 0, opacity: 1, overlayColour: "#000000", overlayOpacity: 0.35, fit: "cover" };
    let token = 0;

    function build() {
      host = doc.createElement("div");
      host.id = HOST_ID;
      host.style.cssText = "position:fixed;inset:0;z-index:-1;pointer-events:none;";
      const root = CO.attachRoot(host);
      const style = doc.createElement("style");
      style.textContent = ":host{all:initial}canvas,div{position:fixed;inset:0;width:100vw;height:100vh;display:block}";
      canvas = doc.createElement("canvas");
      overlay = doc.createElement("div");
      overlay.className = "overlay";
      root.append(style, canvas, overlay);
      doc.documentElement.append(host);
    }

    function draw() {
      if (!host || !bitmap) return;
      const ratio = Math.min(2, win.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(win.innerWidth * ratio));
      const h = Math.max(1, Math.round(win.innerHeight * ratio));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      const blur = Math.round(opts.blur * ratio);
      // Resizing a canvas resets its state, so the filter is set every time.
      ctx.filter = blur > 0 ? "blur(" + blur + "px)" : "none";
      const r = fitRect(bitmap.width, bitmap.height, w, h, opts.fit);
      // A blurred edge fades to see through, so the picture is drawn a
      // little larger than the screen when blurred.
      const pad = blur * 2;
      ctx.drawImage(bitmap, r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2);
      canvas.dataset.blur = String(opts.blur);
      canvas.style.opacity = String(opts.opacity);
      // A pattern is see through: it sits on the page colour Canvas has now
      // (light or dark), with the stored colour as the fallback.
      const tint = opts.pattern ? "var(--co-bg," + opts.overlayColour + ")" : opts.overlayColour;
      // On the host, under the canvas, so Picture strength below 1 still
      // shows the page colour and never the browser's own white.
      host.style.background = opts.pattern ? tint : "";
      overlay.style.background = tint;
      overlay.style.opacity = String(opts.overlayOpacity);
    }

    const redraw = CO.debounce(() => draw(), 150, win);
    const onResize = () => redraw();

    async function update(image, settings) {
      opts = { ...opts, ...settings, pattern: !!image.pattern };
      if (!host || !host.isConnected) build();
      if (image.dataUrl !== source) {
        const mine = ++token;
        const next = await decode(image.dataUrl);
        // A newer picture may have arrived while this one decoded.
        if (mine !== token || !host) {
          next.close();
          return;
        }
        if (bitmap) bitmap.close();
        bitmap = next;
        source = image.dataUrl;
      }
      draw();
    }

    function destroy() {
      token++;
      redraw.cancel();
      if (host) host.remove();
      host = null;
      if (bitmap) bitmap.close();
      bitmap = null;
      source = null;
    }

    win.addEventListener("resize", onResize);
    return {
      update,
      destroy() {
        destroy();
        win.removeEventListener("resize", onResize);
      },
    };
  }

  Object.assign(CO.look, { MAX_UPLOAD, MAX_STORED, MAX_TOTAL, MAX_SIDE, HOST_ID, fitRect, scaleDown, validImage, prepareImage, createBackdrop });
})();
