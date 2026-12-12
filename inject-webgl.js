(() => {
  const W2 = window.WebGL2RenderingContext, W1 = window.WebGLRenderingContext;
  const protos = [W2 && W2.prototype, W1 && W1.prototype].filter(Boolean);
  if (!protos.length) return;

  const buffers = new Map();
  const bufIds = new WeakMap();
  let nextBufId = 1;
  const getBufId = (b) => {
    if (!b) return 0;
    if (!bufIds.has(b)) bufIds.set(b, nextBufId++);
    return bufIds.get(b);
  };

  const names = new WeakMap();
  const ctx = new WeakMap();
  const drawsByCanvas = new Map(); // canvas -> Map(key -> draw)
  const texByCanvas = new Map();   // canvas -> string[]
  let flipY = false;

  const st = (c) => {
    if (!ctx.has(c)) ctx.set(c, { arr: null, vao: 0, prog: null, vaoMap: new Map(), vaoElem: new Map() });
    return ctx.get(c);
  };
  const vs = (s) => { if (!s.vaoMap.has(s.vao)) s.vaoMap.set(s.vao, new Map()); return s.vaoMap.get(s.vao); };
  const BPT = { 5126: 4, 5125: 4, 5123: 2, 5122: 2, 5121: 1, 5120: 1 };

  const u8ToB64 = (u8) => {
    let s = "";
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  };

  function copyOf(src, srcOffset, length) {
    if (src == null) return null;
    if (typeof src === "number") return src > 0 ? new Uint8Array(src) : null;
    if (src instanceof ArrayBuffer) return new Uint8Array(src.slice(0));
    if (ArrayBuffer.isView(src)) {
      const bpe = src.BYTES_PER_ELEMENT || 1;
      const start = src.byteOffset + (srcOffset ? srcOffset * bpe : 0);
      const len = length ? length * bpe : (src.byteLength - (srcOffset ? srcOffset * bpe : 0));
      return new Uint8Array(src.buffer.slice(start, start + Math.max(0, len)));
    }
    return null;
  }

  function readAttr(a, i) {
    const out = [];
    const bpt = BPT[a.type] || 4;
    const step = a.stride || a.size * bpt;
    const off = a.offset + i * step;
    if (off + a.size * bpt > a.buf.byteLength) return new Array(a.size).fill(0);
    const dv = new DataView(a.buf.buffer, a.buf.byteOffset);
    for (let k = 0; k < a.size; k++) {
      const p = off + k * bpt;
      let v;
      switch (a.type) {
        case 5126: v = dv.getFloat32(p, true); break;
        case 5123: v = dv.getUint16(p, true) / (a.norm ? 65535 : 1); break;
        case 5122: v = a.norm ? Math.max(dv.getInt16(p, true) / 32767, -1) : dv.getInt16(p, true); break;
        case 5125: v = dv.getUint32(p, true); break;
        case 5121: v = dv.getUint8(p) / (a.norm ? 255 : 1); break;
        default: v = a.norm ? Math.max(dv.getInt8(p) / 127, -1) : dv.getInt8(p);
      }
      out.push(v);
    }
    return out;
  }

  function resolveNames(gl, pr, o) {
    let nm = names.get(pr);
    if (!nm) { nm = new Map(); names.set(pr, nm); }
    if (!nm.__scanned) {
      nm.__scanned = true;
      try {
        const n = o.getProgramParameter.call(gl, pr, 0x8b89);
        for (let i = 0; i < n; i++) {
          const info = o.getActiveAttrib.call(gl, pr, i);
          if (!info) continue;
          const loc = o.getAttribLocation.call(gl, pr, info.name);
          if (loc >= 0) nm.set(loc, info.name);
        }
      } catch {}
    }
    return nm;
  }

  function snapshot(o, mode, count, indices, elemObj, drawOffset) {
    if (mode !== 4 || !indices || indices.length < 12) return;
    const s = st(this);
    if (!s.prog) return;
    const nm = resolveNames(this, s.prog, o);
    const d = { mode, count, indices, pos: null, nrm: null, uv: null };
    for (const [loc, a] of vs(s)) {
      const buf = a.bufObj && buffers.get(a.bufObj);
      if (!buf) continue;
      const name = (nm.get(loc) || "").toLowerCase();
      const attr = { ...a, buf };
      if (/position|^a?_?pos$|^in_?pos$|^v_?pos$/i.test(name)) d.pos = attr;
      else if (/normal|^a?_?nrm$/i.test(name)) d.nrm = attr;
      else if (/uv|texcoord/i.test(name)) d.uv = attr;
    }
    if (d.pos && d.pos.size >= 3 && count) {
      const cv = this.canvas || null;
      if (!drawsByCanvas.has(cv)) drawsByCanvas.set(cv, new Map());
      const key = `${getBufId(d.pos.bufObj)}:${getBufId(elemObj)}:${indices.length}:${drawOffset}`;
      drawsByCanvas.get(cv).set(key, d);
    }
  }

  function captureIndexed(gl, o, mode, count, type, offset) {
    const s = st(gl);
    const elem = s.vaoElem.get(s.vao);
    if (mode === 4 && count >= 12 && elem && buffers.has(elem)) {
      const b = buffers.get(elem), bpt = BPT[type] || 2;
      if (offset + count * bpt <= b.byteLength) {
        const dv = new DataView(b.buffer, b.byteOffset);
        const idx = new Uint32Array(count);
        let maxIdx = 0;
        for (let i = 0; i < count; i++) {
          const v = bpt === 2 ? dv.getUint16(offset + i * 2, true)
            : bpt === 4 ? dv.getUint32(offset + i * 4, true)
            : dv.getUint8(offset + i);
          idx[i] = v;
          if (v > maxIdx) maxIdx = v;
        }
        snapshot.call(gl, o, mode, maxIdx + 1, idx, elem, offset);
      }
    }
  }

  function captureArrays(gl, o, mode, first, count) {
    if (mode === 4 && count >= 12) {
      const idx = new Uint32Array(count);
      for (let i = 0; i < count; i++) idx[i] = first + i;
      snapshot.call(gl, o, mode, first + count, idx, null, first);
    }
  }

  for (const p of protos) {
    const o = {
      bindBuffer: p.bindBuffer, bufferData: p.bufferData, bufferSubData: p.bufferSubData,
      bindVertexArray: p.bindVertexArray, vertexAttribPointer: p.vertexAttribPointer,
      getAttribLocation: p.getAttribLocation, bindAttribLocation: p.bindAttribLocation,
      getProgramParameter: p.getProgramParameter, getActiveAttrib: p.getActiveAttrib,
      useProgram: p.useProgram, drawElements: p.drawElements, drawArrays: p.drawArrays,
      drawElementsInstanced: p.drawElementsInstanced, drawArraysInstanced: p.drawArraysInstanced,
      texImage2D: p.texImage2D, pixelStorei: p.pixelStorei
    };

    p.bindBuffer = function (t, b) {
      try {
        const s = st(this);
        if (t === 0x8892) s.arr = b;
        if (t === 0x8893) s.vaoElem.set(s.vao, b);
      } catch {}
      return o.bindBuffer.call(this, t, b);
    };
    p.bufferData = function (t, src, u, srcOffset, length) {
      let c = null;
      try { c = copyOf(src, srcOffset, length); } catch {}
      const r = o.bufferData.apply(this, arguments);
      try {
        if (c) {
          const s = st(this);
          const b = t === 0x8892 ? s.arr : t === 0x8893 ? s.vaoElem.get(s.vao) : null;
          if (b) buffers.set(b, c);
        }
      } catch {}
      return r;
    };
    p.bufferSubData = function (t, off, src, srcOffset, length) {
      try {
        const s = st(this);
        const c = copyOf(src, srcOffset, length);
        const b = t === 0x8892 ? s.arr : t === 0x8893 ? s.vaoElem.get(s.vao) : null;
        if (c && b && buffers.has(b) && off + c.length <= buffers.get(b).length) buffers.get(b).set(c, off);
      } catch {}
      return o.bufferSubData.apply(this, arguments);
    };
    if (o.bindVertexArray) {
      p.bindVertexArray = function (v) {
        try { st(this).vao = v || 0; } catch {}
        return o.bindVertexArray.call(this, v);
      };
    }
    p.vertexAttribPointer = function (i, size, type, norm, stride, offset) {
      try {
        const s = st(this);
        vs(s).set(i, { bufObj: s.arr, size, type, norm, stride, offset });
      } catch {}
      return o.vertexAttribPointer.call(this, i, size, type, norm, stride, offset);
    };
    p.getAttribLocation = function (pr, nm) {
      const r = o.getAttribLocation.call(this, pr, nm);
      if (r >= 0) { if (!names.has(pr)) names.set(pr, new Map()); names.get(pr).set(r, String(nm)); }
      return r;
    };
    p.bindAttribLocation = function (pr, idx, nm) {
      if (idx >= 0) { if (!names.has(pr)) names.set(pr, new Map()); names.get(pr).set(idx, String(nm)); }
      return o.bindAttribLocation.call(this, pr, idx, nm);
    };
    p.useProgram = function (pr) {
      try { st(this).prog = pr; } catch {}
      return o.useProgram.call(this, pr);
    };
    p.drawElements = function (mode, count, type, offset) {
      try { captureIndexed(this, o, mode, count, type, offset); } catch {}
      return o.drawElements.call(this, mode, count, type, offset);
    };
    p.drawArrays = function (mode, first, count) {
      try { captureArrays(this, o, mode, first, count); } catch {}
      return o.drawArrays.call(this, mode, first, count);
    };
    if (o.drawElementsInstanced) {
      p.drawElementsInstanced = function (mode, count, type, offset, primcount) {
        try { captureIndexed(this, o, mode, count, type, offset); } catch {}
        return o.drawElementsInstanced.call(this, mode, count, type, offset, primcount);
      };
    }
    if (o.drawArraysInstanced) {
      p.drawArraysInstanced = function (mode, first, count, primcount) {
        try { captureArrays(this, o, mode, first, count); } catch {}
        return o.drawArraysInstanced.call(this, mode, first, count, primcount);
      };
    }
    p.pixelStorei = function (k, v) { if (k === 0x9240) flipY = !!v; return o.pixelStorei.call(this, k, v); };
    p.texImage2D = function (...a) {
      const src = a.find((x) => x && (x instanceof ImageBitmap || x instanceof HTMLImageElement || x instanceof HTMLCanvasElement || x instanceof OffscreenCanvas));
      const r = o.texImage2D.apply(this, a);
      const cv = this.canvas || null;
      if (!texByCanvas.has(cv)) texByCanvas.set(cv, []);
      const tex = texByCanvas.get(cv);
      if (src && tex.length < 8) {
        try {
          const w = src.width || src.videoWidth, h = src.height || src.videoHeight;
          if (w >= 64 && h >= 64) {
            const c = new OffscreenCanvas(w, h), g = c.getContext("2d");
            if (flipY) { g.translate(0, h); g.scale(1, -1); }
            g.drawImage(src, 0, 0, w, h);
            c.convertToBlob({ type: "image/png" }).then((b) => b.arrayBuffer()).then((ab) => {
              tex.push(u8ToB64(new Uint8Array(ab)));
            }).catch(() => {});
          }
        } catch {}
      }
      return r;
    };
  }

  function pickMainCanvas() {
    let bestCv = null, bestScore = -1;
    for (const [cv, map] of drawsByCanvas) {
      if (!map.size) continue;
      const w = cv ? (cv.clientWidth || cv.width || 0) : 0;
      const h = cv ? (cv.clientHeight || cv.height || 0) : 0;
      const area = w * h;
      console.log("[web3d] canvas", w + "x" + h, "draws:", map.size);
      if (area > bestScore) { bestScore = area; bestCv = cv; }
    }
    return bestCv;
  }

  window.__web3dExportGpu = () => {
    const mainCv = pickMainCanvas();
    if (!mainCv && !drawsByCanvas.has(null)) return null;
    const draws = [...(drawsByCanvas.get(mainCv) || new Map()).values()];
    if (!draws.length) return null;

    const tex = texByCanvas.get(mainCv) || [];
    const imgB = tex.length ? Uint8Array.from(atob(tex[0]), (c) => c.charCodeAt(0)) : null;

    const pad = (x) => (x + 3) & ~3;
    const views = [], accessors = [], meshes = [], nodes = [], chunks = [];
    let off = 0;
    const addView = (bytes) => {
      const idx = views.length;
      views.push({ buffer: 0, byteOffset: off, byteLength: bytes.length });
      chunks.push({ off, bytes });
      off += pad(bytes.length);
      return idx;
    };

    draws.forEach((d, mi) => {
      const pos = new Float32Array(d.count * 3);
      const nrm = new Float32Array(d.count * 3);
      const uvs = new Float32Array(d.count * 2);
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < d.count; i++) {
        const p = readAttr(d.pos, i);
        pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2];
        for (let k = 0; k < 3; k++) {
          if (p[k] < min[k]) min[k] = p[k];
          if (p[k] > max[k]) max[k] = p[k];
        }
        const nn = d.nrm ? readAttr(d.nrm, i) : [0, 1, 0];
        nrm[i * 3] = nn[0]; nrm[i * 3 + 1] = nn[1]; nrm[i * 3 + 2] = nn[2];
        const t = d.uv ? readAttr(d.uv, i) : [0, 0];
        uvs[i * 2] = t[0]; uvs[i * 2 + 1] = t[1];
      }
      const pAcc = accessors.length;
      accessors.push({ bufferView: addView(new Uint8Array(pos.buffer)), componentType: 5126, count: d.count, type: "VEC3", min, max });
      const nAcc = accessors.length;
      accessors.push({ bufferView: addView(new Uint8Array(nrm.buffer)), componentType: 5126, count: d.count, type: "VEC3" });
      const uAcc = accessors.length;
      accessors.push({ bufferView: addView(new Uint8Array(uvs.buffer)), componentType: 5126, count: d.count, type: "VEC2" });
      const iAcc = accessors.length;
      accessors.push({ bufferView: addView(new Uint8Array(d.indices.buffer, d.indices.byteOffset, d.indices.byteLength)), componentType: 5125, count: d.indices.length, type: "SCALAR" });

      const prim = { attributes: { POSITION: pAcc, NORMAL: nAcc, TEXCOORD_0: uAcc }, indices: iAcc, mode: 4 };
      if (imgB) prim.material = 0;
      meshes.push({ name: `mesh_${mi}`, primitives: [prim] });
      nodes.push({ name: `mesh_${mi}`, mesh: mi });
    });

    const gltf = {
      asset: { version: "2.0", generator: "web3d-to-glb" },
      scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes,
      buffers: [{ byteLength: off }], bufferViews: views, accessors
    };
    if (imgB) {
      const iv = addView(imgB);
      gltf.buffers[0].byteLength = off;
      gltf.images = [{ bufferView: iv, mimeType: "image/png" }];
      gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
      gltf.textures = [{ source: 0, sampler: 0 }];
      gltf.materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 } }];
    }

    const bin = new Uint8Array(off);
    for (const c of chunks) bin.set(c.bytes, c.off);

    let json = new TextEncoder().encode(JSON.stringify(gltf));
    while (json.length % 4) json = new Uint8Array([...json, 0x20]);
    const total = 12 + 8 + json.length + 8 + bin.length;
    const out = new Uint8Array(total);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, json.length, true); dv.setUint32(16, 0x4e4f534a, true);
    out.set(json, 20);
    const bo = 20 + json.length;
    dv.setUint32(bo, bin.length, true); dv.setUint32(bo + 4, 0x004e4942, true);
    out.set(bin, bo + 8);

    return { b64: u8ToB64(out), draws: draws.length };
  };

  window.addEventListener("message", (e) => {
    if (!e.data || e.data.__mr !== "gpu") return;
    const p = e.ports[0];
    let res = null;
    try { res = window.__web3dExportGpu(); } catch { res = null; }
    p.postMessage({ ok: !!res, b64: res?.b64 || null, draws: res?.draws || 0 });
  });
})();
