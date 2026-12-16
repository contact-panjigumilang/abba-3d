// Dashboard 3D PT ABBA Indonesia: terrain asli Sungai Mak + plot plan v3 + data MB-HB v8 (data/data.json dari tools/export_data.py)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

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
// butiran permukaan: value noise 3D di koordinat dunia (tanpa UV, jadi tidak ada sambungan seperti triplanar),
// kuat di material kasar (beton, tanah, aspal), hilang di logam licin. Dua oktaf: 1,1 m dan 0,27 m.
function grain(m) {
  if (!m || !m.isMeshStandardMaterial || m.transparent || m.userData.grain) return; m.userData.grain = 1;
  const soil = m.userData.soil ? new THREE.Color('#9b7a58') : null;
  m.customProgramCacheKey = () => soil ? 'grain-soil' : 'grain';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGP;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 gp4 = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        gp4 = instanceMatrix * gp4;
      #endif
      vGP = (modelMatrix * gp4).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vGP;
      float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float vn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      float gn = vn(vGP * 0.9) * 0.6 + vn(vGP * 3.7) * 0.4 - 0.5;
      diffuseColor.rgb *= 1.0 + gn * 0.3 * roughness * (1.0 - metalness);`);
    if (soil) sh.vertexShader = sh.vertexShader.replace('varying vec3 vGP;', 'varying vec3 vGP;\nattribute float cut;\nvarying float vCut;').replace('vGP = (modelMatrix * gp4).xyz;', 'vGP = (modelMatrix * gp4).xyz; vCut = cut;');
    if (soil) sh.fragmentShader = sh.fragmentShader.replace('varying vec3 vGP;', 'varying vec3 vGP;\nvarying float vCut;').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      float st = vCut * max(0.8, smoothstep(0.9, 0.7, inverseTransformDirection(normal, viewMatrix).y));   // lahan dirata/digali: tanah urug seragam, lereng curam penuh
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${soil.r.toFixed(4)}, ${soil.g.toFixed(4)}, ${soil.b.toFixed(4)}) * (0.9 + 0.5 * gn), st);`);
  };
  m.needsUpdate = true;
}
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
geo.setAttribute('cut', new THREE.BufferAttribute(new Uint8Array(await (await fetch('data/terrain_cut.bin', NC)).arrayBuffer()), 1, true));   // 1 = lahan digali/ditimbun
const tex = await new THREE.TextureLoader().loadAsync('data/terrain.jpg');
tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
const tmat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 }); tmat.userData.soil = 1;   // lereng curam (galian/timbunan) = tanah, bukan foto satelit yang tertarik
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
  if (id !== '9b') loader.loadAsync(`data/models/area_${id}.glb`).then((g) => { g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; [o.material].flat().forEach(grain); } }); tilt.add(g.scene); dirty = true; }).catch(() => placeholder(a));
}
// papan nama PT ABBA di gerbang kompleks kantor (lokal Sculta x 123, y -28, menghadap +x = arah datang dari camp)
{
  const img = new Image(); img.src = 'logo-lockup.svg';
  img.onload = () => {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 340; const x = cv.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 1024, 340); const h = 280, w = h * img.naturalWidth / img.naturalHeight; x.drawImage(img, (1024 - w) / 2, 30, w, h);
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
  let nPipe = 0; const bundle = {}, bars = [], sleepers = [], posts = [], S = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
  const cv = { steel: S('#7f868c', 0.55, 0.5), grate: S('#4f5459', 0.8, 0.3), belt: S('#1f2124', 0.9), ore: S('#7b5b3f', 1), hood: S('#d3d6d8', 0.45, 0.4) };
  // pipa antar-area mengikuti jaringan jalan (koridor pipa di satu sisi jalan, di atas bantalan beton tiap ~10 m), bukan rute sendiri-sendiri
  const R2 = [...(D.roads || [])], RG = {}, link = (r, i) => { (RG[r.a] ??= []).push([r.b, i, 1]); (RG[r.b] ??= []).push([r.a, i, -1]); }; R2.forEach(link);
  // koridor pipa langsung antar dua area (tanpa jalan), dari tepi ke tepi; ditolak kalau garis lurusnya menembus platform lain
  const edgeOf = (id2, tx, ty, m) => { const a = AREAS[id2], r = THREE.MathUtils.degToRad(a.ang), c = Math.cos(r), sn = Math.sin(r), dx = tx - a.cx, dy = ty - a.cy, u = dx * c + dy * sn, v = -dx * sn + dy * c;
    const t = Math.min((a.L / 2 + m) / Math.abs(u || 1e-9), (a.W / 2 + m) / Math.abs(v || 1e-9)); return [a.cx + u * t * c - v * t * sn, a.cy + u * t * sn + v * t * c]; };
  const direct = (A, B) => { const a = AREAS[A], b = AREAS[B]; if (!a?.L || !b?.L) return null;
    const near = (o, x, y, m) => { const r = THREE.MathUtils.degToRad(o.ang), c = Math.cos(r), sn = Math.sin(r), dx = x - o.cx, dy = y - o.cy;   // titik terdekat di tepi area o (+m, 20 m dari sudut) dari (x, y)
      const hu = o.L / 2 + m, hv = o.W / 2 + m, u = dx * c + dy * sn, v = -dx * sn + dy * c, cu = THREE.MathUtils.clamp(u, -hu, hu), cv = THREE.MathUtils.clamp(v, -hv, hv);
      const [eu, ev] = Math.abs(v) > hv ? [THREE.MathUtils.clamp(cu, -hu + 20, hu - 20), cv] : [cu, THREE.MathUtils.clamp(cv, -hv + 20, hv - 20)]; return [o.cx + eu * c - ev * sn, o.cy + eu * sn + ev * c]; };
    let p, q; if (b.L > a.L) { q = near(b, a.cx, a.cy, 8); p = edgeOf(A, ...q, 8); } else if (a.L > b.L) { p = near(a, b.cx, b.cy, 8); q = edgeOf(B, ...p, 8); } else { p = edgeOf(A, b.cx, b.cy, 8); q = edgeOf(B, a.cx, a.cy, 8); }   // area besar (heap): ke titik terdekat di tepinya
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(2, Math.ceil(L / 5)), pts = [];
    for (let k = 0; k <= n; k++) { const x = p[0] + (q[0] - p[0]) * k / n, y = p[1] + (q[1] - p[1]) * k / n;
      if (Object.entries(AREAS).some(([id3, c]) => id3 !== A && id3 !== B && c.L && inRect({ ...c, L: c.L + 20, W: c.W + 20 }, x, y))) return null; pts.push([x, y, heightAt(x, y)]); }
    return { a: A, b: B, w: 0, L, pts }; };
  const roadPath = (a, b) => { const dist = { [a]: 0 }, prev = {}, Q = new Set(Object.keys(RG));
    for (;;) { let u = null; for (const q of Q) if (dist[q] !== undefined && (u === null || dist[q] < dist[u])) u = q; if (u === null || u === b) break; Q.delete(u);
      for (const [v, i, dir] of RG[u]) { const nd = dist[u] + R2[i].L; if (nd < (dist[v] ?? Infinity)) { dist[v] = nd; prev[v] = [u, i, dir]; } } }
    if (!prev[b]) return null; const out = []; for (let v = b; v !== a; v = prev[v][0]) out.unshift([prev[v][1], prev[v][2]]); return out; };
  const ids = Object.keys(AREAS).filter((k) => k !== '9b' && AREAS[k].L);   // jaringan koridor pipa: semua pasangan area bertetangga (<= 400 m) yang garis lurusnya bebas
  ids.forEach((A, i) => ids.slice(i + 1).forEach((B) => { const dc = direct(A, B); if (dc && dc.L < 400) { R2.push(dc); link(dc, R2.length - 1); } }));
  const slots = {}, pipes = [];
  for (const [id, s] of Object.entries(D.streams)) {
    const A = area(s.src), B = area(s.dst);
    if (!A || !B || A === B || !(s.total > 1) || s.solid / s.total > 0.7) continue;
    const rp = roadPath(A, B);
    if (!rp) { console.warn('pipa tanpa jalan', id, A, B); continue; }
    pipes.push([id, s, A, B, rp.map(([i, dir]) => [i, dir, slots[i] = (slots[i] ?? -1) + 1])]);
  }
  const crest = (id2, p, e) => { for (let k = 0; k <= 60; k++) { const x = e.x + (p.x - e.x) * k / 60, z = e.z + (p.z - e.z) * k / 60; if (inRect({ ...AREAS[id2], L: AREAS[id2].L - 8, W: AREAS[id2].W - 8 }, x, -z)) return new THREE.Vector3(x, 0, z); } return p.clone(); };   // bibir kolam (4 m di dalam tepi)
  const side = (r, k) => r.w / 2 + 2.5 + k * 1.0;   // jarak sumbu pipa ke-k dari sumbu jalan
  const nrm = (P, j) => { const [xa, ya] = P[Math.max(0, j - 1)], [xb, yb] = P[Math.min(P.length - 1, j + 1)], l = Math.hypot(xb - xa, yb - ya) || 1; return [-(yb - ya) / l, (xb - xa) / l]; };   // normal kiri arah maju
  // lintasan offset di sisi dalam tikungan tajam (switchback) memotong dirinya sendiri: loop dibuang, lajur memotong di titik silang
  const unloop = (L) => { const X = (a, b, c, e) => { const d = (b.x - a.x) * (e.z - c.z) - (b.z - a.z) * (e.x - c.x); if (Math.abs(d) < 1e-9) return null;
      const t = ((c.x - a.x) * (e.z - c.z) - (c.z - a.z) * (e.x - c.x)) / d, u = ((c.x - a.x) * (b.z - a.z) - (c.z - a.z) * (b.x - a.x)) / d; return t > 0 && t < 1 && u > 0 && u < 1 ? a.clone().lerp(b, t) : null; };
    for (let i = 0; i < L.length - 3; i++) for (let j = Math.min(L.length - 2, i + 80); j > i + 1; j--) { const q = X(L[i], L[i + 1], L[j], L[j + 1]); if (q) { q.j = L[i].j; L.splice(i + 1, j - i, q); break; } }
    return L; };
  // jembatan pipa: lajur yang melintas di atas badan jalan (jalan lain, atau kaki switchback yang berdekatan) dinaikkan 6 m di atas jalan
  const RH = new Map(); D.roads.forEach((r, i) => r.pts.forEach(([x, y, z], rj) => { const k = Math.round(x / 20) + ',' + Math.round(y / 20); (RH.get(k) || RH.set(k, []).get(k)).push([x, y, z, r.w, i, rj]); }));
  const roadZ = (x, y, skip, j) => {   // skip: jalan milik lajur ini, diabaikan hanya di sekitar indeks j (kaki switchback lain tetap dihitung)
    let z = null; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [px, py, pz, w, ri, rj] of RH.get((Math.round(x / 20) + a) + ',' + (Math.round(y / 20) + b)) || []) if (!(ri === skip && Math.abs(rj - j) < 8) && Math.hypot(px - x, py - y) < w / 2 + 4) z = Math.max(z ?? pz, pz); return z; };
  const bridge = (L, skip = -1, tops = null) => { if (tops) { L.forEach((p) => { const t = tops[p.j]; if (!t) return; p.y = Math.max(p.y, t.top); if (t.end) { const g = heightAt(p.x, -p.z); posts.push([new THREE.Vector3(p.x, (p.y + g) / 2 - 0.3, p.z), p.y - g - 0.3]); } }); return L; }
    const on = L.map((p) => roadZ(p.x, -p.z, skip, p.j)), m = on.map((z, j) => on[j] !== null || on[j - 1] != null || on[j + 1] != null);
    for (let j = 0; j < L.length; ) { if (!m[j]) { j++; continue; } let e = j; while (e + 1 < L.length && m[e + 1]) e++;
      const top = Math.max(...on.slice(j, e + 1).filter((z) => z !== null)) + 6.5;
      for (let q = j; q <= e; q++) L[q].y = Math.max(L[q].y, top);
      for (const q of [j, e]) posts.push([new THREE.Vector3(L[q].x, (L[q].y + heightAt(L[q].x, -L[q].z)) / 2 - 0.3, L[q].z), L[q].y - heightAt(L[q].x, -L[q].z) - 0.3]);
      j = e + 1; }
    return L; };
  // jembatan per bundel: satu keputusan per titik jalan j untuk semua lajur (diuji di lajur terdalam, tengah, terluar), jadi bundel naik-turun bersama
  const TOPS = {}, topsOf = (i) => TOPS[i] ??= (() => { const r = R2[i], P = r.pts, raw = P.map(([x, y], j) => { const [nx, ny] = nrm(P, j); let z = null;
      for (const k of [0, slots[i] / 2, slots[i]]) { const q = roadZ(x + nx * side(r, k), y + ny * side(r, k), i, j); if (q !== null) z = Math.max(z ?? q, q); } return z; });
    const t = P.map(() => null); for (let j = 0; j < P.length; ) { if (raw[j] === null) { j++; continue; } let e = j; while (e + 1 < P.length && raw[e + 1] !== null) e++;
      const a0 = Math.max(0, j - 1), a1 = Math.min(P.length - 1, e + 1), top = Math.max(...raw.slice(j, e + 1)) + 6.5; for (let q = a0; q <= a1; q++) t[q] = { top, end: q === a0 || q === a1 }; j = e + 1; }
    return t; })();
  const BH = {}, bundleH = (i, j) => { const k = i + ':' + j; if (BH[k] !== undefined) return BH[k]; const r = R2[i], [x, y, z] = r.pts[j], [nx, ny] = nrm(r.pts, j);
    let hb = z; for (let q = -0.6; q <= slots[i] + 0.6; q += 0.5) hb = Math.max(hb, heightAt(x + nx * side(r, q), y + ny * side(r, q))); return (BH[k] = hb); };   // bundel rata melintang
  // pipa di dalam platform berbelok siku mengikuti sumbu platform (bukan diagonal): titik belok = (u tepi, v alat)
  const corner = (id2, p, e) => { const a = AREAS[id2], r = THREE.MathUtils.degToRad(a.ang), c = Math.cos(r), sn = Math.sin(r), L = (q) => { const dx = q.x - a.cx, dy = -q.z - a.cy; return [dx * c + dy * sn, -dx * sn + dy * c]; };
    const [, vp] = L(p), [ue] = L(e); return new THREE.Vector3(a.cx + ue * c - vp * sn, 0, -(a.cy + ue * sn + vp * c)); };
  // titik di keliling tapak (tepi + 4 m + 1 m per slot) dari P ke Q lewat arah terpendek
  const perim = (id2, P, Q, k) => { const a = AREAS[id2], r = THREE.MathUtils.degToRad(a.ang), c = Math.cos(r), sn = Math.sin(r), hu = a.L / 2 + 4 + k, hv = a.W / 2 + 4 + k, per = 4 * (hu + hv);
    const lo = (p) => { const dx = p.x - a.cx, dy = -p.z - a.cy; return [dx * c + dy * sn, -dx * sn + dy * c]; }, gl = (u, v) => [a.cx + u * c - v * sn, a.cy + u * sn + v * c];
    const tOf = ([u, v]) => { const fu = Math.abs(u) / hu, fv = Math.abs(v) / hv; if (fu >= fv) { const vv = THREE.MathUtils.clamp(v, -hv, hv); return u > 0 ? hv + vv : 2 * hv + 2 * hu + hv - vv; } const uu = THREE.MathUtils.clamp(u, -hu, hu); return v > 0 ? 2 * hv + hu - uu : 4 * hv + 3 * hu + uu; };
    const at = (t) => { t = ((t % per) + per) % per; if (t < 2 * hv) return [hu, t - hv]; t -= 2 * hv; if (t < 2 * hu) return [hu - t, hv]; t -= 2 * hu; if (t < 2 * hv) return [-hu, hv - t]; t -= 2 * hv; return [-hu + t, -hv]; };
    let t0 = tOf(lo(P)), t1 = tOf(lo(Q)), dt = ((t1 - t0) % per + per) % per; if (dt > per / 2) dt -= per;
    const out = []; for (let i = 0, n = Math.max(2, Math.ceil(Math.abs(dt) / 6)); i <= n; i++) { const [x, y] = gl(...at(t0 + dt * i / n)); out.push(new THREE.Vector3(x, heightAt(x, y) + 0.95, -y)); if (i % 2) sleepers.push([new THREE.Vector3(x, heightAt(x, y) + 0.25, -y), Math.atan2(...gl(...at(t0 + dt * i / n + 1)).map((v, q) => v - [x, y][q]).reverse()) + Math.PI / 2, 1.6]); }
    return out; };
  for (const [id, s, A, B, seq] of pipes) {
    const p0 = world(anchors[s.src]), p1 = world(anchors[s.dst]), V3 = (x, y, z) => new THREE.Vector3(x, y, z), pts = [];
    const fl = (id2) => world(AREAS[id2].node).y, rd = (i, dir, k) => { const r = R2[i], o = side(r, k);
      const L = bridge(unloop(r.pts.map(([x, y], j) => { const [nx, ny] = nrm(r.pts, j); return Object.assign(V3(x + nx * o, bundleH(i, j) + 0.95, -(y + ny * o)), { j }); })), i, topsOf(i));
      return dir > 0 ? L : L.reverse(); };
    const legsR = seq.map(([i, dir, k]) => rd(i, dir, k));
    legsR.forEach((L) => { for (let j = 1; j < L.length - 1; j += 2) if (L[j].y - heightAt(L[j].x, -L[j].z) < 3) sleepers.push([new THREE.Vector3(L[j].x, L[j].y - 0.7, L[j].z), Math.atan2(L[j + 1].x - L[j - 1].x, L[j + 1].z - L[j - 1].z), 1.2]); });
    // dari alat: riser ke rak di atas lantai area, lalu ke titik awal koridor di tepi platform
    const e0 = legsR[0][0];
    if (A === '5b') { const q = crest(A, p0, e0); pts.push(V3(q.x, fl(A) + 0.3, q.z), V3(q.x, Math.max(e0.y, fl(A) + 2), q.z)); }   // kolam: hisap pompa di tepi
    else if (A === '5') pts.push(V3(p0.x, heightAt(p0.x, -p0.z) + 1, p0.z), ...perim(A, p0, e0, 0));   // heap: menyusur tanggul pad, tidak melintas di atas tumpukan
    else { const c = corner(A, p0, e0), hA = Math.max(clearH(A, p0, [c.x, -c.z], fl(A) + 7), clearH(A, c, [e0.x, -e0.z], fl(A) + 7)); pts.push(V3(p0.x, fl(A) + 1, p0.z), V3(p0.x, hA, p0.z), V3(c.x, hA, c.z), V3(e0.x, hA, e0.z)); }
    legsR.forEach((L, j) => {
      if (j) pts.push(...bridge(perim(R2[seq[j][0]][seq[j][1] > 0 ? 'a' : 'b'], pts.at(-1), L[0], seq[j][2])));   // platform antara: menyusur tepi platform, tidak menyeberangi gedung
      pts.push(...L.filter((p, k) => k % 2 === 0 || k === L.length - 1));
    });
    const e1 = pts.at(-1);
    if (B === '5b') { const q = crest(B, p1, e1); pts.push(V3(q.x, Math.max(e1.y, fl(B) + 2), q.z), V3(q.x, fl(B) + 0.3, q.z)); }   // kolam: pipa berakhir di tepi, mencurah ke kolam
    else if (B === '5') pts.push(...perim(B, e1, p1, 0), V3(p1.x, heightAt(p1.x, -p1.z) + 1, p1.z));
    else { const c = corner(B, p1, e1), hB = Math.max(clearH(B, p1, [c.x, -c.z], fl(B) + 7), clearH(B, c, [e1.x, -e1.z], fl(B) + 7)); pts.push(V3(e1.x, hB, e1.z), V3(c.x, hB, c.z), V3(p1.x, hB, p1.z), V3(p1.x, fl(B) + 1, p1.z)); }
    const r = THREE.MathUtils.clamp(0.12 + Math.sqrt(s.total) / 110, 0.15, 0.45);
    // ruas lurus panjang dipecah tiap 5 m supaya kurva tidak melengkung/melayang di antara titik yang berjauhan
    const dense = pts.flatMap((p, i) => { if (!i) return [p]; const q = pts[i - 1], n = Math.ceil(p.distanceTo(q) / 5); return Array.from({ length: n }, (_, t) => q.clone().lerp(p, (t + 1) / n)); });
    pts.length = 0; pts.push(...dense);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.1), pts.length * 3, r, 10), new THREE.MeshStandardMaterial({ color: tint(s.name), roughness: 0.45 }));
    mesh.castShadow = mesh.receiveShadow = true; mesh.name = id; scene.add(mesh);
  }
  for (const [id, s] of Object.entries(D.streams)) {
    const A = area(s.src), B = area(s.dst);
    if (!A || !B || A === B || !(s.total > 1)) continue;
    const solid = s.solid / s.total > 0.7, p0 = world(anchors[s.src]), p1 = world(anchors[s.dst]);
    if (!solid || B === '9b') continue;          // pipa sudah di atas; cake ke TSF diangkut truk lewat jalan angkut, bukan conveyor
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
    // conveyor: ruas di dalam area sudah ada di model GLB area (conveyor sampai tepi platform), jadi galeri antar-area mulai/berakhir di tepi
    pts = [...(solid ? [] : [new THREE.Vector3(p0.x + ax, fA + 1, p0.z - ay), new THREE.Vector3(p0.x + ax, hA, p0.z - ay)]), new THREE.Vector3(eA[0] + ax, hA, -eA[1] - ay), ...pts,
      new THREE.Vector3(eB[0] + bx, hB, -eB[1] - by), ...(solid ? [] : [new THREE.Vector3(p1.x + bx, hB, p1.z - by), new THREE.Vector3(p1.x + bx, fB + 1, p1.z - by)])];
    const fix = solid ? 1 : 3;
    // haluskan profil luar area (pipa/galeri naik-turun landai di atas trestle); dua titik di tiap ujung (ruas dalam area) tetap
    const lift = solid ? 3 : pl;
    for (let it = 0; it < (solid ? 4 : 10); it++) pts = pts.map((p, i) => i < fix || i > pts.length - 1 - fix ? p : p.clone().setY(Math.max((pts[i - 1].y + p.y + pts[i + 1].y) / 3, heightAt(p.x, -p.z) + lift)));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    // belt conveyor bertruss (Warren, dalam 1,6 m, lebar 2,2 m): belt + muatan bijih di bawah hood setengah lingkaran, walkway berpagar di satu sisi, trestle tiap 18 m
    const L = curve.getLength(), fr = (step, n = Math.max(2, Math.ceil(L / step) + 1)) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1), p = curve.getPointAt(t), d = curve.getTangentAt(t);
        const l = new THREE.Vector3(-d.z, 0, d.x).normalize(); return { p, l, u: new THREE.Vector3().crossVectors(l, d).normalize() }; }),
      at = ({ p, l, u }, a, b) => p.clone().addScaledVector(l, a).addScaledVector(u, b), F = fr(2), grp = new THREE.Group();
    const sweep = (prof, mat) => { const pos = [], idx = []; let n0 = 0;   // tiap ruas profil = pita sendiri (tepi tajam), frame horizontal tanpa puntiran
      for (const [a0, b0, a1, b1] of prof) { F.forEach((f) => pos.push(...at(f, a0, b0).toArray(), ...at(f, a1, b1).toArray())); for (let i = 0; i < F.length - 1; i++) { const q = n0 + 2 * i; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } n0 += 2 * F.length; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; grp.add(m); };
    const box = (a, b, w, h = w) => [[a - w, b - h, a + w, b - h], [a + w, b - h, a + w, b + h], [a + w, b + h, a - w, b + h], [a - w, b + h, a - w, b - h]];
    const arc = (ca, cb, r, n, f0, f1) => Array.from({ length: n }, (_, i) => { const t0 = f0 + (f1 - f0) * i / n, t1 = f0 + (f1 - f0) * (i + 1) / n; return [ca + r * Math.cos(t0), cb + r * Math.sin(t0), ca + r * Math.cos(t1), cb + r * Math.sin(t1)]; });
    sweep([...box(-1.1, -1.6, 0.09), ...box(1.1, -1.6, 0.09), ...box(-1.1, 0, 0.09), ...box(1.1, 0, 0.09), ...box(1.1, 1.05, 0.04), ...box(1.1, 0.55, 0.03)], cv.steel);   // chord truss + pagar walkway
    sweep([[0.35, 0.03, 1.1, 0.03], [1.1, 0.0, 0.35, 0.0]], cv.grate);                                                                              // walkway grating
    sweep([[-1.0, 0.42, -0.78, 0.2], [-0.78, 0.2, 0.08, 0.2], [0.08, 0.2, 0.3, 0.42]], cv.belt);                                                        // belt cekung (troughed)
    sweep([[-0.86, 0.34, -0.35, 0.52], [-0.35, 0.52, 0.16, 0.34]], cv.ore);                                                                           // muatan bijih
    sweep(arc(-0.35, 0.25, 0.85, 10, 0.12, Math.PI - 0.12), cv.hood);                                                                                // hood bergelombang
    const F3 = fr(3);
    for (let i = 0; i < F3.length - 1; i++) for (const sd of [-1.1, 1.1]) bars.push([at(F3[i], sd, i % 2 ? 0 : -1.6), at(F3[i + 1], sd, i % 2 ? -1.6 : 0), 0.07]);   // diagonal Warren
    for (let i = 0; i < F3.length; i++) { bars.push([at(F3[i], -1.1, -1.6), at(F3[i], 1.1, -1.6), 0.06]); bars.push([at(F3[i], 1.1, 0), at(F3[i], 1.1, 1.05), 0.04]); }       // balok lintang + tiang pagar
    for (const f of fr(18)) {   // trestle bent: dua kaki + balok + silang kalau tinggi
      const top = [at(f, -1.0, -1.7), at(f, 1.0, -1.7)], bot = top.map((q) => new THREE.Vector3(q.x, heightAt(q.x, -q.z) - 0.3, q.z)), h = Math.min(top[0].y - bot[0].y, top[1].y - bot[1].y);
      if (h < 0.8) continue;
      bars.push([bot[0], top[0], 0.2], [bot[1], top[1], 0.2], [top[0], top[1], 0.15]);
      if (h > 4) bars.push([bot[0], top[1], 0.08], [bot[1], top[0], 0.08]);
    }
    grp.name = id; scene.add(grp);
  }
  const inst = (list, geo, mat, fn) => { const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D();
    list.forEach((x, i) => { fn(o, x); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.castShadow = m.receiveShadow = true; scene.add(m); };
  const Y = new THREE.Vector3(0, 1, 0), dv = new THREE.Vector3();   // batang baja conveyor (diagonal, kaki trestle, pagar): kotak satuan yang diputar dari A ke B
  inst(bars, new THREE.BoxGeometry(1, 1, 1), cv.steel, (o, [a, b, w]) => { dv.subVectors(b, a); o.position.copy(a).lerp(b, 0.5); o.quaternion.setFromUnitVectors(Y, dv.clone().normalize()); o.scale.set(w * 2, dv.length(), w * 2); });
  inst(posts, new THREE.BoxGeometry(0.5, 1, 0.5), new THREE.MeshStandardMaterial({ color: '#7d8288', roughness: 0.6, metalness: 0.4 }), (o, [p, hh]) => { o.position.copy(p); o.scale.set(1, hh, 1); });   // tiang jembatan pipa
  inst(sleepers, new THREE.BoxGeometry(1, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: '#9d9a92', roughness: 0.9 }), (o, [p, ang, w]) => { o.position.copy(p); o.rotation.set(0, ang, 0); o.scale.set(w, 1, 1); });
  dirty = true;
}
function placeholder(a) {                // kotak abu-abu sementara selama GLB area belum ada
  const m = new THREE.MeshStandardMaterial({ color: '#9aa19d', roughness: 0.7 });
  for (const tag of a.tags) { const b = new THREE.Mesh(new THREE.BoxGeometry(14, 10, 14), m); b.position.copy(anchors[tag].position).setY(5); a.node.add(b); }
  dirty = true;
}
// ---------- jalan (tools/roads.py): pita kerikil di atas terrain yang sudah dipahat export_data.py; ujung luar (camp, pit) diberi pin ----------
function buildRoads() {
  // aspal gelap + marka tepi putih (jalan pabrik/akses), kerikil laterit (jalan angkut): kontras dengan tanah urug terang saat zoom out
  const col = { angkut: '#7a6652', pabrik: '#3b3d40', akses: '#3b3d40' }, mark = new THREE.MeshStandardMaterial({ color: '#e8e6df', roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4 });
  const strip = (P, offs, lift, mat) => {   // pita mengikuti sumbu P, titik melintang di offset (m) dari sumbu
    const pos = [], idx = [], k = offs.length;
    P.forEach(([x, y, z], i) => { const [xa, ya] = P[Math.max(0, i - 1)], [xb, yb] = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(xb - xa, yb - ya) || 1, nx = -(yb - ya) / l, ny = (xb - xa) / l;
      // di simpang/kaki lereng jalan lain terrain bisa sedikit di atas profil -> pita menempel di permukaan
      for (const f of offs) { const px = x + nx * f, py = y + ny * f; pos.push(px, Math.max(z, heightAt(px, py)) + lift, -py); }
      if (i) for (let q = 0; q < k - 1; q++) { const a = k * (i - 1) + q, b = k * i + q; idx.push(a, b, a + 1, a + 1, b, b + 1); } });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; scene.add(m); };
  for (const r of D.roads || []) {
    const P = r.pts, hw = r.w / 2;
    strip(P, [hw, 0, -hw], 0.12, new THREE.MeshStandardMaterial({ color: col[r.kind], roughness: r.kind === 'angkut' ? 1 : 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
    if (r.kind !== 'angkut') for (const sg of [1, -1]) strip(P, [sg * (hw - 0.5), sg * (hw - 0.8)], 0.14, mark);
    for (const [end, key] of [[r.a, 0], [r.b, P.length - 1]]) if (end === 'camp' || end === 'pit') { const o = new THREE.Object3D(); o.position.set(P[key][0], P[key][2] + 8, -P[key][1]); scene.add(o); anchors['R' + end] = o; }
  }
}
buildRoads();

// ---------- tembok keliling pabrik: beton precast 3 m, mengikuti terrain, di hull semua area + 45 m; gerbang + pos jaga di jalan yang keluar ----------
// ASUMSI keamanan tipikal tambang (pagar perimeter, satu pintu masuk utama dari camp, satu ke jalan angkut TSF). shortcut: TSF tidak dipagari terpisah.
function buildFence() {
  const P = [];
  for (const id of ORDER) { const a = AREAS[id]; if (id === '9b' || !a.L) continue; const r = THREE.MathUtils.degToRad(a.ang), c = Math.cos(r), sn = Math.sin(r);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const du = u * (a.L / 2 + 45), dv = v * (a.W / 2 + 45); P.push([a.cx + du * c - dv * sn, a.cy + du * sn + dv * c]); } }
  for (const r of D.roads || []) if (r.kind === 'pabrik') r.pts.filter((_, i) => i % 5 === 0).forEach(([x, y]) => P.push([x + 30, y], [x - 30, y], [x, y + 30], [x, y - 30]));   // sama dengan hull grading di export_data.py
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);   // hull cembung (monotone chain)
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const p of P) { while (lo.length > 1 && cr(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
  for (const p of [...P].reverse()) { while (up.length > 1 && cr(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); }
  const H = [...lo.slice(0, -1), ...up.slice(0, -1), lo[0]];
  // gerbang = titik potong jalan yang keluar tembok (tools/roads.py) dengan pagar
  const gates = [], GN = { akses: 'Gerbang utama', angkut: 'Gerbang jalan angkut' };
  for (const r of (D.roads || []).filter((r) => r.kind !== 'pabrik')) for (let k = 0; k < r.pts.length - 1; k++) {
    const a = r.pts[k], b = r.pts[k + 1];
    for (let i = 0; i < H.length - 1; i++) { const c = H[i], d = H[i + 1], den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]); if (!den) continue;
      const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den, u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
      if (t >= 0 && t < 1 && u >= 0 && u <= 1) gates.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, dir: Math.atan2(d[1] - c[1], d[0] - c[0]), w: r.w, nm: GN[r.kind] }); }
  }
  // tembok beton menerus 5 m tebal: satu permukaan halus (puncak = tanah + 4 m, dihaluskan sepanjang tembok), kaki 1,5 m di bawah tanah, putus di gerbang
  const Q = [];
  for (let i = 0; i < H.length - 1; i++) { const [x0, y0] = H[i], [x1, y1] = H[i + 1], n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 3));
    for (let k = 0; k < n; k++) Q.push([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n]); }
  const nQ = Q.length, G = Q.map(([x, y]) => heightAt(x, y)), open = Q.map(([x, y]) => gates.some((g) => Math.hypot(g.x - x, g.y - y) < g.w / 2 + 3));
  const top = G.map((_, i) => { let s = 0; for (let k = -6; k <= 6; k++) s += G[(i + k + nQ) % nQ]; return Math.max(s / 13, G[i] - 0.5) + 4; });   // rata-rata 39 m: tidak bertangga
  const N = Q.map((_, i) => { const [xa, ya] = Q[(i - 1 + nQ) % nQ], [xb, yb] = Q[(i + 1) % nQ], l = Math.hypot(xb - xa, yb - ya) || 1; return [(yb - ya) / l, -(xb - xa) / l]; });
  const wallPos = [], capPos = [], wIdx = [], cIdx = [], T2 = 2.5;
  const quadStrip = (arr, idx, ring, i0, i1) => { const base = arr.length / 3; for (let i = i0; i <= i1; i++) for (const [o, h] of ring(i % nQ)) { const [x, y] = Q[i % nQ], [nx, ny] = N[i % nQ]; arr.push(x + nx * o, h, -(y + ny * o)); }
    const r = ring(0).length; for (let i = 0; i < i1 - i0; i++) for (let q = 0; q < r - 1; q += 2) { const a = base + i * r + q, b = a + r; idx.push(a, b, a + 1, a + 1, b, b + 1); } };
  // ruas menerus di antara bukaan gerbang (tembok tertutup kalau tidak ada gerbang)
  const s0 = open.indexOf(true) < 0 ? 0 : open.findIndex((v, i) => !v && open[(i - 1 + nQ) % nQ]), runs = [];
  for (let i = s0, st = null; i <= s0 + nQ; i++) { const o = i < s0 + nQ && !open[i % nQ]; if (o && st === null) st = i; if (!o && st !== null) { runs.push([st, i - 1]); st = null; } }
  if (!runs.length) runs.push([0, nQ]);
  for (const [i0, i1] of runs) {
    quadStrip(wallPos, wIdx, (i) => [[T2, G[i] - 1.5], [T2, top[i] - 0.3]], i0, i1);      // muka luar
    quadStrip(wallPos, wIdx, (i) => [[-T2, top[i] - 0.3], [-T2, G[i] - 1.5]], i0, i1);    // muka dalam
    quadStrip(capPos, cIdx, (i) => [[T2 + 0.25, top[i] - 0.3], [T2 + 0.25, top[i]], [T2 + 0.25, top[i]], [-T2 - 0.25, top[i]], [-T2 - 0.25, top[i]], [-T2 - 0.25, top[i] - 0.3]], i0, i1);   // kepala tembok (coping)
    for (const e of i1 - i0 < nQ ? [i0 % nQ, i1 % nQ] : []) { const [x, y] = Q[e], [nx, ny] = N[e], base = wallPos.length / 3;   // ujung di bukaan gerbang ditutup
      for (const [o, h] of [[T2, G[e] - 1.5], [-T2, G[e] - 1.5], [T2, top[e]], [-T2, top[e]]]) wallPos.push(x + nx * o, h, -(y + ny * o));
      wIdx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3); }
  }
  for (const [pos, idx, color] of [[wallPos, wIdx, '#cfc9bd'], [capPos, cIdx, '#a9a294']]) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true; scene.add(m); }
  // gerbang: pos jaga 4 x 3 m + atap + palang merah-putih + 2 tiang lampu
  const wall = new THREE.MeshStandardMaterial({ color: '#e3e1da', roughness: 0.8 }), roof = new THREE.MeshStandardMaterial({ color: '#33507a', roughness: 0.5, metalness: 0.3 }), red = new THREE.MeshStandardMaterial({ color: '#b8261d' });
  for (const gt of gates) {
    const grp = new THREE.Group(); grp.position.set(gt.x, heightAt(gt.x, gt.y), -gt.y); grp.rotation.y = gt.dir;
    const e = gt.w / 2 + 2;   // bukaan = lebar jalan + 2 m tiap sisi
    const hut = new THREE.Mesh(new THREE.BoxGeometry(4, 2.8, 3), wall); hut.position.set(e + 3, 1.4, 4);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(5, 0.3, 4), roof); cap.position.set(e + 3, 2.95, 4);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(gt.w, 0.15, 0.15), red); bar.position.set(0, 1.1, 0);
    const pst = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.2, 0.5), roof); pst.position.set(gt.w / 2 + 0.6, 0.6, 0);
    const pil = [-e, e].map((x) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 5, 1.2), wall); m.position.set(x, 2.5, 0); return m; });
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
}).catch((e) => console.error(e));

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
// panel HP: tinggi maks 72% layar; posisi = translateY dalam px. Saat digeser panel ikut jari, dilepas -> meluncur ke posisi terdekat (atau searah kibasan)
const desk = matchMedia('(min-width: 900px)');
const offOf = (st) => { const H = sheet.offsetHeight; return st === 'full' ? 0 : st === 'half' ? H - 0.44 * innerHeight : H - 150; };
const setSheet = (st) => { sheet.className = st; sheet.style.transform = desk.matches ? '' : `translateY(${offOf(st)}px)`; };
let drag = null;
$('#grab').addEventListener('pointerdown', (e) => { if (desk.matches) return; drag = { y: e.clientY, o: offOf(sheet.className), t: performance.now(), v: 0, ly: e.clientY, moved: false }; sheet.classList.add('drag'); $('#grab').setPointerCapture(e.pointerId); });
$('#grab').addEventListener('pointermove', (e) => {
  if (!drag) return; const now = performance.now(), dy = e.clientY - drag.y;
  drag.v = 0.7 * drag.v + 0.3 * (e.clientY - drag.ly) / Math.max(1, now - drag.t); drag.t = now; drag.ly = e.clientY; drag.moved ||= Math.abs(dy) > 6;
  const o = drag.o + dy, lo = 0, hi = offOf('peek');   // lewat batas: karet (sepertiga gerak)
  sheet.style.transform = `translateY(${o < lo ? lo + (o - lo) / 3 : o > hi ? hi + (o - hi) / 3 : o}px)`;
});
const endDrag = (e) => {
  if (!drag) return; const d = drag; drag = null; sheet.classList.remove('drag');
  if (!d.moved) { const i = STATES.indexOf(sheet.className); return setSheet(i === 0 ? 'half' : 'peek'); }
  const o = d.o + e.clientY - d.y;
  let st = STATES.reduce((a, b) => Math.abs(offOf(b) - o) < Math.abs(offOf(a) - o) ? b : a);
  if (Math.abs(d.v) > 0.45) {   // kibasan cepat: posisi berikutnya searah kibasan, dihitung dari posisi jari saat dilepas
    const ahead = STATES.filter((x) => d.v < 0 ? offOf(x) < o - 1 : offOf(x) > o + 1);
    st = ahead.length ? ahead.reduce((a, b) => Math.abs(offOf(b) - o) < Math.abs(offOf(a) - o) ? b : a) : d.v < 0 ? 'full' : 'peek';
  }
  setSheet(st);
};
$('#grab').addEventListener('pointerup', endDrag); $('#grab').addEventListener('pointercancel', endDrag);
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
  crumb('<img src="logo-lockup.svg" alt="" width="56" height="30"><i class="sep"></i>PT ABBA Indonesia', true);   // seperti kartu logo di poster: logo | nama
  const kmJalan = (D.roads || []).reduce((t, r) => t + r.pts.reduce((u, p, j) => u + (j ? Math.hypot(p[0] - r.pts[j - 1][0], p[1] - r.pts[j - 1][1]) : 0), 0), 0) / 1000;
  body.innerHTML = `<h2>Pabrik copper cathode Sungai Mak</h2><p class="sub">Heap leach, SX, EW · Bone Bolango, Gorontalo</p>
  <div class="figs">${fig('Produksi katoda', '50.000', 't/thn')}${fig('Recovery Cu', fmt(kpi(1) * 100), '%')}${fig('ROM kering', fmt(kpi(4) / 1e6, 2), 'Mt/thn')}${fig('Umur tambang', fmt(kpi(7)), 'thn')}</div>
  ${sec('Seksi pabrik', ORDER.length + ' seksi')}` + ORDER.map((id) => { const a = AREAS[id];
    return `<button class="row" data-a="${id}"><span class="no">${id}</span><span class="nm">${esc(a.name)}</span><small>${id === '0' ? 'pendukung' : (a.tags || []).length + ' alat'}<br>${fmt(a.zmin ?? a.z_top, 0)} m dpl</small>${CHEV}</button>`; }).join('') +
  src(`Angka dari neraca massa dan neraca panas MB-HB v8, dalam t/jam per jam operasi seksi. ${esc(D.terrain.attribution)}.<br>Jaringan jalan ${fmt(kmJalan)} km dirutekan di DEMNAS dengan batas kemiringan: jalan angkut lebar 21 m maks. 8%, jalan pabrik 10 m maks. 10% (Tannant &amp; Regensburg, 2001, Guidelines for Mine Haul Road Design). Letak pit Sungai Mak 800 m di utara ROM pad adalah asumsi. Pipa antar-area mengikuti jalan dan menyeberanginya lewat jembatan pipa 6,5 m.`);
  body.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => showArea(b.dataset.a)));
  setPins([...ORDER.map((id) => ({ key: 'A' + id, label: AREAS[id].name, html: `<span class="no">${id}</span><span class="nm">${esc(AREAS[id].name)}</span>`, go: () => showArea(id) })),
    ...[['Rcamp', 'Main Camp, jalan ke Pinogu'], ['Rpit', 'Ke pit Sungai Mak']].filter(([k]) => anchors[k]).map(([key, nm]) => ({ key, cls: 'road', label: nm, html: esc(nm), go: null }))]);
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
  const box = (x, y, s, anchor) => `<text x="${x}" y="${y}" text-anchor="${anchor}"><tspan font-weight="700" fill="${anchor === 'start' ? '#0014d9' : '#c24400'}">${s.id}</tspan></text><text x="${x}" y="${y + 14}" text-anchor="${anchor}" fill="#4f5d56">${fmt(s.total)} t/jam</text>`;
  let g = `<rect x="${W / 2 - 36}" y="${cy - 24}" width="72" height="48" rx="4" fill="#ffffff" stroke="#10231a" stroke-width="1.5"/><text x="${W / 2}" y="${cy + 4}" text-anchor="middle" font-weight="700">${e.tag}</text>`;
  ins.forEach((s, i) => { const y = 22 + i * 40 + (N - ins.length) * 20; g += box(4, y, s, 'start') + `<path d="M2 ${y + 20} H86 L${W / 2 - 38} ${cy}" fill="none" stroke="#0014d9" stroke-width="1.5" marker-end="url(#ai)"/>`; });
  outs.forEach((s, i) => { const y = 22 + i * 40 + (N - outs.length) * 20; g += box(W - 4, y, s, 'end') + `<path d="M${W / 2 + 36} ${cy} L${W - 86} ${y + 20} H${W - 4}" fill="none" stroke="#ff651b" stroke-width="1.5" marker-end="url(#ao)"/>`; });
  const mk = (id, c) => `<marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L8 4 L0 8z" fill="${c}"/></marker>`;
  return `<svg class="pfd" viewBox="0 0 ${W} ${H}" role="img" aria-label="Diagram aliran masuk dan keluar ${e.tag}"><defs>${mk('ai', '#0014d9')}${mk('ao', '#ff651b')}</defs>${g}</svg>`;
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
// ambient occlusion (GTAO): bayangan kontak di sudut, kaki alat, sambungan pipa. Tone mapping ACES + sRGB di OutputPass.
const composer = new EffectComposer(renderer), ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
ao.updateGtaoMaterial({ radius: 8, distanceExponent: 1.5, thickness: 6, scale: 1.2, samples: mobile ? 8 : 16 }); ao.updatePdMaterial({ radius: 6, rings: 2, samples: mobile ? 8 : 16 }); ao.blendIntensity = 0.85;
composer.addPass(new RenderPass(scene, camera)); composer.addPass(ao); composer.addPass(new OutputPass());
// HP lambat: kalau 20 frame berturut-turut rata-rata > 45 ms, AO dimatikan (render on demand, jadi hanya terasa saat kamera bergerak)
let fT = 0, fN = 0, fS = 0;
const slow = (t) => { if (!ao.enabled) return; if (t - fT < 200) { fS += t - fT; fN++; if (fN >= 20) { if (fS / fN > 45) { ao.enabled = false; dirty = true; } fN = fS = 0; } } else fN = fS = 0; fT = t; };
function resize() {
  renderer.setSize(innerWidth, innerHeight, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight;
  // HP: geser titik tengah render ke atas setinggi separuh panel peek supaya objek tidak tertutup panel
  const s = innerWidth < 900 ? 150 : 0;
  if (s) camera.setViewOffset(innerWidth, innerHeight + s, 0, s, innerWidth, innerHeight); else camera.clearViewOffset();
  camera.updateProjectionMatrix(); dirty = true; setSheet(sheet.className || 'peek');
}
addEventListener('resize', resize); resize();
camera.position.set(2600, 3800, 3600); controls.target.set(300, 500, -200);
scene.traverse((o) => { if (o.isMesh) [o.material].flat().forEach(grain); });   // material buatan kode (platform, jalan, pipa, tanggul)
showSite();
renderer.setAnimationLoop((t) => {
  if (tw) {
    const k = Math.min(1, (t - tw.t0) / 1400), s = ease(k);
    camera.position.lerpVectors(tw.p0, tw.p1, s); controls.target.lerpVectors(tw.q0, tw.q1, s); dirty = true;
    if (k >= 1) tw = null;
  }
  controls.update();
  if (dirty) { aimSun(); composer.render(); slow(t); updatePins(); dirty = false; }
});
