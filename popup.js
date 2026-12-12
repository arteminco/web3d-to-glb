let tabId = null;
const kb = (n) => (!n ? "" : n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : (n / 1024).toFixed(0) + " KB");
const err = (t) => { document.getElementById("err").textContent = t || ""; };

function label(it) {
  try { return new URL(it.label || it.url).pathname.split("/").pop() || "model"; }
  catch { return (it.label || it.url).slice(0, 40); }
}

async function save(it) {
  if (it.dataUrl) return chrome.runtime.sendMessage({ type: "save", item: { url: it.label || it.url, dataUrl: it.dataUrl, contentType: it.mimeType } });
  if (it.kind === "mem") {
    const r = await chrome.tabs.sendMessage(tabId, { type: "grab", id: it.id }, { frameId: it.frameId ?? 0 }).catch(() => null);
    if (r?.ok) return chrome.runtime.sendMessage({ type: "save", item: { url: it.label || it.url, dataUrl: r.dataUrl, contentType: r.contentType } });
    return chrome.runtime.sendMessage({ type: "save", item: { url: it.label || it.url, contentType: it.contentType } });
  }
  return chrome.runtime.sendMessage({ type: "save", item: { url: it.url, contentType: it.contentType } });
}

async function render() {
  const items = await chrome.runtime.sendMessage({ type: "list", tabId });
  const list = document.getElementById("list");
  list.textContent = "";
  if (!items.length) {
    list.innerHTML = '<div class="empty">Nothing captured.<br>Turn on Deep, click around the viewer.</div>';
    return;
  }
  for (const it of items) {
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = '<div class="meta"><div class="name"></div><div class="sub"></div></div><button>GET</button><button class="g">→GLB</button><button class="s">SC</button><button class="x">×</button>';
    row.querySelector(".g").onclick = async (e) => {
      e.target.textContent = "...";
      try {
        let item = it;
        if (it.kind === "mem" && !it.dataUrl) {
          const r = await chrome.tabs.sendMessage(tabId, { type: "grab", id: it.id }, { frameId: it.frameId ?? 0 }).catch(() => null);
          if (r?.ok) item = { ...it, dataUrl: r.dataUrl, contentType: r.contentType };
        }
        const r = await chrome.runtime.sendMessage({ type: "toGlb", item });
        e.target.textContent = r?.ok ? "OK" : "ERR";
      } catch {
        e.target.textContent = "ERR";
      }
    };
    row.querySelector(".s").onclick = (e) => {
      e.target.textContent = "...";
      chrome.tabs.sendMessage(tabId, { type: "scene" }, { frameId: it.frameId ?? 0 })
        .then((r) => {
          if (!r?.ok) { e.target.textContent = "—"; return err("сцена не найдена"); }
          return chrome.runtime.sendMessage({ type: "scene", scene: r.scene })
            .then(() => { e.target.textContent = "OK"; });
        })
        .catch(() => { e.target.textContent = "ERR"; });
    };
    row.querySelector(".name").textContent = label(it);
    row.querySelector(".sub").textContent = [it.kind, it.mimeType || it.contentType, kb(it.size)].filter(Boolean).join(" · ");
    row.querySelector("button").onclick = (e) => {
      e.target.textContent = "...";
      save(it).then((r) => { e.target.textContent = r?.ok ? "OK" : "ERR"; }, () => { e.target.textContent = "ERR"; });
    };
    row.querySelector(".x").onclick = () =>
      chrome.runtime.sendMessage({ type: "ignore", tabId, url: it.label || it.url }).then(render);
    list.appendChild(row);
  }
}

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab.id;
  const deepBtn = document.getElementById("deep");
  const sync = async () => deepBtn.classList.toggle("on", !!(await chrome.runtime.sendMessage({ type: "deep?", tabId }))?.on);
  await sync();

  deepBtn.onclick = async () => {
    const on = !(await chrome.runtime.sendMessage({ type: "deep?", tabId }))?.on;
    err("");
    const r = await chrome.runtime.sendMessage({ type: "deep", tabId, on });
    if (!r?.ok) err(r?.error || "attach failed");
    sync();
  };

  document.getElementById("gpu").onclick = async (e) => {
    const btn = e.target;
    btn.textContent = "...";
    err("");
    const r = await chrome.tabs.sendMessage(tabId, { type: "gpu" }).catch(() => null);
    if (!r?.ok) {
      btn.textContent = "GPU";
      return err("ничего не отрендерилось в GPU — обнови страницу, открой модель и покрути её");
    }
    const res = await chrome.runtime.sendMessage({ type: "save", item: { url: "webgl-export.glb", dataUrl: "data:application/octet-stream;base64," + r.b64, ext: "glb" } }).catch(() => null);
    btn.textContent = res?.ok ? `GPU (${r.draws})` : "ERR";
  };

  document.getElementById("scan").onclick = () => chrome.tabs.sendMessage(tabId, { type: "scan" }).catch(() => {}).then(render);
  document.getElementById("clear").onclick = () => chrome.runtime.sendMessage({ type: "clear", tabId }).then(render);

  await render();
  setInterval(render, 1200);
})();