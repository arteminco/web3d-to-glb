(() => {
  const MAXV = 2000000;

  function findScenes() {
    const out = [], seen = new Set();
    const walk = (o, d) => {
      if (!o || d > 5 || out.length > 8) return;
      try {
        if (o.isScene) { if (!out.includes(o)) out.push(o); return; }
        for (const k of Object.keys(o)) {
          const v = o[k];
          if (!v || typeof v !== "object" || seen.has(v)) continue;
          seen.add(v); walk(v, d + 1);
        }
      } catch {}
    };
    // Check React Three Fiber / canvas-attached scenes first
    document.querySelectorAll("canvas").forEach((c) => {
      try {
        if (c.__r3f) walk(c.__r3f, 0);
        for (const k of Object.keys(c)) {
          if (/^__react(Fiber|Props|Internal)/i.test(k)) {
            let f = c[k], hops = 0;
            while (f && hops++ < 25) {
              if (f.memoizedState) walk(f.memoizedState, 2);
              if (f.stateNode && f.stateNode !== c) walk(f.stateNode, 2);
              f = f.return;
            }
          }
        }
      } catch {}
    });
    walk(window, 0);
    return out;
  }

  function png(img) {
    try {
      const w = img.width || 256, h = img.height || 256;
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      return c.toDataURL("image/png").split(",")[1];
    } catch { return null; }
  }

  window.__web3dExportScene = () => {
    const scenes = findScenes();
    if (!scenes.length) return null;

    const nodes = [], materials = [], images = [];
    let verts = 0;

    for (const sc of scenes) {
      sc.updateMatrixWorld(true);
      sc.traverse((o) => {
        if (!o.isMesh || !o.geometry || verts > MAXV) return;
        const g = o.geometry;
        const p = g.attributes.position;
        if (!p) return;
        const count = p.count;
        verts += count;

        const n = g.attributes.normal;
        const u = g.attributes.uv;
        const idx = g.index
          ? Uint32Array.from(g.index.array)
          : Uint32Array.from({ length: count }, (_, i) => i);

        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const m = mats[0] || {};
        const mat = { color: m.color ? [m.color.r, m.color.g, m.color.b] : [0.8, 0.8, 0.8], map: null };

        const img = m.map && m.map.image;
        if (img && (img.width || img.videoWidth)) {
          const b = png(img);
          if (b) { images.push(b); mat.map = images.length - 1; }
        }

        materials.push(mat);
        nodes.push({
          positions: Array.from(p.array),
          normals: n ? Array.from(n.array) : null,
          uvs: u ? Array.from(u.array) : null,
          indices: Array.from(idx),
          matrix: Array.from(o.matrixWorld.elements),
          material: materials.length - 1
        });
      });
    }

    if (!nodes.length) return null;

    return { payload: { nodes, materials, images }, transfer: [] };
  };

  window.addEventListener("message", (e) => {
    if (!e.data || e.data.__mr !== "scene") return;
    const p = e.ports[0];
    let r = null;
    try { r = window.__web3dExportScene(); } catch {}
    if (!r) return p.postMessage({ ok: false });
    p.postMessage({ ok: true, scene: r.payload, verts: r.payload.nodes.length }, r.transfer);
  });
})();