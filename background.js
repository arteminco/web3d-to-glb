const EXT = /\.(glb|gltf|fbx|obj|dae|usdz|3ds|stl|ply)(\?|#|$)/i;
const CT  = /(model\/|application\/(x-fbx|gltf|octet-stream)|binary\/octet-stream)/i;
const VARIANTS = ["glb", "fbx", "obj", "usdz"];

const byTab   = new Map();
const deep    = new Set();
const pending = new Map();

let ignored = [];
chrome.storage.local.get("ignore").then((r) => { ignored = r.ignore || []; });
const hitIgnored = (u) => ignored.some((p) => u.includes(p));

const store = (id) => { if (!byTab.has(id)) byTab.set(id, new Map()); return byTab.get(id); };

function badge(tabId, n) {
  chrome.action.setBadgeText({ tabId, text: n ? String(n) : "" });
  chrome.action.setBadgeBackgroundColor({ tabId, color: deep.has(tabId) ? "#1565c0" : "#2e7d32" });
}

function add(tabId, item) {
  if (tabId == null || tabId < 0) return;
  const label = item.label || item.url;
  if (hitIgnored(label)) return;
  const s = store(tabId);
  if (s.has(label)) return;
  s.set(label, { ...item, id: item.id || label });
  console.log("[ripper] +", item.kind, item.mimeType || item.contentType, label.slice(0, 120));
  badge(tabId, s.size);
}

const hdr = (hs, n) => (hs || []).find((h) => h.name.toLowerCase() === n)?.value || "";

/* ---- сетевой канал ---- */
chrome.webRequest.onResponseStarted.addListener(
  (d) => {
    if (d.tabId < 0) return;
    const ct = hdr(d.responseHeaders, "content-type");
    if (!EXT.test(d.url) && !CT.test(ct)) return;
    add(d.tabId, {
      url: d.url, kind: "net", contentType: ct,
      size: Number(hdr(d.responseHeaders, "content-length")) || 0
    });
  },
  { urls: ["<all_urls>"] }, ["responseHeaders"]
);

/* ---- отладчик ---- */
async function deepOn(tabId) {
  try {
    await chrome.debugger.attach({ tabId }, "1.3");
  } catch (e) {
    if (/Another debugger/i.test(String(e))) throw new Error("Закрой DevTools (F12) и повтори");
    throw e;
  }
  await chrome.debugger.sendCommand({ tabId }, "Network.enable", {
    maxResourceBufferSize: 100 * 1024 * 1024, maxTotalBufferSize: 400 * 1024 * 1024
  });
  deep.add(tabId);
  badge(tabId, store(tabId).size);
}

async function deepOff(tabId) {
  deep.delete(tabId);
  pending.forEach((p, k) => { if (p.tabId === tabId) pending.delete(k); });
  await chrome.debugger.detach({ tabId }).catch(() => {});
  badge(tabId, store(tabId).size);
}

function sniffBuf(buf) {
  const u = new Uint8Array(buf, 0, Math.min(16, buf.byteLength));
  if (u[0] === 0x67 && u[1] === 0x6c && u[2] === 0x54 && u[3] === 0x46) return "glb";
  if (u[0] === 0x50 && u[1] === 0x4b && u[2] === 3 && u[3] === 4) return "zip";
  const head = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(512, buf.byteLength)));
  if (/Kaydara FBX Binary/.test(head)) return "fbx";
  if (/^\s*; FBX/i.test(head)) return "fbx";
  if (/^\s*\{/.test(head) && /"asset"/.test(head)) return "gltf";
  if (/^\s*(mtllib|o |v )/.test(head)) return "obj";
  return null;
}

function sniffB64(b64) {
  try { return !!sniffBuf(Uint8Array.from(atob(b64.slice(0, 400)), (c) => c.charCodeAt(0)).buffer); }
  catch { return false; }
}

chrome.debugger.onEvent.addListener(async (src, method, p) => {
  const tabId = src.tabId;
  if (tabId == null || !deep.has(tabId)) return;

  if (method === "Network.responseReceived") {
    pending.set(p.requestId, {
      tabId, url: p.response.url, mimeType: p.response.mimeType || "",
      size: p.response.encodedDataLength || 0
    });
    return;
  }
  if (method !== "Network.loadingFinished") return;

  const rec = pending.get(p.requestId);
  if (!rec) return;
  pending.delete(p.requestId);

  const known = EXT.test(rec.url) || CT.test(rec.mimeType);
  const maybe = !known && (/octet-stream/i.test(rec.mimeType) || !rec.mimeType) && rec.size > 20000;
  if (!known && !maybe) return;

  let b64;
  try {
    const r = await chrome.debugger.sendCommand({ tabId }, "Network.getResponseBody", { requestId: p.requestId });
    b64 = r.base64Encoded ? r.body
      : btoa(Array.from(new TextEncoder().encode(r.body), (x) => String.fromCharCode(x)).join(""));
  } catch { return; }
  if (!known && !sniffB64(b64)) return;

  const s = store(tabId);
  const deepItems = [...s.entries()].filter(([, i]) => i.kind === "deep");
  if (deepItems.length >= 12) s.delete(deepItems[0][0]);
  add(tabId, {
    url: rec.url, label: rec.url, kind: "deep", mimeType: rec.mimeType,
    size: Math.floor(b64.length * 0.75),
    dataUrl: "data:application/octet-stream;base64," + b64
  });
});

chrome.debugger.onDetach.addListener((src) => { if (src.tabId != null) deep.delete(src.tabId); });

(async () => {
  for (const t of await chrome.debugger.getTargets()) {
    if (t.attached && t.tabId != null) {
      deep.add(t.tabId);
      chrome.debugger.sendCommand({ tabId: t.tabId }, "Network.enable", {
        maxResourceBufferSize: 100 * 1024 * 1024, maxTotalBufferSize: 400 * 1024 * 1024
      }).catch(() => {});
    }
  }
})();

chrome.tabs.onRemoved.addListener((id) => { byTab.delete(id); deep.delete(id); });
chrome.tabs.onUpdated.addListener((id, info) => {
  if (info.status === "loading") { byTab.delete(id); chrome.action.setBadgeText({ tabId: id, text: "" }); }
});

/* ---- сохранение ---- */
function b64(buf) {
  const u8 = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}

function fileName(url, ct, forced) {
  let n = "model";
  try { n = decodeURIComponent(new URL(url).pathname.split("/").pop() || "model"); } catch {}
  n = n.replace(/[^\w.\-]+/g, "_").replace(/\.(mes|out|json)$/i, "").slice(0, 80) || "model";
  let ext = forced || (n.match(EXT) || [])[1]?.toLowerCase();
  if (!ext) ext = /fbx/i.test(ct) ? "fbx" : /gltf\+json/i.test(ct) ? "gltf" : "glb";
  if (!n.toLowerCase().endsWith("." + ext)) n = n.replace(/\.[a-z0-9]{2,5}$/i, "") + "." + ext;
  return "models/" + n;
}

async function fetchVariant(url) {
  const u = new URL(url);
  const last = u.pathname.split("/").pop() || "";
  const base = u.pathname.replace(/\.(mes|glb|gltf|fbx|obj|usdz|out)$/i, "");
  const cands = [];
  if (/\.[a-z0-9]{2,5}$/i.test(last) && !/\.(mes|out)$/i.test(last)) cands.push(url);
  for (const e of VARIANTS) { const c = new URL(url); c.pathname = base + "." + e; cands.push(c.toString()); }

  let err = "no variant";
  for (const c of cands) {
    try {
      const r = await fetch(c, { credentials: "include" });
      if (!r.ok) { err = "HTTP " + r.status; continue; }
      const buf = await r.arrayBuffer();
      if (sniffBuf(buf) || buf.byteLength > 4096) return { buf, url: c };
    } catch (e) { err = String(e); }
  }
  throw new Error(err);
}

async function save({ url, dataUrl, contentType, ext }) {
  if (dataUrl) return chrome.downloads.download({ url: dataUrl, filename: fileName(url, contentType || "", ext || "glb"), saveAs: true });
  const { buf, url: real } = await fetchVariant(url);
  const kind = sniffBuf(buf);
  return chrome.downloads.download({
    url: "data:application/octet-stream;base64," + b64(buf),
    filename: fileName(real, contentType || "", kind || ext),
    saveAs: true
  });
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  switch (m.type) {
    case "add":
      add(sender.tab?.id, { ...m.item, kind: m.item.kind || "dom", frameId: sender.frameId });
      return reply({ ok: true });
    case "list": return reply([...store(m.tabId).values()].reverse());
    case "nav": {
      const tid = m.tabId ?? sender.tab?.id;
      if (tid != null) { store(tid).clear(); badge(tid, 0); }
      return reply({ ok: true });
    }
    case "deep?": return reply({ on: deep.has(m.tabId) });
    case "deep":
      (m.on ? deepOn(m.tabId) : deepOff(m.tabId))
        .then(() => reply({ ok: true }), (e) => reply({ ok: false, error: String(e.message || e) }));
      return true;
    case "ignore": {
      let p = m.url;
      try { p = new URL(m.url).pathname; } catch {}
      if (!ignored.includes(p)) { ignored.push(p); chrome.storage.local.set({ ignore: ignored }); }
      const s = store(m.tabId);
      for (const [k, v] of s) if ((v.label || v.url).includes(p)) s.delete(k);
      badge(m.tabId, s.size);
      return reply({ ok: true });
    }
    case "clear":
      byTab.delete(m.tabId);
      badge(m.tabId, 0);
      return reply({ ok: true });
    case "save":
      save(m.item).then(() => reply({ ok: true }), (e) => reply({ ok: false, error: String(e) }));
      return true;
    
    case "scene":
      (async () => {
        const id = "job" + Date.now();
        await chrome.storage.local.set({ [id]: { name: "scene.glb", scene: m.scene } });
        await chrome.tabs.create({ url: chrome.runtime.getURL("converter.html?id=" + id) });
      })().then(() => reply({ ok: true }), (e) => reply({ ok: false, error: String(e) }));
      return true;
      
    case "toGlb":
      (async () => {
        const it = m.item;
        let buf;
        if (it.dataUrl) {
          buf = Uint8Array.from(atob(it.dataUrl.split(",")[1]), (c) => c.charCodeAt(0)).buffer;
        } else {
          buf = (await fetchVariant(it.url || it.label)).buf;
        }
        const id = "job" + Date.now();
        await chrome.storage.local.set({ [id]: { name: fileName(it.url || it.label, it.contentType || "", "glb"), b64: b64(buf) } });
        await chrome.tabs.create({ url: chrome.runtime.getURL("converter.html?id=" + id) });
      })().then(() => reply({ ok: true }), (e) => reply({ ok: false, error: String(e) }));
      return true;
  }
});