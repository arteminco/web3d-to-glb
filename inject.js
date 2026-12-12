(() => {
  const mem = new Map();
  let n = 0;
  const EXT = /\.(glb|gltf|fbx|obj|dae|usdz|stl|ply)(\?|#|$)/i;
  const CT  = /model\/|application\/(x-fbx|gltf|octet-stream)|binary\/octet-stream/i;
  const URL_RE = /https?:\/\/[^\s"'<>\\]+?\.(?:glb|gltf|fbx|obj|usdz|dae|stl|ply)(?:\?[^\s"'<>\\]*)?/gi;

  function sniff(buf) {
    const u = new Uint8Array(buf, 0, Math.min(16, buf.byteLength));
    if (u.length < 4) return false;
    if (u[0] === 0x67 && u[1] === 0x6c && u[2] === 0x54 && u[3] === 0x46) return true;
    if (u[0] === 0x50 && u[1] === 0x4b && u[2] === 3 && u[3] === 4) return true;
    const head = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(512, buf.byteLength)));
    if (/Kaydara FBX Binary/.test(head)) return true;
    if (/^\s*; FBX/i.test(head)) return true;
    if (/^\s*\{/.test(head) && /"asset"/.test(head)) return true;
    if (/^\s*(mtllib|o |v )/.test(head)) return true;
    return false;
  }

  const b64 = (buf) => {
    const u8 = new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  };

  function harvest(text) {
    if (!text || text.length > 4e6) return;
    const norm = text.replace(/\\\//g, "/");
    for (const u of new Set(norm.match(URL_RE) || [])) window.postMessage({ __mr: "url", url: u }, "*");
  }

  function push(url, buf, ct) {
    if (!EXT.test(url || "") && !CT.test(ct || "") && !sniff(buf)) return;
    const id = "m" + (++n);
    mem.set(id, { url, buf, ct });
    window.postMessage({ __mr: "found", id, url, size: buf.byteLength }, "*");
  }

  const oF = window.fetch;
  window.fetch = async function (input, init) {
    try {
      const h = new Headers((init && init.headers) || (input instanceof Request ? input.headers : undefined));
      const a = h.get("authorization");
      if (a) window.postMessage({ __mr: "auth", v: a }, "*");
    } catch {}

    const res = await oF.call(this, input, init);
    try {
      const url = typeof input === "string" ? input : input.url;
      const ct = res.headers.get("content-type") || "";
      if (/json/i.test(ct)) res.clone().text().then(harvest).catch(() => {});
      res.clone().arrayBuffer().then((b) => push(url, b, ct)).catch(() => {});
    } catch {}
    return res;
  };

  const XO = XMLHttpRequest.prototype.open;
  const XS = XMLHttpRequest.prototype.send;
  const XH = XMLHttpRequest.prototype.setRequestHeader;

  XMLHttpRequest.prototype.open = function (m, u, ...r) { this.__u = u; return XO.call(this, m, u, ...r); };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
    if (/^authorization$/i.test(k)) window.postMessage({ __mr: "auth", v }, "*");
    return XH.call(this, k, v);
  };
  XMLHttpRequest.prototype.send = function (...a) {
    this.addEventListener("loadend", () => {
      try {
        const ct = this.getResponseHeader("content-type") || "";
        if (/json/i.test(ct) && typeof this.response === "string") harvest(this.response);
        if (!EXT.test(this.__u || "") && !CT.test(ct)) return;
        const r = this.response;
        if (r instanceof ArrayBuffer) push(this.__u, r, ct);
        else if (typeof r === "string") push(this.__u, new TextEncoder().encode(r).buffer, ct);
      } catch {}
    });
    return XS.apply(this, a);
  };

  const OCB = URL.createObjectURL;
  URL.createObjectURL = function (o) {
    const u = OCB.call(URL, o);
    if (o instanceof Blob && /model|gltf|fbx|octet/i.test(o.type)) {
      o.arrayBuffer().then((b) => push(u, b, o.type)).catch(() => {});
    }
    return u;
  };

  for (const m of ["pushState", "replaceState"]) {
    const o = history[m];
    history[m] = function (...a) { const r = o.apply(this, a); window.postMessage({ __mr: "nav" }, "*"); return r; };
  }
  window.addEventListener("popstate", () => window.postMessage({ __mr: "nav" }, "*"));

  window.addEventListener("message", (e) => {
    if (!e.data || e.data.__mr !== "get") return;
    const rec = mem.get(e.data.id);
    const p = e.ports[0];
    if (!rec) return p.postMessage({ ok: false });
    p.postMessage({ ok: true, url: rec.url, contentType: rec.ct, dataUrl: "data:application/octet-stream;base64," + b64(rec.buf) });
  });
})();