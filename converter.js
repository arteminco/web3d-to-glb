import * as THREE from "./lib/build/three.module.js";
import { GLTFLoader } from "./lib/examples/jsm/loaders/GLTFLoader.js";
import { GLTFExporter } from "./lib/examples/jsm/exporters/GLTFExporter.js";
import { DRACOLoader } from "./lib/examples/jsm/loaders/DRACOLoader.js";
import { FBXLoader } from "./lib/examples/jsm/loaders/FBXLoader.js";
import { OBJLoader } from "./lib/examples/jsm/loaders/OBJLoader.js";
import { STLLoader } from "./lib/examples/jsm/loaders/STLLoader.js";
import { MeshoptDecoder } from "./lib/examples/jsm/libs/meshopt_decoder.module.js";

const logEl = document.getElementById("log");
logEl.textContent = "";
const log = (t, cls = "") => {
  const d = document.createElement("div");
  if (cls) d.className = cls;
  d.textContent = t;
  logEl.appendChild(d);
};
window.addEventListener("error", (e) => log("ошибка: " + (e.message || e.error), "err"));
window.addEventListener("unhandledrejection", (e) => log("ошибка: " + (e.reason?.message || e.reason), "err"));

function sniff(u8) {
  if (u8[0] === 0x67 && u8[1] === 0x6c && u8[2] === 0x54 && u8[3] === 0x46) return "glb";
  if (u8[0] === 0x50 && u8[1] === 0x4b) return "zip";
  const head = new TextDecoder().decode(u8.subarray(0, 512));
  if (/Kaydara FBX Binary/.test(head)) return "fbx";
  if (/^\s*; FBX/i.test(head)) return "fbx";
  if (/^\s*\{/.test(head) && /"asset"/.test(head)) return "gltf";
  if (/^\s*(mtllib|o |v )/.test(head)) return "obj";
  if (/^\s*solid /.test(head)) return "stl";
  return null;
}

function parse(kind, buf) {
  const draco = new DRACOLoader().setDecoderPath(chrome.runtime.getURL("lib/draco/"));
  return new Promise((resolve, reject) => {
    if (kind === "glb" || kind === "gltf") {
      const l = new GLTFLoader().setDRACOLoader(draco);
      l.setMeshoptDecoder(MeshoptDecoder);
      l.parse(buf, "", (g) => resolve(g.scene || g.scenes[0]), reject);
    } else if (kind === "fbx") {
      resolve(new FBXLoader().parse(buf, ""));
    } else if (kind === "obj") {
      resolve(new OBJLoader().parse(new TextDecoder().decode(buf)));
    } else if (kind === "stl") {
      const geo = new STLLoader().parse(buf);
      geo.computeVertexNormals();
      resolve(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xcccccc })));
    } else {
      reject(new Error("формат не распознан: " + kind));
    }
  });
}

(async () => {
  const id = new URLSearchParams(location.search).get("id");
  if (!id) return log("нет id задачи", "err");

  const job = (await chrome.storage.local.get(id))[id];
  if (!job) return log("задача не найдена", "err");
  let target;
  if (job.scene) {
    const s = job.scene;
    log(`сцена: мешей ${s.nodes.length}`);
    const toF32 = (a) => a instanceof Float32Array ? a : new Float32Array(Array.isArray(a) ? a : Object.values(a));
    const toU32 = (a) => a instanceof Uint32Array ? a : new Uint32Array(Array.isArray(a) ? a : Object.values(a));
    const root = new THREE.Group();
    const texLoader = new THREE.TextureLoader();
    const texPromises = [];
    s.nodes.forEach((n) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(toF32(n.positions), 3));
      if (n.normals) g.setAttribute("normal", new THREE.BufferAttribute(toF32(n.normals), 3));
      if (n.uvs) g.setAttribute("uv", new THREE.BufferAttribute(toF32(n.uvs), 2));
      g.setIndex(new THREE.BufferAttribute(toU32(n.indices), 1));
      const m = s.materials[n.material] || {};
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(...(m.color || [0.8, 0.8, 0.8])),
        metalness: 0, roughness: 0.85, side: THREE.DoubleSide
      });
      if (m.map != null && s.images[m.map]) {
        texPromises.push(
          texLoader.loadAsync("data:image/png;base64," + s.images[m.map]).then((t) => {
            t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
            mat.map = t;
          }).catch(() => {})
        );
      }
      const mesh = new THREE.Mesh(g, mat);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.fromArray(n.matrix);
      mesh.matrixWorld.copy(mesh.matrix);
      root.add(mesh);
    });
    await Promise.all(texPromises);
    job.name = "scene.glb";
    root.userData = {};
    target = root;
  } else {
    const raw = Uint8Array.from(atob(job.b64), (c) => c.charCodeAt(0));
    const kind = sniff(raw);
    log(`файл: ${(raw.length / 1048576).toFixed(2)} МБ, формат: ${kind || "?"}`);
    if (!kind) return log("не модель", "err");
    if (kind === "zip") return log("это архив — распакуй и брось .glb/.fbx вручную", "err");

    let parsed;
    try {
      parsed = await parse(kind, raw.buffer);
    } catch (e) {
      return log("парсинг упал: " + e.message, "err");
    }

    let meshes = 0, tris = 0;
    parsed.traverse((o) => {
      if (!o.isMesh) return;
      meshes++;
      const g = o.geometry;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    });
    log(`мешей: ${meshes}, треугольников: ${Math.round(tris).toLocaleString()}`);
    if (!meshes) return log("в файле нет геометрии", "err");
    target = parsed;
  }

  log("экспорт…");
  let out;
  try {
    out = await new Promise((res, rej) =>
      new GLTFExporter().parse(target, res, rej, { binary: true, embedImages: true, onlyVisible: false })
    );
  } catch (e) {
    return log("экспорт упал: " + e.message, "err");
  }

  const blob = new Blob([out], { type: "model/gltf-binary" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = (job.name || "model.glb").replace(/\.[^.]+$/, "") + ".glb";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);

  log(`готово: ${(blob.size / 1048576).toFixed(2)} МБ`, "ok");
  const link = document.createElement("a");
  link.href = url;
  link.textContent = "скачать ещё раз";
  link.download = a.download;
  logEl.appendChild(link);

  await chrome.storage.local.remove(id);
})();