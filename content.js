const EXT = /\.(glb|gltf|fbx|obj|dae|usdz|stl|ply)(\?|#|$)/i;
const seen = new Set();

function report(item) {
  const k = item.label || item.url;
  if (seen.has(k)) return;
  seen.add(k);
  chrome.runtime.sendMessage({ type: "add", item });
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
    console.log("[ripper] captured", d.size, d.url?.slice(0, 120));
    report({ url: d.id, label: d.url, kind: "mem", size: d.size });
  } else if (d.__mr === "url") {
    report({ url: d.url, kind: "json" });
  } else if (d.__mr === "auth") {
    console.log("[ripper] AUTH " + d.v);
  } else if (d.__mr === "nav") {
    chrome.runtime.sendMessage({ type: "nav" });
  }
});

chrome.runtime.onMessage.addListener((m, _s, reply) => {
  if (m.type === "scan") { scan(); return reply({ ok: true }); }
  if (m.type === "rip") {
    const ch = new MessageChannel();
    ch.port1.onmessage = (ev) => reply({ ok: ev.data.ok, b64: ev.data.b64, draws: ev.data.draws });
    window.postMessage({ __mr: "rip" }, "*", [ch.port2]);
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
new MutationObserver(() => scan()).observe(document.documentElement, { childList: true, subtree: true });