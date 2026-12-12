const EXT = /\.(glb|gltf|fbx|obj|dae|usdz|stl|ply)(\?|#|$)/i;
const seen = new Set();

function safeSend(msg) {
  if (!chrome.runtime?.id) return;
  try { chrome.runtime.sendMessage(msg)?.catch?.(() => {}); } catch {}
}

function report(item) {
  const k = item.label || item.url;
  if (seen.has(k)) return;
  seen.add(k);
  safeSend({ type: "add", item });
}

function scan() {
  document.querySelectorAll("model-viewer, a[href], [src], [data-src]").forEach((el) => {
    const u = el.getAttribute("src") || el.getAttribute("href") || el.getAttribute("data-src");
    if (!u || !EXT.test(u)) return;
    try { report({ url: new URL(u, location.href).href, kind: "dom" }); } catch {}
  });
}

window.addEventListener("message", (e) => {
  const d = e.data;
  if (!d) return;
  if (d.__mr === "found") {
    console.log("[web3d] captured", d.size, d.url?.slice(0, 120));
    report({ url: d.id, label: d.url, kind: "mem", size: d.size });
  } else if (d.__mr === "url") {
    report({ url: d.url, kind: "json" });
  } else if (d.__mr === "nav") {
    safeSend({ type: "nav" });
  }
});

chrome.runtime.onMessage.addListener((m, _s, reply) => {
  if (m.type === "scan") { scan(); return reply({ ok: true }); }
  if (m.type === "gpu") {
    const ch = new MessageChannel();
    ch.port1.onmessage = (ev) => reply({ ok: ev.data.ok, b64: ev.data.b64, draws: ev.data.draws });
    window.postMessage({ __mr: "gpu" }, "*", [ch.port2]);
    return true;
  }
  if (m.type === "scene") {
    const ch = new MessageChannel();
    ch.port1.onmessage = (ev) => reply(ev.data);
    window.postMessage({ __mr: "scene" }, "*", [ch.port2]);
    return true;
  }
  if (m.type !== "grab") return;
  const ch = new MessageChannel();
  const t = setTimeout(() => reply({ ok: false, error: "timeout" }), 30000);
  ch.port1.onmessage = (ev) => { clearTimeout(t); reply(ev.data); };
  window.postMessage({ __mr: "get", id: m.id }, "*", [ch.port2]);
  return true;
});

scan();
const mo = new MutationObserver(() => {
  if (!chrome.runtime?.id) { mo.disconnect(); return; }
  scan();
});
mo.observe(document.documentElement, { childList: true, subtree: true });