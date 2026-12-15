// Dashboard 3D PT ABBA Indonesia: terrain asli Sungai Mak + plot plan v3 + data MB-HB v8 (data/data.json dari tools/export_data.py)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Sky } from 'three/addons/objects/Sky.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (x, d = 1) => (x === null || x === undefined || x === '' || Number.isNaN(+x)) ? '–' : (+x).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
const NC = { cache: 'no-cache' };   // revalidasi tiap muat (304 kalau tidak berubah) supaya model/data baru langsung terpakai
const D = await (await fetch('data/data.json', NC)).json();
const EQ = Object.fromEntries(D.equipment.map((e) => [e.tag, e]));
const AREAS = Object.fromEntries([...D.areas, { ...D.tsf, L: 600, W: 600, ang: 0, gu: 0, gv: 0, z: D.tsf.z_top }].map((a) => [a.id, a]));
const ORDER = ['0', '1', '2', '3', '5', '5b', '6', '7', '9', '9b'];
$('#attr').textContent = 'DEMNAS © BIG · Sentinel-2 cloudless © EOX';   // versi lengkap di catatan panel

// ---------- renderer, scene ----------
const mobile = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: devicePixelRatio < 2, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.85;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
// kabut atmosfer: pandangan mendatar ke cakrawala berkabut penuh, pandangan menukik ke bawah hampir jernih (kabut linear biasa membuat tapak pucat saat zoom out)
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float down = dot(normalize(-mvPosition.xyz), upV);
  vFogDepth = -mvPosition.z * (1.0 - 0.85 * smoothstep(0.12, 0.55, down));
#endif`;
// ---------- atmosfer: langit Preetham, cahaya lingkungan dari langit yang sama, kabut, matahari dengan bayangan ----------
const SUN = new THREE.Vector3(-2500, 3500, 1800).normalize();       // pagi menjelang siang, dari barat daya (elevasi ±50°)
const skyOf = (scale) => { const k = new Sky(); k.scale.setScalar(scale); const u = k.material.uniforms;
  u.turbidity.value = 7; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.006; u.mieDirectionalG.value = 0.82; u.sunPosition.value.copy(SUN); return k; };
scene.add(skyOf(20000));
{ const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); es.add(skyOf(1000)); scene.environment = pm.fromScene(es).texture; scene.environmentIntensity = 0.07; /* radiansi Preetham sangat besar (HDR), jadi intensitas kecil */ pm.dispose(); }
const HAZE = new THREE.Color('#c3d0d8'); scene.fog = new THREE.Fog(HAZE, 4500, 16000);
scene.add(new THREE.HemisphereLight('#dfeaf2', '#4a4030', 0.7));
const sun = new THREE.DirectionalLight('#fff0d8', 3.0); sun.castShadow = true; sun.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
scene.add(sun, sun.target);
const camera = new THREE.PerspectiveCamera(42, 1, 5, 25000);
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, maxPolarAngle: 1.42, minDistance: 25, maxDistance: 5000, zoomToCursor: true, autoRotateSpeed: 0.35 });
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
let dirty = true;
controls.addEventListener('change', () => {
  // geser kamera dibatasi di sekitar tapak supaya tidak keluar dari terrain
  const t = controls.target, L = 3200, x = THREE.MathUtils.clamp(t.x, -L, L), z = THREE.MathUtils.clamp(t.z, -L, L);
  if (x !== t.x || z !== t.z) { camera.position.x += x - t.x; camera.position.z += z - t.z; t.x = x; t.z = z; }
  dirty = true;
});
controls.addEventListener('start', () => { controls.autoRotate = false; tw = null; });

// ---------- terrain dari heightmap Uint16 ----------
const T = D.terrain, n = T.n, size = (n - 1) * T.step, xmin = T.half - size;
const h = new Uint16Array(await (await fetch('data/terrain.bin', NC)).arrayBuffer());
const geo = new THREE.PlaneGeometry(size, size, n - 1, n - 1); geo.rotateX(-Math.PI / 2);
const pos = geo.attributes.position;
for (let i = 0; i < pos.count; i++) pos.setY(i, T.z0 + h[i] * T.dz);
geo.computeVertexNormals();
const tex = await new THREE.TextureLoader().loadAsync('data/terrain.jpg');
tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
const tmat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 });
tmat.onBeforeCompile = (sh) => {        // lereng galian/timbunan >±40° di dalam tapak: muka batu laterit berlapis, supaya tekstur tidak melar
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN; varying float vWY; varying vec3 vWP;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWN = normal; vWY = position.y; vWP = (modelMatrix * vec4(position, 1.0)).xyz;');
  // detail dekat (< ~600 m): noise tanah 2 skala di atas citra Sentinel 10 m supaya tidak tampak buram/kotak saat zoom in
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWN; varying float vWY; varying vec3 vWP;
      float hs(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p) { return 0.5 * vn(p) + 0.3 * vn(p * 2.03 + 7.1) + 0.2 * vn(p * 4.1 + 3.3); }`)
    .replace('#include <map_fragment>', `#include <map_fragment>
      float steep = (1.0 - smoothstep(0.76, 0.9, normalize(vWN).y)) * smoothstep(-0.03, 0.02, diffuseColor.r - diffuseColor.g);
      float band = 0.5 + 0.5 * sin(vWY * 1.3 + 3.0 * sin(vWY * 0.29));
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.17, 0.09, 0.05), vec3(0.27, 0.15, 0.08), band), steep);
      float near = 1.0 - smoothstep(180.0, 650.0, length(vWP - cameraPosition));
      float dn = fbm(vWP.xz * 0.09) * 0.6 + fbm(vWP.xz * 0.7) * 0.4;
      diffuseColor.rgb *= mix(1.0, 0.8 + 0.4 * dn, near);`);
};
const terrain = new THREE.Mesh(geo, tmat); terrain.receiveShadow = terrain.castShadow = true;
terrain.position.set(xmin + size / 2, 0, xmin + size / 2);   // baris 0 = utara (z negatif)
scene.add(terrain);
// cincin luar ±20 km (Terrarium 76 m + Sentinel-2 z12) supaya zoom out tidak memperlihatkan tepi terrain
{
  const R = await (await fetch('data/ring.json', NC)).json(), rh = new Uint16Array(await (await fetch('data/ring.bin', NC)).arrayBuffer());
  const rs = (R.n - 1) * R.step, g = new THREE.PlaneGeometry(rs, rs, R.n - 1, R.n - 1); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, forest = new THREE.Color(R.color);
  for (let i = 0; i < p.count; i++) p.setY(i, R.z0 + rh[i] * R.dz);
  g.computeVertexNormals();
  const rt = await new THREE.TextureLoader().loadAsync('data/ring.jpg'); rt.colorSpace = THREE.SRGBColorSpace; rt.anisotropy = tex.anisotropy;
  scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: rt, roughness: 1, metalness: 0 })));
  // awan kumulus (1.500-2.300 m) jauh dari tapak supaya tidak menutup pandangan, kabut lembah di dataran rendah
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const puff = (w, h, n, grey) => {     // tekstur awan dari tumpukan lingkaran lembut, dasar sedikit kelabu
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d');
    for (let i = 0; i < n; i++) {
      const cx = w * (0.18 + 0.64 * rnd()), cy = h * (0.42 + 0.3 * rnd()) - (cx > w * 0.3 && cx < w * 0.7 ? h * 0.12 * rnd() : 0), r = h * (0.16 + 0.2 * rnd());
      const gr = x.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr; x.fillRect(0, 0, w, h);
    }
    x.globalCompositeOperation = 'source-atop'; const lg = x.createLinearGradient(0, 0, 0, h); lg.addColorStop(0.35, 'rgba(255,255,255,0)'); lg.addColorStop(1, grey); x.fillStyle = lg; x.fillRect(0, 0, w, h);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const cloudTex = [0, 1, 2, 3].map(() => puff(256, 128, 22, 'rgba(150,160,172,.85)')), mistTex = puff(256, 64, 14, 'rgba(210,218,224,.3)');
  const hAt = (x, y) => { const j = Math.round((x + R.half) / R.step), i = Math.round((R.half - y) / R.step); return R.z0 + rh[Math.max(0, Math.min(R.n - 1, i)) * R.n + Math.max(0, Math.min(R.n - 1, j))] * R.dz; };
  for (let k = 0; k < 44; k++) {
    const a = rnd() * Math.PI * 2, d = 6500 + rnd() * 11000, x = -600 + Math.cos(a) * d, y = 250 + Math.sin(a) * d, w = 1400 + rnd() * 1800;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex[k % 4], transparent: true, depthWrite: false, fog: false, opacity: Math.min(0.95, 1.25 - d / 24000) }));
    sp.scale.set(w, w * 0.5, 1); sp.position.set(x, 1500 + rnd() * 800, -y); scene.add(sp);
  }
  for (let k = 0, tries = 0; k < 16 && tries < 400; tries++) {
    const a = rnd() * Math.PI * 2, d = 2600 + rnd() * 9000, x = -600 + Math.cos(a) * d, y = 250 + Math.sin(a) * d, z = hAt(x, y);
    if (z < 5 || z > 420) continue;      // hanya lembah dataran rendah, bukan laut
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: mistTex, transparent: true, depthWrite: false, opacity: 0.45 }));
    sp.scale.set(1600, 300, 1); sp.position.set(x, z + 90, -y); scene.add(sp); k++;
  }
  // rok 40 m di tepi terrain dalam: menutup celah kecil antara terrain DEMNAS dan cincin
  const sk = [], sc = [], col = forest.clone().multiplyScalar(0.8), e = [];
  for (let j = 0; j < n; j++) e.push([0, j]); for (let i = 1; i < n; i++) e.push([i, n - 1]);
  for (let j = n - 2; j >= 0; j--) e.push([n - 1, j]); for (let i = n - 2; i > 0; i--) e.push([i, 0]); e.push([0, 0]);
  for (let k2 = 0; k2 < e.length - 1; k2++) for (const [a2, top] of [[k2, 1], [k2 + 1, 1], [k2, 0], [k2 + 1, 1], [k2 + 1, 0], [k2, 0]]) {
    const [i, j] = e[a2], y = T.z0 + h[i * n + j] * T.dz; sk.push(xmin + j * T.step, top ? y : y - 40, xmin + i * T.step); col.toArray(sc, sc.length);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sk, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  scene.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true })));
}
const heightAt = (x, y) => {            // x timur, y utara (m) -> elevasi terrain, interpolasi bilinear (sama dengan mesh, tanpa tangga 10 m)
  const fj = THREE.MathUtils.clamp((x - xmin) / T.step, 0, n - 1.001), fi = THREE.MathUtils.clamp((-xmin - y) / T.step, 0, n - 1.001), i = fi | 0, j = fj | 0, a = fi - i, b = fj - j;
  const H = (ii, jj) => h[ii * n + jj];
  return T.z0 + T.dz * ((H(i, j) * (1 - b) + H(i, j + 1) * b) * (1 - a) + (H(i + 1, j) * (1 - b) + H(i + 1, j + 1) * b) * a);
};
$('#loading').remove();

// ---------- area: grup yaw + tilt mengikuti bidang platform ----------
const loader = new GLTFLoader().setRequestHeader({ 'Cache-Control': 'no-cache' });
const concrete = new THREE.MeshStandardMaterial({ color: '#cfcbc3', roughness: 0.92 });
const anchors = {};                     // tag/area -> Object3D penanda posisi pin
for (const id of ORDER) {
  const a = AREAS[id];
  const yaw = new THREE.Group(); yaw.position.set(a.cx, a.z ?? heightAt(a.cx, a.cy), -a.cy); yaw.rotation.y = THREE.MathUtils.degToRad(a.ang);
  const tilt = new THREE.Group(); tilt.rotation.z = Math.atan(a.gu || 0); tilt.rotation.x = Math.atan(a.gv || 0);
  yaw.add(tilt); scene.add(yaw); a.node = tilt;
  if (a.bbox) {   // platform beton timbul 1 m di atas tanah, selebar model + 5 m (bbox lokal [u0, u1, v0, v1])
    const [u0, u1, v0, v1] = a.bbox, w = u1 - u0 + 10, d = v1 - v0 + 10;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 10, d), concrete); slab.receiveShadow = slab.castShadow = true; slab.position.set((u0 + u1) / 2, -5.02, -(v0 + v1) / 2); tilt.add(slab);
    yaw.position.y += 1.0;
  }
  const top = new THREE.Object3D(); top.position.set(0, id === '9b' ? 30 : 45, 0); tilt.add(top); anchors['A' + id] = top;
  const tags = a.tags || [], cols = Math.ceil(Math.sqrt(tags.length * (a.L / Math.max(a.W, 1)))) || 1, rows = Math.ceil(tags.length / cols);
  tags.forEach((tag, k) => {            // posisi sementara: grid di dalam area (diganti manifest model nanti)
    const o = new THREE.Object3D();
    o.position.set(((k % cols) + 0.5) / cols * a.L * 0.8 - a.L * 0.4, 10, -(((k / cols | 0) + 0.5) / rows * a.W * 0.8 - a.W * 0.4));
    if (id === '9b') o.position.set(0, 12, 0);
    tilt.add(o); anchors[tag] = o;
  });
  if (id !== '9b') loader.loadAsync(`data/models/area_${id}.glb`).then((g) => { g.scene.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); tilt.add(g.scene); dirty = true; }).catch(() => placeholder(a));
}
// papan nama PT ABBA di gerbang kompleks kantor (lokal Sculta x 123, y -28, menghadap +x = arah datang dari camp)
{
  const img = new Image(); img.src = 'logo-lockup.svg';
  img.onload = () => {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 340; const x = cv.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 1024, 340); x.drawImage(img, 70, 50, 720, 240);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const g = new THREE.Group(), post = new THREE.MeshStandardMaterial({ color: '#30353a', roughness: 0.6 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.66, 8), [post, post, post, post, post, post]); board.position.y = 2.6;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 2.6), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 })); face.rotation.y = Math.PI / 2; face.position.set(0.16, 2.6, 0);
    for (const z of [-3.2, 3.2]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.9, 0.25), post); p.position.set(0, 1.95, z); g.add(p); }
    const back = face.clone(); back.rotation.y = -Math.PI / 2; back.position.x = -0.16;   // dua muka: terbaca dari jalan masuk dan dari dalam kompleks
    g.add(board, face, back); g.traverse((o) => { o.castShadow = o.receiveShadow = true; }); g.position.set(123, 0, 28); AREAS['0'].node.add(g); dirty = true;
  };
}
// ---------- penyambung antar-area dari tabel aliran MB v8: padatan -> conveyor bergaleri di atas trestle, larutan/slurry -> pipa di atas bantalan ----------
// shortcut: jalur garis lurus di denah (tanpa menghindari gedung/jalan), cukup untuk tampilan; ganti dengan rute pipe rack kalau perlu desain
// A* 8 arah di grid G m (x timur, y utara); blocked(x, y) = true -> tidak boleh dilewati. Mengembalikan titik [x, y] dari a ke b.
function route(a, b, blocked, G = 20) {
  const pad = 700, x0 = Math.min(a[0], b[0]) - pad, y0 = Math.min(a[1], b[1]) - pad, nx = Math.ceil((Math.abs(a[0] - b[0]) + 2 * pad) / G), ny = Math.ceil((Math.abs(a[1] - b[1]) + 2 * pad) / G);
  const id = (i, j) => j * nx + i, P = (c) => [x0 + (c % nx) * G, y0 + Math.floor(c / nx) * G], cell = (p) => id(Math.round((p[0] - x0) / G), Math.round((p[1] - y0) / G));
  const s0 = cell(a), g0 = cell(b), H = new Float32Array(nx * ny), bad = new Uint8Array(nx * ny), cost = new Float32Array(nx * ny).fill(Infinity), from = new Int32Array(nx * ny).fill(-1);
  for (let c = 0; c < nx * ny; c++) { const [x, y] = P(c); H[c] = heightAt(x, y); bad[c] = blocked(x, y) && c !== s0 && c !== g0 ? 1 : 0; }
  const heap = [[0, s0]], push = (f, c) => { heap.push([f, c]); let i = heap.length - 1; while (i) { const q = (i - 1) >> 1; if (heap[q][0] <= heap[i][0]) break; [heap[q], heap[i]] = [heap[i], heap[q]]; i = q; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const [gx, gy] = P(g0); cost[s0] = 0;
  while (heap.length) {
    const [, c] = pop(); if (c === g0) break;
    const ci = c % nx, cj = (c / nx) | 0;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const i = ci + di, j = cj + dj; if ((!di && !dj) || i < 0 || j < 0 || i >= nx || j >= ny) continue;
      const n = id(i, j); if (bad[n]) continue;
      const d = G * Math.hypot(di, dj), dz = Math.abs(H[n] - H[c]), w = cost[c] + d + 8 * dz + (dz / d > 0.25 ? 40 * dz : 0);   // lereng > 14° dihindari
      if (w < cost[n]) { cost[n] = w; from[n] = c; const [x, y] = P(n); push(w + Math.hypot(x - gx, y - gy), n); }
    }
  }
  if (from[g0] < 0) { console.warn("route: tidak ada jalur", a, b); return [a, b]; }
  const out = [b]; for (let c = from[g0]; c !== s0 && c >= 0; c = from[c]) out.push(P(c)); out.push(a); return out.reverse();
}
// titik keluar: proyeksi alat ke salah satu tepi area + 25 m (x timur, y utara). Pilih sisi dengan skor terkecil:
// jarak alat ke tepi + 0,25 x jarak titik keluar ke ujung lain; sisi yang jatuh di area tetangga (blk) dilewati.
function exitPt(a, p, q, blk) {
  const r = THREE.MathUtils.degToRad(a.ang), c = Math.cos(r), s = Math.sin(r), dx = p.x - a.cx, dy = -p.z - a.cy, u = dx * c + dy * s, v = -dx * s + dy * c;
  const W = (uu, vv) => [a.cx + uu * c - vv * s, a.cy + uu * s + vv * c];
  const cand = [[1, a.L / 2 - u, W(a.L / 2 + 25, v), W(a.L / 2 + 45, v)], [-1, a.L / 2 + u, W(-a.L / 2 - 25, v), W(-a.L / 2 - 45, v)], [2, a.W / 2 - v, W(u, a.W / 2 + 25), W(u, a.W / 2 + 45)], [-2, a.W / 2 + v, W(u, -a.W / 2 - 25), W(u, -a.W / 2 - 45)]]
    .map(([, d, e, e2]) => ({ e, ok: !blk(...e2), sc: d + 0.25 * Math.hypot(e[0] - q.x, e[1] + q.z) })).sort((x, y) => (y.ok - x.ok) || (x.sc - y.sc));
  return cand[0].e;
}
// tinggi pipe rack di ruas dalam area: minimal h0, naik melewati puncak model yang dilalui (kotak batas tiap mesh, sampel tiap 4 m)
const boxCache = {};
function clearH(id, p, e, h0) {
  const bx = boxCache[id] ??= (() => { const out = []; AREAS[id].node.traverse((m) => { if (m.isMesh) { const b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3()); if (sz.x < 150 && sz.z < 150) out.push(b); } }); return out; })();
  let h = h0; const n = Math.ceil(Math.hypot(e[0] - p.x, e[1] + p.z) / 4);
  for (let t = 0; t <= n; t++) { const x = p.x + (e[0] - p.x) * t / n, z = p.z + (-e[1] - p.z) * t / n; for (const b of bx) if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z) h = Math.max(h, b.max.y + 1.5); }
  return Math.min(h, h0 + 30);
}
function buildLinks() {
  scene.updateMatrixWorld(true);
  const area = (t) => anchors[t]?.userData.area ?? EQ[t]?.area, inRect = (a, x, y) => { const r = THREE.MathUtils.degToRad(a.ang), dx = x - a.cx, dy = y - a.cy;
    return Math.abs(dx * Math.cos(r) + dy * Math.sin(r)) <= a.L / 2 && Math.abs(-dx * Math.sin(r) + dy * Math.cos(r)) <= a.W / 2; };
  const tint = (n) => /PLS/.test(n) ? '#2f6f6a' : /lektrolit/.test(n) ? '#2b5c8f' : /^Asam/.test(n) ? '#b8922a' : /lurry|Cake|Bleed/.test(n) ? '#6b5440' : /Air/.test(n) ? '#5d6a73' : '#2c3a33';
  let nPipe = 0; const bundle = {}, legs = [], sleepers = [], gal = new THREE.MeshStandardMaterial({ color: '#b9bcbc', roughness: 0.6, metalness: 0.3 });
  for (const [id, s] of Object.entries(D.streams)) {
    const A = area(s.src), B = area(s.dst);
    if (!A || !B || A === B || !(s.total > 1)) continue;
    const solid = s.solid / s.total > 0.7, p0 = world(anchors[s.src]), p1 = world(anchors[s.dst]);
    if (solid && B === '9b') continue;          // cake ke TSF diangkut truk lewat jalan angkut, bukan conveyor
    const key = [A, B].sort().join('-'), k = bundle[key] = (bundle[key] ?? -1) + 1, pl = 1.4 + 1.3 * (nPipe++ % 3);   // tiga level bantalan: pipa yang bersilangan lewat atas/bawah, tidak saling tembus
    // jalur denah: A* di grid 20 m, hindari area lain (+20 m), biaya naik-turun besar supaya mengikuti kontur; lalu dihaluskan (Chaikin)
    // di dalam area: lurus dari alat ke tepi terdekat (di atas puncak alat, tidak menembus model); A* hanya di luar semua area
    const blk = (x, y) => ORDER.some((id) => AREAS[id].L && inRect({ ...AREAS[id], L: AREAS[id].L + 40, W: AREAS[id].W + 40 }, x, y));
    const eA = exitPt(AREAS[A], p0, p1, blk), eB = exitPt(AREAS[B], p1, p0, blk);
    let path = route(eA, eB, blk);
    // tarik tali: lompati titik grid selama ruas lurusnya tidak masuk area (hilangkan zig-zag grid 20 m)
    const clear = (p, q) => { const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 8); for (let t = 1; t < n; t++) if (blk(p[0] + (q[0] - p[0]) * t / n, p[1] + (q[1] - p[1]) * t / n)) return false; return true; };
    const pulled = [path[0]]; for (let i = 0; i < path.length - 1;) { let j = path.length - 1; while (j > i + 1 && !clear(path[i], path[j])) j--; pulled.push(path[j]); i = j; }
    path = pulled.flatMap((p, i) => { if (!i) return [p]; const q = pulled[i - 1], n = Math.max(1, Math.round(Math.hypot(p[0] - q[0], p[1] - q[1]) / 20)); return Array.from({ length: n }, (_, t) => [q[0] + (p[0] - q[0]) * (t + 1) / n, q[1] + (p[1] - q[1]) * (t + 1) / n]); });
    for (let it = 0; it < 3; it++) path = [path[0], ...path.slice(0, -1).flatMap((p, i) => { const q = path[i + 1]; return [[0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]], [0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]]]; }), path.at(-1)];
    let pts = [], tot = 0;
    const L2 = path.slice(1).reduce((s2, p, i) => s2 + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);
    for (let i = 0; i < path.length; i++) {
      const [x0, y0] = path[i], [x1, y1] = path[Math.min(i + 1, path.length - 1)], l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l, ny = (x1 - x0) / l, off = (k - 0.5) * 2.4;
      if (i) tot += Math.hypot(x0 - path[i - 1][0], y0 - path[i - 1][1]);
      const x = x0 + nx * off, y = y0 + ny * off, g = heightAt(x, y);
      if (pts.length && Math.hypot(x - pts.at(-1).x, -y - pts.at(-1).z) < 5) continue;
      pts.push(new THREE.Vector3(x, solid ? Math.max(p0.y + (p1.y - p0.y) * tot / L2, g + 3) : g + pl, -y));
    }
    if (pts.length < 2) continue;
    const off = (k - 0.5) * 2.4, sh = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [-(q[1] - p[1]) / l * off, (q[0] - p[0]) / l * off]; };
    const [ax, ay] = sh([p0.x, -p0.z], eA), [bx, by] = sh(eB, [p1.x, -p1.z]);
    // conveyor: lewat puncak alat (titik curah); pipa: riser dari badan alat ke pipe rack 7 m di atas lantai area, lalu ke tepi
    const fA = world(AREAS[A].node).y, fB = world(AREAS[B].node).y, hA = solid ? p0.y - 1.5 : clearH(A, p0, eA, fA + 7) + off * 0.3, hB = solid ? p1.y - 1.5 : clearH(B, p1, eB, fB + 7) + off * 0.3;
    pts = [...(solid ? [] : [new THREE.Vector3(p0.x + ax, fA + 1, p0.z - ay)]), new THREE.Vector3(p0.x + ax, hA, p0.z - ay), new THREE.Vector3(eA[0] + ax, hA, -eA[1] - ay), ...pts,
      new THREE.Vector3(eB[0] + bx, hB, -eB[1] - by), new THREE.Vector3(p1.x + bx, hB, p1.z - by), ...(solid ? [] : [new THREE.Vector3(p1.x + bx, fB + 1, p1.z - by)])];
    const fix = solid ? 2 : 3;
    // haluskan profil luar area (pipa/galeri naik-turun landai di atas trestle); dua titik di tiap ujung (ruas dalam area) tetap
    const lift = solid ? 3 : pl;
    for (let it = 0; it < (solid ? 4 : 10); it++) pts = pts.map((p, i) => i < fix || i > pts.length - 1 - fix ? p : p.clone().setY(Math.max((pts[i - 1].y + p.y + pts[i + 1].y) / 3, heightAt(p.x, -p.z) + lift)));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), segs = Math.max(8, pts.length * 2);
    let mesh;
    if (solid) {   // galeri conveyor tertutup 2,6 x 1,6 m
      const sh = new THREE.Shape([new THREE.Vector2(-0.8, -1.3), new THREE.Vector2(0.8, -1.3), new THREE.Vector2(0.8, 1.3), new THREE.Vector2(-0.8, 1.3)]);
      mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { steps: segs, extrudePath: curve, bevelEnabled: false }), gal);
      for (let i = 2; i < pts.length - 1; i += 3) legs.push([pts[i], pts[i].y - heightAt(pts[i].x, -pts[i].z)]);
    } else {
      const r = THREE.MathUtils.clamp(0.12 + Math.sqrt(s.total) / 110, 0.15, 0.6);
      mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, r, 10), new THREE.MeshStandardMaterial({ color: tint(s.name), roughness: 0.45 }));
      for (let i = 1; i < pts.length; i += 2) sleepers.push([pts[i], pts[i].y - heightAt(pts[i].x, -pts[i].z) - r]);
    }
    mesh.castShadow = mesh.receiveShadow = true; mesh.name = id; scene.add(mesh);
  }
  const inst = (list, geo, mat, fn) => { const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D();
    list.forEach((x, i) => { fn(o, x); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.castShadow = m.receiveShadow = true; scene.add(m); };
  inst(legs, new THREE.BoxGeometry(0.7, 1, 0.7), new THREE.MeshStandardMaterial({ color: '#5a5f63', roughness: 0.6 }), (o, [p, h]) => { o.position.set(p.x, p.y - h / 2 - 0.8, p.z); o.scale.set(1, h, 1); });
  inst(sleepers, new THREE.BoxGeometry(1.2, 1.4, 1.2), new THREE.MeshStandardMaterial({ color: '#8d8a83', roughness: 0.9 }), (o, [p, h]) => { o.position.set(p.x, p.y - h / 2 - 0.3, p.z); o.scale.set(0.35, h + 0.6, 0.35); });
  dirty = true;
}
function placeholder(a) {                // kotak abu-abu sementara selama GLB area belum ada
  const m = new THREE.MeshStandardMaterial({ color: '#9aa19d', roughness: 0.7 });
  for (const tag of a.tags) { const b = new THREE.Mesh(new THREE.BoxGeometry(14, 10, 14), m); b.position.copy(anchors[tag].position).setY(5); a.node.add(b); }
  dirty = true;
}
// ---------- tembok keliling pabrik: beton precast 3 m, mengikuti terrain, di hull semua area + 45 m; gerbang + pos jaga di jalan yang keluar ----------
// ASUMSI keamanan tipikal tambang (pagar perimeter, satu pintu masuk utama dari camp, satu ke jalan angkut TSF). shortcut: TSF tidak dipagari terpisah.
function buildFence() {
  const P = [];
  for (const id of ORDER) { const a = AREAS[id]; if (id === '9b' || !a.L) continue; const r = THREE.MathUtils.degToRad(a.ang), c = Math.cos(r), sn = Math.sin(r);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const du = u * (a.L / 2 + 45), dv = v * (a.W / 2 + 45); P.push([a.cx + du * c - dv * sn, a.cy + du * sn + dv * c]); } }
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);   // hull cembung (monotone chain)
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const p of P) { while (lo.length > 1 && cr(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
  for (const p of [...P].reverse()) { while (up.length > 1 && cr(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); }
  const H = [...lo.slice(0, -1), ...up.slice(0, -1), lo[0]];
  // gerbang = titik potong jalan (pusat area -> luar) dengan pagar
  const C = (id) => id === 'camp' ? [0, 0] : [AREAS[id].cx, AREAS[id].cy], gates = [];
  for (const [p, q, nm] of [['0', 'camp', 'Gerbang utama'], ['9', '9b', 'Gerbang jalan angkut TSF']]) {
    const [a, b] = [C(p), C(q)];
    for (let i = 0; i < H.length - 1; i++) { const c = H[i], d = H[i + 1], den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]); if (!den) continue;
      const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den, u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) gates.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, dir: Math.atan2(d[1] - c[1], d[0] - c[0]), nm }); }
  }
  // tembok beton precast 3 m (panel 3 m, kolom tiap 6 m), menancap 1 m ke tanah supaya tidak ada celah di lereng
  const pan = [], col = [];
  for (let i = 0; i < H.length - 1; i++) {
    const [x0, y0] = H[i], [x1, y1] = H[i + 1], n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 3)), dir = Math.atan2(y1 - y0, x1 - x0);
    for (let k = 0; k < n; k++) {
      const xa = x0 + (x1 - x0) * k / n, ya = y0 + (y1 - y0) * k / n, xb = x0 + (x1 - x0) * (k + 1) / n, yb = y0 + (y1 - y0) * (k + 1) / n, xm = (xa + xb) / 2, ym = (ya + yb) / 2;
      if (gates.some((g) => Math.hypot(g.x - xm, g.y - ym) < 8)) continue;
      const ga = heightAt(xa, ya), gb = heightAt(xb, yb);
      pan.push([xm, Math.min(ga, gb), Math.abs(ga - gb), ym, dir, Math.hypot(xb - xa, yb - ya)]);
      if (k % 2 === 0) col.push([xa, ga, ya, dir]);
    }
  }
  const o = new THREE.Object3D(), wm = new THREE.MeshStandardMaterial({ color: '#cfc9bd', roughness: 0.9 });
  const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.25), wm, pan.length);
  pan.forEach(([x, g, dz, y, d, l], i) => { const h = 4 + dz; o.position.set(x, g - 1 + h / 2, -y); o.rotation.set(0, d, 0); o.scale.set(l + 0.02, h, 1); o.updateMatrix(); pm.setMatrixAt(i, o.matrix); });
  const cm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 4.4, 0.45), new THREE.MeshStandardMaterial({ color: '#b9b2a4', roughness: 0.85 }), col.length);
  col.forEach(([x, g, y, d], i) => { o.position.set(x, g + 1.2, -y); o.rotation.set(0, d, 0); o.scale.set(1, 1, 1); o.updateMatrix(); cm.setMatrixAt(i, o.matrix); });
  for (const m of [pm, cm]) { m.castShadow = m.receiveShadow = true; scene.add(m); }
  // gerbang: pos jaga 4 x 3 m + atap + palang merah-putih + 2 tiang lampu
  const wall = new THREE.MeshStandardMaterial({ color: '#e3e1da', roughness: 0.8 }), roof = new THREE.MeshStandardMaterial({ color: '#33507a', roughness: 0.5, metalness: 0.3 }), red = new THREE.MeshStandardMaterial({ color: '#b8261d' });
  for (const gt of gates) {
    const grp = new THREE.Group(); grp.position.set(gt.x, heightAt(gt.x, gt.y), -gt.y); grp.rotation.y = gt.dir;
    const hut = new THREE.Mesh(new THREE.BoxGeometry(4, 2.8, 3), wall); hut.position.set(9, 1.4, 4);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(5, 0.3, 4), roof); cap.position.set(9, 2.95, 4);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(12, 0.15, 0.15), red); bar.position.set(0, 1.1, 0);
    const pst = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.2, 0.5), roof); pst.position.set(6.6, 0.6, 0);
    const pil = [-8, 8].map((x) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 5, 1.2), wall); m.position.set(x, 2.5, 0); return m; });
    grp.add(hut, cap, bar, pst, ...pil); grp.updateMatrixWorld(true);
    for (const m of [hut, cap, pst, ...pil]) { const w = m.getWorldPosition(new THREE.Vector3()); m.position.y += heightAt(w.x, -w.z) - grp.position.y; }   // pos jaga duduk di tanah, bukan melayang di lereng
    grp.traverse((m) => { m.castShadow = m.receiveShadow = true; }); scene.add(grp);
  }
  dirty = true;
}
buildFence();
fetch('data/models/manifest.json', { cache: 'no-cache' }).then((r) => r.ok ? r.json() : null).then((man) => {
  // manifest (assets/build_manifest.py): areas[id].equipment[] = { tag, pos: [x, y, z_puncak] } lokal Sculta (Z-up) -> glTF (x, z, -y)
  if (!man) return;
  // alat yang dimodelkan di area lain dari seksi MB-nya (mis. PD-401 curing di pad heap 5): anchor pindah ke grup area modelnya
  for (const [aid, m] of Object.entries(man.areas || {})) for (const e of (m.equipment || [])) { const o = anchors[e.tag]; if (!o || !AREAS[aid]?.node) continue;
    AREAS[aid].node.add(o); o.userData.area = aid; o.position.set(e.pos[0], e.pos[2] + 3, -e.pos[1]); }
  const a0 = AREAS['0'], f0 = man.areas?.['0']?.equipment || [];
  a0.fac = f0.map((e) => { const o = new THREE.Object3D(); o.position.set(e.pos[0], e.pos[2] + 3, -e.pos[1]); a0.node.add(o); anchors['F' + e.tag] = o; return e; });
  if (curArea === '0') showArea('0');
  buildLinks();
  dirty = true;
}).catch(() => {});

// ---------- kamera terbang ----------
let tw = null;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function fly(target, dist, polar = 0.9) {
  const dir = camera.position.clone().sub(controls.target).setY(0);
  if (dir.lengthSq() < 1) dir.set(0.6, 0, 1);
  dist *= Math.max(1, 0.75 * innerHeight / innerWidth);   // layar portrait: mundur supaya objek muat lebar
  dir.normalize().multiplyScalar(dist * Math.sin(polar));
  tw = { t0: performance.now(), p0: camera.position.clone(), q0: controls.target.clone(), p1: target.clone().add(dir).add(new THREE.Vector3(0, dist * Math.cos(polar), 0)), q1: target.clone() };
}
const world = (o) => o.getWorldPosition(new THREE.Vector3());

// ---------- pin HTML ----------
const pinBox = $('#pins'); let pins = [];
function setPins(list) {
  pinBox.replaceChildren(); pins = list.map(({ key, html, cls, go, label }) => {
    const b = document.createElement('button'); b.className = 'pin ' + (cls || ''); b.setAttribute('aria-label', label);
    b.innerHTML = `<span class="lbl">${html}</span><span class="stem"></span><span class="dot"></span>`; b.onclick = go; pinBox.append(b);
    return { el: b, obj: anchors[key], w: 0, h: 0, mw: 0 };
  });
  // ukur sekali (lebar penuh dan lebar ringkas = nomor saja), bukan tiap frame
  for (const p of pins) { p.w = p.el.offsetWidth; p.h = p.el.offsetHeight; p.el.classList.add('mini'); p.mw = p.el.offsetWidth; p.el.classList.remove('mini'); }
  dirty = true;
}
const v = new THREE.Vector3();
function updatePins() {
  const w = innerWidth, hh = innerHeight, placed = [];
  const pts = pins.map((p) => { p.obj.getWorldPosition(v).project(camera); return { p, x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * hh, z: v.z }; }).sort((a, b) => a.z - b.z);
  for (const { p, x, y, z } of pts) {
    // label bertumpuk dengan label yang lebih dekat ke kamera: ringkas jadi nomor saja, kalau masih bertumpuk disembunyikan
    const box = (bw) => ({ l: x - bw / 2 - 3, r: x + bw / 2 + 3, t: y - p.h, b: y }), hit = (r) => placed.some((q) => r.l < q.r && r.r > q.l && r.t < q.b && r.b > q.t);
    const on = z < 1 && x > -40 && x < w + 40 && y > 0 && y < hh + 20;
    let r = box(p.w), mini = false;
    if (on && hit(r) && p.mw < p.w) { r = box(p.mw); mini = true; }
    const vis = on && !hit(r);
    p.el.style.visibility = vis ? 'visible' : 'hidden'; p.el.classList.toggle('mini', mini);
    if (vis) { placed.push(r); p.el.style.transform = `translate(${x - (mini ? p.mw : p.w) / 2}px, ${y - p.h + 3}px)`; }
  }
}

// ---------- panel ----------
const sheet = $('#sheet'), body = $('#sheet-body');
const STATES = ['peek', 'half', 'full'];
const setSheet = (s) => { sheet.className = s; };
let y0 = null;
$('#grab').addEventListener('pointerdown', (e) => { y0 = e.clientY; $('#grab').setPointerCapture(e.pointerId); });
$('#grab').addEventListener('pointerup', (e) => {
  const dy = e.clientY - y0, i = STATES.indexOf(sheet.className); y0 = null;
  setSheet(Math.abs(dy) < 6 ? (i === 0 ? 'half' : 'peek') : STATES[Math.max(0, Math.min(2, i + (dy < 0 ? 1 : -1)))]);
});
$('#grab').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const i = STATES.indexOf(sheet.className); setSheet(STATES[(i + 1) % 3]); } });

const kpi = (no) => D.kpi.find((k) => k.no === no)?.value;
const fig = (label, val, unit = '') => `<div class="fig"><b>${val}${unit ? `<small>${unit}</small>` : ''}</b><span>${label}</span></div>`;
const src = (html, label = 'Sumber dan asumsi') => `<details class="src"><summary>${label}</summary><p>${html}</p></details>`;
const sec = (l, r = '') => `<h3 class="sec">${l}<span>${r}</span></h3>`;
const CHEV = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m7.5 4 6 6-6 6"/></svg>';
const crumb = (title, brand = false) => { $('#crumb').className = brand ? 'brand' : ''; $('#crumb').innerHTML = title; };
let level = 'site', curArea = null;
// isi panel masuk bertahap: tiap blok naik 6 px + fade, berurutan 25 ms
const enter = () => { [...body.children].forEach((el, i) => { el.style.setProperty('--d', Math.min(i, 14) * 25 + 'ms'); el.classList.remove('rise'); void el.offsetWidth; el.classList.add('rise'); }); };

function showSite() {
  level = 'site'; curArea = null; $('#back').hidden = true;
  crumb('<img src="logo.svg" alt="" width="30" height="30">PT ABBA Indonesia', true);
  body.innerHTML = `<h2>Pabrik copper cathode Sungai Mak</h2><p class="sub">Heap leach, SX, EW · Bone Bolango, Gorontalo</p>
  <div class="figs">${fig('Produksi katoda', '50.000', 't/thn')}${fig('Recovery Cu', fmt(kpi(1) * 100), '%')}${fig('ROM kering', fmt(kpi(4) / 1e6, 2), 'Mt/thn')}${fig('Umur tambang', fmt(kpi(7)), 'thn')}</div>
  ${sec('Seksi pabrik', ORDER.length + ' seksi')}` + ORDER.map((id) => { const a = AREAS[id];
    return `<button class="row" data-a="${id}"><span class="no">${id}</span><span class="nm">${esc(a.name)}</span><small>${id === '0' ? 'pendukung' : (a.tags || []).length + ' alat'}<br>${fmt(a.zmin ?? a.z_top, 0)} m dpl</small>${CHEV}</button>`; }).join('') +
  src(`Angka dari neraca massa dan neraca panas MB-HB v8, dalam t/jam per jam operasi seksi. ${esc(D.terrain.attribution)}.`);
  body.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => showArea(b.dataset.a)));
  setPins(ORDER.map((id) => ({ key: 'A' + id, label: AREAS[id].name, html: `<span class="no">${id}</span><span class="nm">${esc(AREAS[id].name)}</span>`, go: () => showArea(id) })));
  fly(new THREE.Vector3(-650, 600, -150), 2900, 0.95); controls.autoRotate = true; setSheet('peek'); body.scrollTop = 0; enter();
}

function showArea(id) {
  level = 'area'; curArea = id; controls.autoRotate = false; $('#back').hidden = false;
  const a = AREAS[id];
  crumb(esc(a.name));
  const figs = id === '9b'
    ? fig('Tapak', fmt(a.area_ha, 0), 'ha') + fig('Puncak', fmt(a.z_top, 0), 'm dpl') + fig('Tebal maks', fmt(a.h_max, 0), 'm') + fig('Volume 15 thn', fmt(a.V_m3 / 1e6), 'juta m³')
    : fig('Platform', fmt(a.zmin, 0) + (a.zmax - a.zmin > 1 ? '-' + fmt(a.zmax, 0) : ''), 'm dpl') + fig('Ukuran', `${a.L} × ${a.W}`, 'm') + fig('Galian (cut)', fmt(a.cut_m3 / 1e3, 0), 'ribu m³') + fig('Timbunan (fill)', fmt(a.fill_m3 / 1e3, 0), 'ribu m³');
  body.innerHTML = `<h2>${esc(a.name)}</h2><p class="sub">Seksi ${id} · ${a.tags.length} alat</p><div class="figs">${figs}</div>${sec('Alat', a.tags.length + ' tag')}` +
    a.tags.map((t) => `<button class="row" data-t="${t}"><span class="tg">${t}</span><span class="nm">${esc(EQ[t].name)}</span><small>${fmt(EQ[t].sum_in)} t/jam</small>${CHEV}</button>`).join('') +
    src(id === '9b' ? esc(a.basis) : 'Posisi dan ukuran area dari plot plan v3 (optimasi earthworks di terrain DEMNAS BIG). Model alat dibuat dengan Sculta dari foto referensi; detail bentuk adalah ilustrasi.');
  if (id === '0') {          // fasilitas pendukung: bukan alat proses, tanpa neraca
    const fac = a.fac || [];
    body.innerHTML = `<h2>${esc(a.name)}</h2><p class="sub">Fasilitas pendukung · ${fac.length} bangunan</p><div class="figs">${figs}</div>${sec('Bangunan', fac.length + ' unit')}` +
      fac.map((f, i) => `<button class="row" data-f="${f.tag}"><span class="no">${i + 1}</span><span class="nm">${esc(f.name)}</span><small>${fmt(f.size[0], 0)} × ${fmt(f.size[1], 0)} m</small>${CHEV}</button>`).join('') +
      src('Tata letak dan ukuran fasilitas pendukung adalah asumsi tipikal kompleks tambang terpencil, bukan hasil neraca massa atau Design Basis. Lokasi dipilih dari earthworks terkecil di dekat camp lama.', 'Asumsi');
    const go = (t) => { fly(world(anchors['F' + t]), 110, 0.9); };
    body.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => go(b.dataset.f)));
    setPins(fac.map((f) => ({ key: 'F' + f.tag, cls: 'eq', label: f.name, html: esc(f.name), go: () => go(f.tag) })));
    fly(world(a.node), 420, 0.85); setSheet('half'); body.scrollTop = 0; enter(); return;
  }
  body.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => showEq(b.dataset.t)));
  setPins(a.tags.map((t) => ({ key: t, cls: 'eq', label: `${t} ${EQ[t].name}`, html: t, go: () => showEq(t) })));
  fly(world(a.node), Math.max(a.L, a.W) * 1.25 + 180, 0.85); setSheet('half'); body.scrollTop = 0; enter();
}

function streamRows(ids, dir) {
  return ids.map((s) => { const x = D.streams[s], other = dir === 'in' ? x.src : x.dst, link = EQ[other] ? `<a href="#" data-t="${other}">${other}</a>` : esc(other);
    return `<tr><td><span class="tg">${s}</span> ${esc(x.name)}<br><small>${dir === 'in' ? 'dari' : 'ke'} ${link}</small></td><td>${fmt(x.total)}</td><td>${fmt(x.solid)}</td><td>${fmt(x.water)}</td><td>${fmt(x.cu, 3)}</td><td>${fmt(x.T)}</td></tr>`; }).join('');
}
function pfdSvg(e) {
  const ins = e.ins.map((s) => D.streams[s]), outs = e.outs.map((s) => D.streams[s]), N = Math.max(ins.length, outs.length, 1), H = N * 40 + 16, W = 300, cy = H / 2;
  const box = (x, y, s, anchor) => `<text x="${x}" y="${y}" text-anchor="${anchor}"><tspan font-weight="700" fill="${anchor === 'start' ? '#1E6B3F' : '#b4463a'}">${s.id}</tspan></text><text x="${x}" y="${y + 14}" text-anchor="${anchor}" fill="#4f5d56">${fmt(s.total)} t/jam</text>`;
  let g = `<rect x="${W / 2 - 36}" y="${cy - 24}" width="72" height="48" rx="4" fill="#ffffff" stroke="#10231a" stroke-width="1.5"/><text x="${W / 2}" y="${cy + 4}" text-anchor="middle" font-weight="700">${e.tag}</text>`;
  ins.forEach((s, i) => { const y = 22 + i * 40 + (N - ins.length) * 20; g += box(4, y, s, 'start') + `<path d="M2 ${y + 20} H86 L${W / 2 - 38} ${cy}" fill="none" stroke="#1E6B3F" stroke-width="1.5" marker-end="url(#ai)"/>`; });
  outs.forEach((s, i) => { const y = 22 + i * 40 + (N - outs.length) * 20; g += box(W - 4, y, s, 'end') + `<path d="M${W / 2 + 36} ${cy} L${W - 86} ${y + 20} H${W - 4}" fill="none" stroke="#EF7B6E" stroke-width="1.5" marker-end="url(#ao)"/>`; });
  const mk = (id, c) => `<marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L8 4 L0 8z" fill="${c}"/></marker>`;
  return `<svg class="pfd" viewBox="0 0 ${W} ${H}" role="img" aria-label="Diagram aliran masuk dan keluar ${e.tag}"><defs>${mk('ai', '#1E6B3F')}${mk('ao', '#EF7B6E')}</defs>${g}</svg>`;
}
function heatBars(hh) {
  const ins = [['Σ H aliran masuk', hh.H_in], ['Q reaksi', hh.Q_rx], ['Q pengenceran', hh.Q_dil], ['Q listrik', hh.Q_el], ['Q mekanik', hh.Q_mech]];
  const outs = [['Σ H aliran keluar', hh.H_out], ['Q laten (penguapan)', hh.Q_lat], ['Q lingkungan / selisih', hh.Q_env]];
  const mx = Math.max(...[...ins, ...outs].map(([, x]) => Math.abs(x || 0)), 1);
  const row = ([k, x], out) => `<div class="r${!x ? ' zero' : x < 0 ? ' neg' : out ? ' out' : ''}"><span>${k}</span><i style="width:${(Math.abs(x || 0) / mx * 100).toFixed(1)}%"></i><b>${fmt(x)}</b></div>`;
  return `<div class="hb"><h3 class="h">Masuk <span>MJ/jam</span></h3>${ins.map((r) => row(r, false)).join('')}<h3 class="h">Keluar <span>MJ/jam</span></h3>${outs.map((r) => row(r, true)).join('')}</div>`;
}
function tabHtml(e, tab) {
  const hh = e.heat;
  if (tab === 'ringkas') return `<div class="figs">${fig('Σ masuk', fmt(e.sum_in), 't/jam')}${fig('Σ keluar', fmt(e.sum_out), 't/jam')}${fig('Cu masuk', fmt(e.cu_in, 3), 't/jam')}${fig('Cu keluar', fmt(e.cu_out, 3), 't/jam')}${fig('T keluar', hh ? fmt(hh.T_out) : '–', hh ? '°C' : '')}${fig('Aliran', e.ins.length + ' → ' + e.outs.length, 'masuk → keluar')}</div>${e.note ? `<div class="memo"><span>Catatan neraca</span>${esc(e.note)}</div>` : ''}`;
  if (tab === 'stream') {
    const card = (id, dir) => { const x = D.streams[id], o = dir === 'in' ? x.src : x.dst, link = EQ[o] ? `<a href="#" data-t="${o}">${o}</a>` : esc(o);
      return `<li class="${dir}"><b>${id}</b><span class="nm">${esc(x.name)}<small>${dir === 'in' ? 'dari' : 'ke'} ${link}</small></span><span class="v">${fmt(x.total)}<small>t/jam · ${fmt(x.T)} °C</small></span></li>`; };
    return pfdSvg(e) + `<ul class="streams">${e.ins.map((id) => card(id, 'in')).join('')}${e.outs.map((id) => card(id, 'out')).join('')}</ul>` + src('Nomor aliran sama dengan PFD dan tabel aliran MB v8. Hijau = masuk, merah = keluar.');
  }
  if (tab === 'massa') return `<table><thead><tr><th>Aliran</th><th>Total</th><th>Padatan</th><th>Air</th><th>Cu</th><th>T °C</th></tr></thead>
    <tbody><tr class="g"><td colspan="6">Masuk</td></tr>${streamRows(e.ins, 'in')}<tr class="g"><td colspan="6">Keluar</td></tr>${streamRows(e.outs, 'out')}</tbody></table>
    ${src(`Satuan t/jam per jam operasi seksi (${esc(e.basis)}). Cu dalam t/jam, T dalam °C.`)}`;
  if (!hh) return '<div class="empty">Neraca panas alat ini tidak tersedia.</div>';
  return `<div class="chips"><span>${hh.cls === 3 ? 'Alat terbuka' : 'Alat tertutup'}</span><span>Q lingkungan ${fmt(hh.Q_env_kW)} kW</span></div>` + heatBars(hh) +
    src(`${hh.cls === 3 ? 'Alat terbuka: T keluar ditetapkan, selisih = panas yang dipertukarkan dengan lingkungan.' : 'Alat tertutup: T keluar dihitung dari neraca adiabatik, selisih ≈ 0.'} Σ H = panas sensibel aliran relatif 25 °C. Panas reaksi, pengenceran, listrik dan mekanik ditulis terpisah.`);
}
function showEq(tag, tab = 'ringkas') {
  const e = EQ[tag]; if (curArea !== e.area) showArea(e.area);
  level = 'eq'; $('#back').hidden = false;
  crumb(`<span class="tg">${tag}</span> ${esc(e.name)}`);
  const tabs = [['ringkas', 'Ringkas'], ['stream', 'Stream'], ['massa', 'Massa'], ['panas', 'Panas']];
  body.innerHTML = `<h2><span class="tg">${tag}</span> ${esc(e.name)}</h2><p class="sub">Seksi ${esc(e.section)}${e.status === 'OK' ? '' : ' · <span class="bad">neraca massa belum seimbang</span>'}</p>
    <div class="tabs" role="tablist" style="--i:${tabs.findIndex(([k]) => k === tab)}"><span class="ind"></span>${tabs.map(([k, l]) => `<button class="tab" role="tab" aria-selected="${k === tab}" data-k="${k}">${l}</button>`).join('')}</div><div id="tabc" role="tabpanel">${tabHtml(e, tab)}</div>`;
  // ganti tab di tempat (indikator meluncur, isi masuk pelan), bukan render ulang seluruh panel
  const wire = (k) => body.querySelectorAll('#tabc a[data-t]').forEach((a) => (a.onclick = (ev) => { ev.preventDefault(); showEq(a.dataset.t, k); }));
  body.querySelectorAll('.tab').forEach((b, i) => (b.onclick = () => {
    const k = b.dataset.k; body.querySelector('.tabs').style.setProperty('--i', i);
    body.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', t === b));
    const c = $('#tabc'); c.innerHTML = tabHtml(e, k); c.classList.remove('in'); void c.offsetWidth; c.classList.add('in'); wire(k);
  }));
  wire(tab); enter();
  if (tab === 'ringkas') { fly(world(anchors[tag]), e.area === '5' ? 700 : e.area === '9b' ? 1400 : 160, 0.95); setSheet('half'); body.scrollTop = 0; }
}
$('#home').onclick = () => showSite();
$('#back').onclick = () => (level === 'eq' ? showArea(curArea) : showSite());

// ---------- loop: render hanya saat ada perubahan (hemat baterai HP) ----------
// kotak bayangan matahari mengikuti titik pandang: rapat saat zoom in (tajam), lebar saat zoom out
function aimSun() {
  const r = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.75, 120, 2200), c = sun.shadow.camera;
  c.left = c.bottom = -r; c.right = c.top = r; c.near = 10; c.far = 9000; c.updateProjectionMatrix();
  sun.shadow.normalBias = 2.5 * r / sun.shadow.mapSize.x; sun.shadow.bias = -0.0004;
  sun.target.position.copy(controls.target); sun.position.copy(controls.target).addScaledVector(SUN, 4000);
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight;
  // HP: geser titik tengah render ke atas setinggi separuh panel peek supaya objek tidak tertutup panel
  const s = innerWidth < 900 ? 150 : 0;
  if (s) camera.setViewOffset(innerWidth, innerHeight + s, 0, s, innerWidth, innerHeight); else camera.clearViewOffset();
  camera.updateProjectionMatrix(); dirty = true;
}
addEventListener('resize', resize); resize();
camera.position.set(2600, 3800, 3600); controls.target.set(300, 500, -200);
showSite();
renderer.setAnimationLoop((t) => {
  if (tw) {
    const k = Math.min(1, (t - tw.t0) / 1400), s = ease(k);
    camera.position.lerpVectors(tw.p0, tw.p1, s); controls.target.lerpVectors(tw.q0, tw.q1, s); dirty = true;
    if (k >= 1) tw = null;
  }
  controls.update();
  if (dirty) { aimSun(); renderer.render(scene, camera); updatePins(); dirty = false; }
});
