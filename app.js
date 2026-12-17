// Dashboard 3D PT ABBA Indonesia: terrain asli Sungai Mak + plot plan v3 + data MB-HB v8 (data/data.json dari tools/export_data.py)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { initFx, flowColor } from './fx.js';
import { initExplore } from './explore.js';
import { initIntro } from './intro.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (x, d = 1) => (x === null || x === undefined || x === '' || Number.isNaN(+x)) ? '–' : (+x).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
const NC = { cache: 'no-cache' };   // revalidasi tiap muat (304 kalau tidak berubah) supaya model/data baru langsung terpakai
const D = await (await fetch('data/data.json', NC)).json();
const EQ = Object.fromEntries(D.equipment.map((e) => [e.tag, e]));
// layar pembuka: setelah model siap, pengguna memilih tur atau jelajah bebas; kamera turun dari atas tapak
const INTRO = initIntro({ D, fmt, onStart: (m) => {
  const tg = new THREE.Vector3(-650, 600, -150); camera.position.set(tg.x, 7500, tg.z + 400); controls.target.copy(tg); controls.update();
  if (m === 'tour') EXP?.tour(); else { showSite(); fly(tg, 2900, 0.95, undefined, 3400); }
} });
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
const heightAt0 = (x, y) => {           // x timur, y utara (m) -> elevasi terrain, interpolasi bilinear (sama dengan mesh, tanpa tangga 10 m)
  const fj = THREE.MathUtils.clamp((x - xmin) / T.step, 0, n - 1.001), fi = THREE.MathUtils.clamp((-xmin - y) / T.step, 0, n - 1.001), i = fi | 0, j = fj | 0, a = fi - i, b = fj - j;
  const H = (ii, jj) => h[ii * n + jj];
  return T.z0 + T.dz * ((H(i, j) * (1 - b) + H(i, j + 1) * b) * (1 - a) + (H(i + 1, j) * (1 - b) + H(i + 1, j + 1) * b) * a);
};
// ---------- pit Sungai Mak: tambang sisi bukit di ujung jalan angkut ----------
// Lantai pit selevel ujung jalan, bench 10 m (muka 5 m horizontal ~63°, berm 8 m) naik ke arah bukit sampai bertemu terrain.
// Mesh halus 2 m di atas terrain 10 m; titik terrain di bawahnya diturunkan supaya tidak menembus. Ukuran dan letak = asumsi ilustrasi.
let pitAt = null;
{
  const rp = (D.roads || []).find((r) => r.a === 'pit' || r.b === 'pit');
  if (rp) {
    if (rp.b === 'pit') { rp.pts.reverse(); [rp.a, rp.b] = [rp.b, rp.a]; }   // pts[0] = ujung pit
    const e = rp.pts[0], f = rp.pts[3], ul = Math.hypot(e[0] - f[0], e[1] - f[1]), u = [(e[0] - f[0]) / ul, (e[1] - f[1]) / ul], nv = [-u[1], u[0]];
    const up = heightAt0(e[0] + nv[0] * 60, e[1] + nv[1] * 60) > heightAt0(e[0] - nv[0] * 60, e[1] - nv[1] * 60) ? 1 : -1, N = [nv[0] * up, nv[1] * up];   // sisi bukit
    const zf = e[2] - 0.4, Ls = 100, rf = 40, Hb = 10, Fh = 5, Bw = 8, Pb = Fh + Bw;
    const c = [e[0] + N[0] * 35 - u[0] * 20, e[1] + N[1] * 35 - u[1] * 20];
    const q = (x, y) => { const dx = x - c[0], dy = y - c[1], t = THREE.MathUtils.clamp(dx * u[0] + dy * u[1], -Ls / 2, Ls / 2); return Math.hypot(dx - u[0] * t, dy - u[1] * t) - rf; };
    const bz = (qq) => { if (qq <= 0) return zf; const k = Math.floor(qq / Pb), r = qq - k * Pb; return zf + Hb * k + (r < Fh ? Hb * r / Fh : Hb); };
    const tri = (x, y) => {   // permukaan terrain persis seperti segitiga PlaneGeometry (diagonal b-d), bukan bilinear
      const fj = (x - xmin) / T.step, fi = (-xmin - y) / T.step, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, H = (ii, jj) => T.z0 + T.dz * h[ii * n + jj];
      return a + b <= 1 ? H(i, j) + a * (H(i + 1, j) - H(i, j)) + b * (H(i, j + 1) - H(i, j)) : H(i + 1, j + 1) + (1 - a) * (H(i, j + 1) - H(i + 1, j + 1)) + (1 - b) * (H(i + 1, j) - H(i + 1, j + 1)); };
    const surf = (x, y) => Math.min(tri(x, y), bz(q(x, y)));
    // sel terrain 10 m yang tergali: semua sampel 2 m di dalamnya diuji
    const R = 330, ci = Math.round((-xmin - c[1]) / T.step), cj = Math.round((c[0] - xmin) / T.step), m = Math.ceil(R / T.step);
    const cutCell = new Set(), low = new Map(), cov = new Set(), key = (i, j) => i * n + j; let qMax = 0;
    for (let i = ci - m; i < ci + m; i++) for (let j = cj - m; j < cj + m; j++) { let mn = Infinity, hit = false;
      for (let a = 0; a <= 5; a++) for (let b = 0; b <= 5; b++) { const x = xmin + (j + b / 5) * T.step, y = -xmin - (i + a / 5) * T.step, t0 = tri(x, y), qq = q(x, y), z = bz(qq); if (z < t0 - 0.05) { hit = true; qMax = Math.max(qMax, qq); } mn = Math.min(mn, z, t0); }
      if (hit) { cutCell.add(key(i, j)); for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = key(i + di, j + dj); low.set(k, Math.min(low.get(k) ?? Infinity, mn - 1.5)); } } }
    for (const [k, z] of low) { pos.setY(k, Math.min(pos.getY(k), z)); const i = Math.floor(k / n), j = k % n; for (const [di, dj] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) cov.add(key(i + di, j + dj)); }
    pos.needsUpdate = true; geo.computeVertexNormals();
    // mesh cincin mengikuti kontur pit: tiap toe dan crest bench tepat di satu baris vertex, jadi tangga bench tegas (bukan grid yang bergerigi)
    // zona oksida supergene: muka bench berlapis limonit merah-cokelat dan clay kaolinit pucat, berm cokelat muda, lantai cokelat kotor bekas lintasan truk
    // tanda lahan dibuka (koridor jalan) dari terrain_cut, diinterpolasi supaya warna tanah urug di tepi mesh sama dengan terrain di bawahnya
    const CA = geo.attributes.cut.array, cutAt = (x, y) => { const fi = (-xmin - y) / T.step, fj = (x - xmin) / T.step, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, g = (ii, jj) => CA[Math.min(n - 1, Math.max(0, ii)) * n + Math.min(n - 1, Math.max(0, jj))] / 255;
      return (g(i, j) * (1 - b) + g(i, j + 1) * b) * (1 - a) + (g(i + 1, j) * (1 - b) + g(i + 1, j + 1) * b) * a; };
    const P2 = [], C2 = [], S2 = [], U2 = [], K2 = [], I2 = [], cc = new THREE.Color(), hs = (x, y) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };
    const cFloor = new THREE.Color('#6f5d4a'), cBerm = new THREE.Color('#9c8462'), cRed = new THREE.Color('#874a2b'), cClay = new THREE.Color('#b39a72');
    const nl = [-u[1], u[0]], A0 = [c[0] - u[0] * Ls / 2, c[1] - u[1] * Ls / 2], B0 = [c[0] + u[0] * Ls / 2, c[1] + u[1] * Ls / 2];
    // parameter keliling sama untuk semua cincin (sisi lurus dan setengah lingkaran mendapat porsi tetap), jadi vertex antar-cincin segaris radial, tanpa geser
    const f1 = Ls / (2 * Ls + 2 * Math.PI * (rf + 60)), ringPt = (sN, R) => {
      if (sN < f1) { const a2 = sN / f1 * Ls; return [A0[0] + u[0] * a2 + nl[0] * R, A0[1] + u[1] * a2 + nl[1] * R]; }
      if (sN < 0.5) { const f2 = (sN - f1) / (0.5 - f1) * Math.PI; return [B0[0] + R * (nl[0] * Math.cos(f2) + u[0] * Math.sin(f2)), B0[1] + R * (nl[1] * Math.cos(f2) + u[1] * Math.sin(f2))]; }
      if (sN < 0.5 + f1) { const a2 = (sN - 0.5) / f1 * Ls; return [B0[0] - u[0] * a2 - nl[0] * R, B0[1] - u[1] * a2 - nl[1] * R]; }
      const f2 = (sN - 0.5 - f1) / (0.5 - f1) * Math.PI; return [A0[0] + R * (-nl[0] * Math.cos(f2) - u[0] * Math.sin(f2)), A0[1] + R * (-nl[1] * Math.cos(f2) - u[1] * Math.sin(f2))]; };
    const rings = []; for (let qq = -rf; qq < 0; qq += 2.5) rings.push(qq);   // cincin rapat di lantai supaya batas galian di sisi lembah tidak bergerigi; qq = -rf menutup sumbu stadion
    for (let k = 0; k * Pb <= qMax + 20; k++) rings.push(k * Pb, k * Pb + Fh, k * Pb + Fh + Bw / 2);
    const NP = 520, near = (x, y) => { const i = Math.floor((-xmin - y) / T.step), j = Math.floor((x - xmin) / T.step); for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) if (cov.has(key(i + di, j + dj))) return true; return false; };
    const keepV = [];
    rings.forEach((qq) => { for (let k = 0; k < NP; k++) { const [x, y] = ringPt(k / NP, rf + qq), t0 = tri(x, y), z = Math.min(t0, bz(qq)), cutd = t0 - z;
      P2.push(x, z + 0.03, -y); U2.push((x - xmin) / T.step / (n - 1), 1 - (-xmin - y) / T.step / (n - 1)); K2.push(cutAt(x, y));
      const band = 0.5 + 0.5 * Math.sin(qq * 0.21 + 1.3 * Math.sin(k * 0.031)), m = ((qq % Pb) + Pb) % Pb;
      if (qq < 0) cc.copy(cFloor); else if (m < Fh - 0.01) cc.copy(cRed).lerp(cClay, band); else cc.copy(cBerm);
      cc.multiplyScalar(0.88 + 0.24 * hs(x, y)); C2.push(cc.r, cc.g, cc.b); S2.push(THREE.MathUtils.smoothstep(cutd, 0.05, 1.0)); keepV.push(cutd > 0.05 || near(x, y)); } });
    for (let r2 = 0; r2 < rings.length - 1; r2++) for (let k = 0; k < NP; k++) { const a1 = r2 * NP + k, b1 = r2 * NP + (k + 1) % NP, a3 = a1 + NP, b3 = b1 + NP;
      if (keepV[a1] || keepV[b1] || keepV[a3] || keepV[b3]) I2.push(a1, b1, a3, b1, b3, a3); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3)); pg.setAttribute('color', new THREE.Float32BufferAttribute(C2, 3)); pg.setAttribute('soil', new THREE.Float32BufferAttribute(S2, 1)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(U2, 2)); pg.setAttribute('cutT', new THREE.Float32BufferAttribute(K2, 1)); pg.setIndex(I2); pg.computeVertexNormals();
    // di luar galian mesh halus memakai citra satelit yang sama dengan terrain (soil = 0), di dalam galian warna tanah (soil = 1)
    const pm = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.96, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }); pm.userData.grain = 1;
    // shader meniru terrain (butiran grain + tanah urug '#9b7a58' di lahan cut) supaya tepi mesh tidak kelihatan, lalu warna galian di atasnya
    const sc = new THREE.Color('#9b7a58');
    pm.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float soil; attribute float cutT; varying float vSoil; varying float vCutT; varying vec3 vGP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSoil = soil; vCutT = cutT; vGP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying float vSoil; varying float vCutT; varying vec3 vGP;
        float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float vn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('#include <color_fragment>', `float gn = vn(vGP * 0.9) * 0.6 + vn(vGP * 3.7) * 0.4 - 0.5;
        diffuseColor.rgb *= 1.0 + gn * 0.3 * 0.96;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${sc.r.toFixed(4)}, ${sc.g.toFixed(4)}, ${sc.b.toFixed(4)}) * (0.9 + 0.5 * gn), vCutT * 0.8);
        diffuseColor.rgb = mix(diffuseColor.rgb, vColor.rgb * (1.0 + gn * 0.25), vSoil);`);
    };
    const pitMesh = new THREE.Mesh(pg, pm); pitMesh.receiveShadow = pitMesh.castShadow = true; pitMesh.name = 'pit'; scene.add(pitMesh);
    const inCov = (x, y) => cov.has(key(Math.floor((-xmin - y) / T.step), Math.floor((x - xmin) / T.step)));
    pitAt = (x, y) => (inCov(x, y) ? surf(x, y) : null);
    // jalan angkut masuk ke lantai pit sampai titik muat; excavator di antara titik muat dan muka bench
    const at = (dn, du) => { const x = c[0] + N[0] * dn + u[0] * du, y = c[1] + N[1] * dn + u[1] * du; return [x, y]; };
    // putar balik U (Bezier kubik, jari-jari sumbu ±16 m > setengah lebar jalan 10,5 m) supaya pita jalan tidak terlipat; truk berhenti menghadap -u, excavator di sisi kirinya
    const T0 = at(-2, 0), B1 = [e[0] + u[0] * 22, e[1] + u[1] * 22], B2 = [T0[0] + u[0] * 22, T0[1] + u[1] * 22], bez = (t) => [0, 1].map((q) => (1 - t) ** 3 * e[q] + 3 * (1 - t) ** 2 * t * B1[q] + 3 * (1 - t) * t * t * B2[q] + t ** 3 * T0[q]);
    for (let k = 1; k <= 12; k++) rp.pts.unshift([...bez(k / 12), zf + 0.1]);
    D.pit = { exc: at(15, 0), truck: T0, pile: at(33, 0), zf, cutCells: cutCell.size };
  }
}
const heightAt = (x, y) => pitAt?.(x, y) ?? heightAt0(x, y);
// ---------- animasi: jam bersama untuk angin pohon, conveyor, mesin, truk (prefers-reduced-motion = diam) ----------
const anim = { on: !matchMedia('(prefers-reduced-motion: reduce)').matches, t: 0, fns: [], uT: { value: 0 } };
// ---------- hutan hujan di sekeliling tapak (tools/trees.py: posisi dari piksel hutan Sentinel-2 di luar lahan grading) ----------
// tajuk low-poly 3 gumpal + batang, warna per pohon dari citra satelit (jadi menyatu dengan tekstur di luar sabuk 3D). Dibagi petak 400 m:
// petak dekat kamera = pohon lengkap, petak jauh = satu gumpal (20 segitiga). Puncak tajuk bergoyang pelan (angin).
{
  const buf = await (await fetch('data/trees.bin', NC)).arrayBuffer(), dv = new DataView(buf), N = buf.byteLength / 8;
  const part = (g, col, x, y, z, sx = 1, sy = 1, sz = 1) => { if (g.index) g = g.toNonIndexed(); g.scale(sx, sy, sz); g.translate(x, y, z); const c = new THREE.Color(col), a = [];
    for (let i = 0; i < g.attributes.position.count; i++) a.push(c.r, c.g, c.b); g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
  const merge = (gs) => { const n = gs.reduce((s, g) => s + g.attributes.position.count, 0), P = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
    for (const g of gs) { P.set(g.attributes.position.array, o * 3); C.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
    const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(P, 3)); m.setAttribute('color', new THREE.BufferAttribute(C, 3)); m.computeVertexNormals(); return m; };
  const Ico = (r) => new THREE.IcosahedronGeometry(r, 0);
  const hiG = merge([part(new THREE.CylinderGeometry(0.3, 0.55, 13, 5, 1, true), '#4a3b2c', 0, 6.5, 0), part(Ico(7.0), '#ffffff', 0, 15, 0, 1, 0.66, 1),
    part(Ico(5.3), '#e4ecdc', 3.8, 12.8, 1.6, 1, 0.72, 1), part(Ico(5.0), '#f2f5ea', -3.2, 13.4, -2.6, 1, 0.74, 1)]);
  const loG = merge([part(Ico(8.4), '#f4f6ee', 0, 13.6, 0, 1, 0.66, 1)]);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true }); mat.userData.grain = 1;
  mat.onBeforeCompile = (sh) => { sh.uniforms.uT = anim.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x * 0.043 + instanceMatrix[3].z * 0.061, sw = max(0.0, position.y - 8.0) * 0.022;
        transformed.x += sin(uT * 1.1 + ph) * sw; transformed.z += sin(uT * 0.83 + ph * 1.7) * sw * 0.7;
      #endif`); };
  const cells = new Map(), skip = mobile ? 2 : 1;
  for (let i = 0; i < N; i += skip) { const x = dv.getInt16(i * 8, true) / 2, y = dv.getInt16(i * 8 + 2, true) / 2, k = Math.floor(x / 400) + ',' + Math.floor(y / 400);
    if (pitAt?.(x, y) != null) continue;   // pohon di dalam galian pit dibuang
    (cells.get(k) || cells.set(k, []).get(k)).push(i); }
  const o = new THREE.Object3D(), c = new THREE.Color(), forest = [];
  for (const list of cells.values()) {
    const pair = [hiG, loG].map((g) => { const m = new THREE.InstancedMesh(g, mat, list.length); m.castShadow = m.receiveShadow = true; return m; });
    list.forEach((i, q) => { const b = i * 8, x = dv.getInt16(b, true) / 2, y = dv.getInt16(b + 2, true) / 2, sc = dv.getUint8(b + 4) / 100 * (mobile ? 1.15 : 1);
      o.position.set(x, heightAt(x, y) - 0.6, -y); o.rotation.set(0, (i * 2.399) % 6.283, 0); o.scale.set(sc, sc * (0.9 + (i % 7) * 0.035), sc); o.updateMatrix();
      c.setRGB(dv.getUint8(b + 5) / 255, dv.getUint8(b + 6) / 255, dv.getUint8(b + 7) / 255, THREE.SRGBColorSpace);
      for (const m of pair) { m.setMatrixAt(q, o.matrix); m.setColorAt(q, c); } });
    pair.forEach((m) => { m.computeBoundingSphere(); scene.add(m); });
    forest.push({ hi: pair[0], lo: pair[1], c: pair[0].boundingSphere.center });
  }
  // LOD per petak: dipanggil tiap render
  anim.lod = () => { for (const f of forest) { const near = camera.position.distanceTo(f.c) < 1100; f.hi.visible = near; f.lo.visible = !near; } };
}
INTRO.status('Memuat model 9 seksi pabrik');

// ---------- area: grup yaw + tilt mengikuti bidang platform ----------
const loader = new GLTFLoader().setRequestHeader({ 'Cache-Control': 'no-cache' });
const concrete = new THREE.MeshStandardMaterial({ color: '#cfcbc3', roughness: 0.92 });
const anchors = {};                     // tag/area -> Object3D penanda posisi pin
const PLANT = new Set(['1', '2', '3', '6', '7', '9']);   // plant proses: platform beton 2 m di atas tanah, selebar tapak rata; heap pad + kolam tetap 1 m (dasar ber-liner)
const glbLoads = [];
for (const id of ORDER) {
  const a = AREAS[id];
  const yaw = new THREE.Group(); yaw.position.set(a.cx, a.z ?? heightAt(a.cx, a.cy), -a.cy); yaw.rotation.y = THREE.MathUtils.degToRad(a.ang);
  const tilt = new THREE.Group(); tilt.rotation.z = Math.atan(a.gu || 0); tilt.rotation.x = Math.atan(a.gv || 0);
  yaw.add(tilt); scene.add(yaw); a.node = tilt;
  if (a.bbox) {   // platform beton (bbox lokal [u0, u1, v0, v1]): plant = seluruh tapak rata (bbox ∪ L x W, + 5 m, sama dengan export_data.py), lainnya = model + 5 m
    const [b0, b1, b2, b3] = a.bbox, pl = PLANT.has(id);
    const [u0, u1, v0, v1] = pl ? [Math.min(b0, -a.L / 2) - 5, Math.max(b1, a.L / 2) + 5, Math.min(b2, -a.W / 2) - 5, Math.max(b3, a.W / 2) + 5] : [b0 - 5, b1 + 5, b2 - 5, b3 + 5];
    a.slab = [u0, u1, v0, v1];
    const slab = new THREE.Mesh(new THREE.BoxGeometry(u1 - u0, 10, v1 - v0), concrete); slab.receiveShadow = slab.castShadow = true; slab.position.set((u0 + u1) / 2, -5.02, -(v0 + v1) / 2); slab.userData.floor = 1; tilt.add(slab);
    yaw.position.y += pl ? 2.0 : 1.0;
  }
  const top = new THREE.Object3D(); top.position.set(0, id === '9b' ? 30 : 45, 0); tilt.add(top); anchors['A' + id] = top;
  const tags = a.tags || [], cols = Math.ceil(Math.sqrt(tags.length * (a.L / Math.max(a.W, 1)))) || 1, rows = Math.ceil(tags.length / cols);
  tags.forEach((tag, k) => {            // posisi sementara: grid di dalam area (diganti manifest model nanti)
    const o = new THREE.Object3D();
    o.position.set(((k % cols) + 0.5) / cols * a.L * 0.8 - a.L * 0.4, 10, -(((k / cols | 0) + 0.5) / rows * a.W * 0.8 - a.W * 0.4));
    if (id === '9b') o.position.set(0, 12, 0);
    tilt.add(o); anchors[tag] = o;
  });
  if (id !== '9b') glbLoads.push(loader.loadAsync(`data/models/area_${id}.glb`).then((g) => { g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; [o.material].flat().forEach(grain); } }); a.glb = g.scene; tilt.add(g.scene); dirty = true; }).catch(() => placeholder(a)));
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
// ---------- penyambung antar-area dari tabel aliran MB v8: padatan -> conveyor bergaleri antar transfer tower, larutan/slurry -> pipa di koridor jalan ----------
// tinggi pipe rack di ruas dalam area: minimal h0, naik melewati puncak model yang dilalui (kotak batas tiap mesh, sampel tiap 4 m)
const boxCache = {}, linkMeshes = [], GALL = [], PIPES = [], RAMPS = new Map();   // GALL/PIPES/RAMPS: lintasan untuk animasi fx.js   // linkMeshes: pipa, galeri, tower (dipakai cek ruang kosong pos operator)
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
  const bars = [], sleepers = [], posts = [], S = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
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
  // alat yang anchornya di tengah medan sel (EW): pipa keluar dari ujung baris sel (Sculta x, y, z lokal area), bukan menembus sel
  const PORT = { 'ME-701': [-76.5, 0, 1] }, port = (tag) => PORT[tag] ? AREAS[EQ[tag].area].node.localToWorld(new THREE.Vector3(PORT[tag][0], PORT[tag][2], -PORT[tag][1])) : world(anchors[tag]);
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
  const corner = (id2, p, e, alt) => { const a = AREAS[id2], r = THREE.MathUtils.degToRad(a.ang), c = Math.cos(r), sn = Math.sin(r), L = (q) => { const dx = q.x - a.cx, dy = -q.z - a.cy; return [dx * c + dy * sn, -dx * sn + dy * c]; };
    const [up, vp] = L(p), [ue, ve] = L(e), [u, v] = alt ? [up, ve] : [ue, vp]; return new THREE.Vector3(a.cx + u * c - v * sn, 0, -(a.cy + u * sn + v * c)); };
  // rute siku dalam platform: belokan L (sumbu u dulu / v dulu) atau Z lewat lajur geser +-6..24 m (tetap di dalam platform).
  // Dipilih rak terendah (1 m tinggi = 40 m panjang), jadi pipa memutari tangki/gedung, tidak melintas di atasnya (mis. S-702 di atas FD-601).
  const bestRoute = (id2, p, e, h0) => { const a = AREAS[id2], r = THREE.MathUtils.degToRad(a.ang), c = Math.cos(r), sn = Math.sin(r), L = (q) => { const dx = q.x - a.cx, dy = -q.z - a.cy; return [dx * c + dy * sn, -dx * sn + dy * c]; };
    const G = (u, v) => new THREE.Vector3(a.cx + u * c - v * sn, 0, -(a.cy + u * sn + v * c)), [up, vp] = L(p), [ue, ve] = L(e), cand = [[corner(id2, p, e, 0)], [corner(id2, p, e, 1)]];
    for (const d of [6, 12, 18, 24, -6, -12, -18, -24]) { if (Math.abs(vp + d) < a.W / 2 - 3) cand.push([G(up, vp + d), G(ue, vp + d)]); if (Math.abs(up + d) < a.L / 2 - 3) cand.push([G(up + d, vp), G(up + d, ve)]); }
    return cand.map((mid) => { const P = [p, ...mid, e]; let h = h0, len = 0; for (let i = 1; i < P.length; i++) { h = Math.max(h, clearH(id2, P[i - 1], [P[i].x, -P[i].z], h0)); len += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z); }
      return [mid, h, h + len / 40]; }).sort((x, y) => x[2] - y[2])[0]; };
  // outlet di sisi alat: titik awal pipa digeser keluar dari kotak batas alat yang menapak lantai, menyusur sumbu platform terdekat (+2 m),
  // jadi riser dan pompa transfer (fx.js) berdiri di lantai di samping alat, bukan di tengah/atas alat
  const eqB = {}, eqBoxes = (id2) => eqB[id2] ??= (() => { const f = world(AREAS[id2].node).y, out = []; AREAS[id2].node.traverse((m) => { if (!m.isMesh || /^(pipa|header|rak|pagar|tembok|lampu|marka|jalan|kabel)/i.test(m.name)) return;
    const b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3()); if (sz.x < 120 && sz.z < 120 && b.max.y > f + 0.8 && b.min.y < f + 3) out.push(b); }); return out; })();
  const sideOut = (id2, p, e) => { const a = AREAS[id2], B = eqBoxes(id2), inside = (x, z) => B.some((b) => x > b.min.x - 0.3 && x < b.max.x + 0.3 && z > b.min.z - 0.3 && z < b.max.z + 0.3);
    if (!inside(p.x, p.z)) return p; const r = THREE.MathUtils.degToRad(a.ang), du = new THREE.Vector3(Math.cos(r), 0, -Math.sin(r)), dv = new THREE.Vector3(-Math.sin(r), 0, -Math.cos(r)); let best = null;
    for (const d of [du, du.clone().negate(), dv, dv.clone().negate()]) { let s0 = 0; while (s0 < 70 && inside(p.x + d.x * s0, p.z + d.z * s0)) s0 += 0.5; if (s0 >= 70) continue;
      let s1 = s0; while (s1 - s0 < 4 && !inside(p.x + d.x * s1, p.z + d.z * s1)) s1 += 0.5; const sc = s0 - ((e.x - p.x) * d.x + (e.z - p.z) * d.z > 0 ? 0.25 : 0);
      if (!best || sc < best[0]) best = [sc, d, s0 + Math.min(2, (s1 - s0) / 2)]; }
    return best ? p.clone().addScaledVector(best[1], best[2]) : p; };
  // titik di keliling tapak (tepi + 4 m + 1 m per slot) dari P ke Q lewat arah terpendek
  const perim = (id2, P, Q, k) => { const a = AREAS[id2], r = THREE.MathUtils.degToRad(a.ang), c = Math.cos(r), sn = Math.sin(r), hu = a.L / 2 + 4 + k, hv = a.W / 2 + 4 + k, per = 4 * (hu + hv);
    const lo = (p) => { const dx = p.x - a.cx, dy = -p.z - a.cy; return [dx * c + dy * sn, -dx * sn + dy * c]; }, gl = (u, v) => [a.cx + u * c - v * sn, a.cy + u * sn + v * c];
    const tOf = ([u, v]) => { const fu = Math.abs(u) / hu, fv = Math.abs(v) / hv; if (fu >= fv) { const vv = THREE.MathUtils.clamp(v, -hv, hv); return u > 0 ? hv + vv : 2 * hv + 2 * hu + hv - vv; } const uu = THREE.MathUtils.clamp(u, -hu, hu); return v > 0 ? 2 * hv + hu - uu : 4 * hv + 3 * hu + uu; };
    const at = (t) => { t = ((t % per) + per) % per; if (t < 2 * hv) return [hu, t - hv]; t -= 2 * hv; if (t < 2 * hu) return [hu - t, hv]; t -= 2 * hu; if (t < 2 * hv) return [-hu, hv - t]; t -= 2 * hv; return [-hu + t, -hv]; };
    let t0 = tOf(lo(P)), t1 = tOf(lo(Q)), dt = ((t1 - t0) % per + per) % per; if (dt > per / 2) dt -= per;
    const out = []; for (let i = 0, n = Math.max(2, Math.ceil(Math.abs(dt) / 6)); i <= n; i++) { const [x, y] = gl(...at(t0 + dt * i / n)); out.push(new THREE.Vector3(x, heightAt(x, y) + 0.95, -y)); if (i % 2) sleepers.push([new THREE.Vector3(x, heightAt(x, y) + 0.25, -y), Math.atan2(...gl(...at(t0 + dt * i / n + 1)).map((v, q) => v - [x, y][q]).reverse()) + Math.PI / 2, 1.6]); }
    return out; };
  for (const [id, s, A, B, seq] of pipes) {
    const p0 = port(s.src), p1 = port(s.dst), V3 = (x, y, z) => new THREE.Vector3(x, y, z), pts = [];
    const fl = (id2) => world(AREAS[id2].node).y, rd = (i, dir, k) => { const r = R2[i], o = side(r, k);
      const L = bridge(unloop(r.pts.map(([x, y], j) => { const [nx, ny] = nrm(r.pts, j); return Object.assign(V3(x + nx * o, bundleH(i, j) + 0.95, -(y + ny * o)), { j }); })), i, topsOf(i));
      return dir > 0 ? L : L.reverse(); };
    const legsR = seq.map(([i, dir, k]) => rd(i, dir, k));
    legsR.forEach((L) => { for (let j = 1; j < L.length - 1; j += 2) if (L[j].y - heightAt(L[j].x, -L[j].z) < 3) sleepers.push([new THREE.Vector3(L[j].x, L[j].y - 0.7, L[j].z), Math.atan2(L[j + 1].x - L[j - 1].x, L[j + 1].z - L[j - 1].z), 1.2]); });
    // dari alat: riser ke rak di atas lantai area, lalu ke titik awal koridor di tepi platform
    const e0 = legsR[0][0];
    if (A === '5b') { const q = crest(A, p0, e0); pts.push(V3(q.x, fl(A) + 0.3, q.z), V3(q.x, Math.max(e0.y, fl(A) + 2), q.z)); }   // kolam: hisap pompa di tepi
    else if (A === '5') pts.push(V3(p0.x, heightAt(p0.x, -p0.z) + 1, p0.z), ...perim(A, p0, e0, 0));   // heap: menyusur tanggul pad, tidak melintas di atas tumpukan
    else { const q = /^P-/.test(s.src) ? p0 : sideOut(A, p0, e0), [mid, hA] = bestRoute(A, q, e0, fl(A) + 7);
      pts.push(V3(p0.x, fl(A) + 1, p0.z), ...(q !== p0 ? [V3(q.x, fl(A) + 1, q.z)] : []), V3(q.x, hA, q.z), ...mid.map((c) => V3(c.x, hA, c.z)), V3(e0.x, hA, e0.z)); }
    legsR.forEach((L, j) => {
      if (j) pts.push(...bridge(perim(R2[seq[j][0]][seq[j][1] > 0 ? 'a' : 'b'], pts.at(-1), L[0], seq[j][2])));   // platform antara: menyusur tepi platform, tidak menyeberangi gedung
      pts.push(...L.filter((p, k) => k % 2 === 0 || k === L.length - 1));
    });
    const e1 = pts.at(-1);
    if (B === '5b') { const q = crest(B, p1, e1); pts.push(V3(q.x, Math.max(e1.y, fl(B) + 2), q.z), V3(q.x, fl(B) + 0.3, q.z)); }   // kolam: pipa berakhir di tepi, mencurah ke kolam
    else if (B === '5') pts.push(...perim(B, e1, p1, 0), V3(p1.x, heightAt(p1.x, -p1.z) + 1, p1.z));
    else { const [mid, hB] = bestRoute(B, p1, e1, fl(B) + 7); pts.push(V3(e1.x, hB, e1.z), ...mid.reverse().map((c) => V3(c.x, hB, c.z)), V3(p1.x, hB, p1.z), V3(p1.x, fl(B) + 1, p1.z)); }
    const r = THREE.MathUtils.clamp(0.12 + Math.sqrt(s.total) / 110, 0.15, 0.45);
    // ruas lurus panjang dipecah tiap 5 m supaya kurva tidak melengkung/melayang di antara titik yang berjauhan
    const dense = pts.flatMap((p, i) => { if (!i) return [p]; const q = pts[i - 1], n = Math.ceil(p.distanceTo(q) / 5); return Array.from({ length: n }, (_, t) => q.clone().lerp(p, (t + 1) / n)); });
    pts.length = 0; pts.push(...dense);
    // rak pipa tidak melendut: celah < 80 m di antara dua titik tinggi (jembatan jalan, rak platform) diisi setinggi sisi yang lebih rendah, tiang tiap ±10 m
    const sH = [0]; for (let i = 1; i < pts.length; i++) sH.push(sH[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const y0 = pts.map((q) => q.y); let lastPost = -1e9;
    for (let i = 1; i < pts.length - 1; i++) { let a = -Infinity, b = -Infinity;
      for (let j = i - 1; j >= 0 && sH[i] - sH[j] < 80; j--) a = Math.max(a, y0[j]); for (let j = i + 1; j < pts.length && sH[j] - sH[i] < 80; j++) b = Math.max(b, y0[j]);
      const f = Math.min(a, b); if (f > y0[i] + 0.3) { pts[i].y = f; if (sH[i] - lastPost > 10) { const g = heightAt(pts[i].x, -pts[i].z); posts.push([V3(pts[i].x, (f + g) / 2 - 0.3, pts[i].z), f - g - 0.3]); lastPost = sH[i]; } } }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.1), mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 3, r, 10), new THREE.MeshStandardMaterial({ color: tint(s.name), roughness: 0.45 }));
    PIPES.push({ id, curve, r, glow: flowColor(s.name), name: s.name });
    mesh.castShadow = mesh.receiveShadow = true; mesh.name = id; scene.add(mesh); linkMeshes.push(mesh);
  }
  // ---------- conveyor antar-area (aliran padatan MB v8): ruas lurus di antara transfer tower, seperti tata letak pabrik nyata ----------
  // Titik = koordinat lokal area (x, y Sculta, m); conveyor di dalam area sampai tower ada di GLB area. Belt masuk tiba di tower +9 m, belt keluar mulai +5 m.
  // Elemen ke-4 = 1: ujung tanpa tower (curah ke grasshopper heap pad, +2,2 m). Tower di tepi platform yang menghadap area tujuan.
  const CONV = { 'S-118': [['1', 78, 54], ['2', -127, 50]], 'S-209': [['2', 127, 78], ['3', -103, 62]], 'S-310': [['3', 146, 0], ['5', 642, 207], ['5', 640, 104, 1]] };
  const winM = new THREE.MeshStandardMaterial({ color: '#2b3440', roughness: 0.2, metalness: 0.6 }), roofM = new THREE.MeshStandardMaterial({ color: '#5d6166', roughness: 0.6, metalness: 0.4 });
  const site = ([id, x, y, end]) => { const a = AREAS[id], p = a.node.localToWorld(new THREE.Vector3(x, 0, -y)), s = a.slab;
    if (!s || x < s[0] || x > s[1] || y < s[2] || y > s[3]) p.y = heightAt(p.x, -p.z); return { p, end, yaw: THREE.MathUtils.degToRad(a.ang) }; };
  // transfer tower 5,4 x 5,4 m: rangka baja 2 tingkat + bracing silang, rumah head pulley berdinding cladding di +8-12 m
  const tower = ({ p, yaw }) => { const c = Math.cos(yaw), sn = Math.sin(yaw), W = (a, h, b) => new THREE.Vector3(p.x + a * c + b * sn, p.y + h, p.z - a * sn + b * c), k = 2.7, C = [[-k, -k], [k, -k], [k, k], [-k, k]];
    C.forEach(([a, b], i) => { const [a2, b2] = C[(i + 1) % 4]; bars.push([W(a, -0.5, b), W(a, 8, b), 0.2]);
      for (const h of [4, 8]) bars.push([W(a, h, b), W(a2, h, b2), 0.12]);
      for (const [h0, h1] of [[0, 4], [4, 8]]) bars.push([W(a, h0, b), W(a2, h1, b2), 0.06], [W(a2, h0, b2), W(a, h1, b), 0.06]); });
    const g = new THREE.Group(); g.position.copy(p); g.rotation.y = yaw;
    for (const [w, h, y, m] of [[6, 4, 10, cv.hood], [6.06, 0.7, 10.9, winM], [6.8, 0.3, 12.15, roofM], [6, 0.2, 8.05, cv.grate]]) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), m); o.position.y = y; o.castShadow = o.receiveShadow = true; g.add(o); }
    scene.add(g); linkMeshes.push(g); };
  // lantai efektif: terrain, atau puncak platform beton kalau titik di atas platform
  const floorAt = (x, z) => { let y = heightAt(x, -z); for (const id of ORDER) { const a = AREAS[id], s = a.slab; if (!s) continue; const q = a.node.worldToLocal(new THREE.Vector3(x, y, z));
    if (q.x > s[0] && q.x < s[1] && -q.z > s[2] && -q.z < s[3]) y = Math.max(y, a.node.localToWorld(q.setY(0)).y); } return y; };
  // profil tegak: ikut tanah + 4 m (rata-rata bergerak 80 m), >= 3 m di atas lantai, >= 7,5 m di atas badan jalan (truk); ujung disambung halus ke tinggi tower
  const profile = (P, Q, zP, zQ) => { const L = Math.hypot(Q.x - P.x, Q.z - P.z), n = Math.max(4, Math.ceil(L / 5)), fl = [], X = [], tg = [];
    for (let k = 0; k <= n; k++) { const x = P.x + (Q.x - P.x) * k / n, z = P.z + (Q.z - P.z) * k / n, g = floorAt(x, z), rz = roadZ(x, -z, -1, 0);
      X.push([x, z]); fl.push(Math.max(g + 3, rz === null ? -1e9 : rz + 7.5)); tg.push(Math.max(g + 4, rz === null ? -1e9 : rz + 7.5)); }
    let p = tg.map((_, k) => { let s = 0, c = 0; for (let q = -8; q <= 8; q++) if (tg[k + q] !== undefined) { s += tg[k + q]; c++; } return s / c; });
    const ss = (e) => e * e * (3 - 2 * e), bA = Math.min(L * 0.45, Math.max(25, Math.abs(zP - p[0]) / 0.18)), bB = Math.min(L * 0.45, Math.max(25, Math.abs(zQ - p[n]) / 0.18));
    p = p.map((v, k) => { const s = L * k / n, wA = 1 - ss(Math.min(1, s / bA)), wB = 1 - ss(Math.min(1, (L - s) / bB)); return v * (1 - wA) * (1 - wB) + zP * wA + zQ * wB; });
    for (let it = 0; it < 8; it++) p = p.map((v, k) => k === 0 || k === n ? v : Math.max(fl[k], (p[k - 1] + v + p[k + 1]) / 3));
    return X.map(([x, z], k) => new THREE.Vector3(x, p[k], z)); };
  // galeri belt conveyor bertruss (Warren, dalam 1,6 m, lebar 2,2 m): belt + muatan bijih di bawah hood setengah lingkaran, walkway berpagar di satu sisi, trestle tiap 18 m (tidak di badan jalan)
  const gallery = (pts, name) => {
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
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
    for (const f of fr(18).slice(1, -1)) {   // trestle bent: dua kaki + balok + silang kalau tinggi; ujung ditopang tower
      if (roadZ(f.p.x, -f.p.z, -1, 0) !== null) continue;
      const top = [at(f, -1.0, -1.7), at(f, 1.0, -1.7)], bot = top.map((q) => new THREE.Vector3(q.x, floorAt(q.x, q.z) - 0.3, q.z)), h = Math.min(top[0].y - bot[0].y, top[1].y - bot[1].y);
      if (h < 0.8) continue;
      bars.push([bot[0], top[0], 0.2], [bot[1], top[1], 0.2], [top[0], top[1], 0.15]);
      if (h > 4) bars.push([bot[0], top[1], 0.08], [bot[1], top[0], 0.08]);
    }
    GALL.push(fr(1).map((f) => at(f, -0.35, 0.6)));   // lintasan gumpalan bijih di belt (fx.js)
    grp.name = name; scene.add(grp); linkMeshes.push(grp);
  };
  for (const [id, seq] of Object.entries(CONV)) {
    const S = seq.map(site); S.forEach((t) => { if (!t.end) tower(t); });
    for (let i = 0; i < S.length - 1; i++) gallery(profile(S[i].p, S[i + 1].p, S[i].p.y + 5, S[i + 1].p.y + (S[i + 1].end ? 2.2 : 9)), id);
  }
  for (const [id, s] of Object.entries(D.streams)) { const A = area(s.src), B = area(s.dst);   // aliran padatan antar-area tanpa rute conveyor (cake ke TSF = truk)
    if (A && B && A !== B && s.total > 1 && s.solid / s.total > 0.7 && B !== '9b' && !CONV[id]) console.warn('conveyor tanpa rute', id); }
  const inst = (list, geo, mat, fn) => { const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D();
    list.forEach((x, i) => { fn(o, x); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); linkMeshes.push(m); };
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
// ---------- tiap seksi proses: pagar BRC 2,4 m di tepi platform, gerbang geser di tiap ujung jalan, ramp 10% dari jalan ke platform, pos operator di gerbang utama ----------
// ASUMSI tipikal pabrik tambang: tiap seksi berpagar (akses terbatas: asam, listrik, alat berat), satu pos 12 x 7 m untuk operator dan kepala seksi di gerbang
// yang menghadap kantor (jalur jalan terpendek dari area 0). Pos digeser sepanjang pagar sampai tidak menabrak alat, pipa atau galeri.
function buildPlantFences() {
  scene.updateMatrixWorld(true);
  const V = (x, y, z) => new THREE.Vector3(x, y, z), W = (a, u, v, y = 0) => a.node.localToWorld(V(u, y, -v));
  const dist = { '0': 0 }, via = {}, Q = new Set(D.roads.flatMap((r) => [r.a, r.b]));
  for (;;) { let u = null; for (const q of Q) if (dist[q] !== undefined && (u === null || dist[q] < dist[u])) u = q; if (u === null) break; Q.delete(u);
    for (const r of D.roads) { const v = r.a === u ? r.b : r.b === u ? r.a : null; if (v && dist[u] + r.L < (dist[v] ?? Infinity)) { dist[v] = dist[u] + r.L; via[v] = r; } } }
  const ends = {};
  for (const r of D.roads) for (const [id, rev] of [[r.a, false], [r.b, true]]) { if (!AREAS[id]?.slab || id === '0') continue; (ends[id] ??= []).push({ r, P: rev ? [...r.pts].reverse() : r.pts, main: via[id] === r }); }
  // panel BRC (jaring las 50 x 200 mm): tekstur kawat tegak rapat + kawat datar, mipmap membuat pagar jadi tirai tipis saat dilihat dari jauh
  const cvs = document.createElement('canvas'); cvs.width = 128; cvs.height = 256; const g2 = cvs.getContext('2d'); g2.fillStyle = '#fff';
  for (let x = 0; x < 128; x += 10.67) g2.fillRect(x, 0, 2, 256); for (let y = 4; y < 256; y += 21.3) g2.fillRect(0, y, 128, 3);
  const mt = new THREE.CanvasTexture(cvs); mt.wrapS = THREE.RepeatWrapping; mt.anisotropy = 8;
  const meshM = new THREE.MeshStandardMaterial({ color: '#a9b1b6', map: mt, transparent: true, alphaTest: 0.03, depthWrite: false, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.45 });
  const galv = new THREE.MeshStandardMaterial({ color: '#9aa1a6', roughness: 0.45, metalness: 0.6 });
  const pnl = [], uvs = [], idx = [], bars = [], H = 2.4;
  const panel = (a, p, q, y0 = 0, h = H) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 0.3) return; const b = pnl.length / 3;   // p, q = [u, v] lokal
    for (const [u, v, s] of [[...p, 0], [...q, L]]) for (const y of [y0, y0 + h]) { pnl.push(...W(a, u, v, y).toArray()); uvs.push(s / 0.6, (y - y0) / h); }
    idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); };
  const bar = (a, p, q, w, y0, y1 = y0) => bars.push([W(a, p[0], p[1], y0), W(a, q[0], q[1], y1), w]);
  const rampTop = new THREE.MeshStandardMaterial({ color: '#3b3d40', roughness: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 }), rampSide = new THREE.MeshStandardMaterial({ color: '#cfcbc3', roughness: 0.92, side: THREE.DoubleSide });
  const post = new THREE.Group(); post.name = 'pos';   // template pos operator, dibuat sekali lalu di-clone
  {
    const M = (c, r = 0.8, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }), wallM = M('#e8e6df'), glass = M('#2b3440', 0.15, 0.6), roofM = M('#33507a', 0.5, 0.3), grey = M('#b9b6ae', 0.9);
    const B = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); post.add(o); return o; };
    B(13, 0.35, 8.4, grey, 0, 0.175, 0.2); B(12, 3.2, 7, wallM, 0, 0.35 + 1.6, 0);
    B(10.4, 1.1, 7.06, glass, 0, 2.15, 0); B(12.06, 1.1, 5.6, glass, 0, 2.15, 0);
    B(1.0, 2.2, 0.08, M('#5b4a3a', 0.7), -3.5, 0.35 + 1.1, 3.52); B(3.2, 0.14, 1.8, roofM, -3.5, 2.95, 4.35);
    for (const x of [-5.4, -4.4]) B(0.85, 0.62, 0.32, M('#f1f1ee', 0.6), x, 0.8, -3.7);   // unit AC luar
    const sh = new THREE.Shape([new THREE.Vector2(-4.1, 0), new THREE.Vector2(4.1, 0), new THREE.Vector2(0, 1.5)]), rg = new THREE.ExtrudeGeometry(sh, { depth: 13, bevelEnabled: false });
    rg.translate(0, 0, -6.5); rg.rotateY(Math.PI / 2); const roof = new THREE.Mesh(rg, roofM); roof.position.y = 3.55; post.add(roof);
    post.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  }
  const sign = (a, id) => {   // papan nama seksi di gerbang utama: pita biru poster + nomor + nama
    const c = document.createElement('canvas'); c.width = 768; c.height = 256; const x = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    document.fonts.load('600 60px Poppins').finally(() => { x.fillStyle = '#fff'; x.fillRect(0, 0, 768, 256); x.fillStyle = '#0014d9'; x.fillRect(0, 0, 200, 256);
      x.fillStyle = '#fff'; x.font = '700 120px Poppins, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(id, 100, 132);
      x.fillStyle = '#111'; x.textAlign = 'left'; x.font = '600 52px Poppins, sans-serif'; const words = a.name.split(' '), lines = ['']; for (const w of words) { const s = (lines.at(-1) + ' ' + w).trim(); if (x.measureText(s).width > 520 && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = s; }
      lines.slice(0, 2).forEach((l, i) => x.fillText(l, 232, 128 + (i - (Math.min(2, lines.length) - 1) / 2) * 62)); t.needsUpdate = true; dirty = true; });
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }); };
  const rc = new THREE.Raycaster(), wb = new Map(), boxOf = (m) => wb.get(m) ?? wb.set(m, new THREE.Box3().setFromObject(m)).get(m);
  for (const [id, list] of Object.entries(ends)) {
    const a = AREAS[id], [u0, u1, v0, v1] = a.slab, U0 = u0 + 1, U1 = u1 - 1, V0 = v0 + 1, V1 = v1 - 1;
    const inS = ([u, v]) => u > u0 && u < u1 && v > v0 && v < v1;
    const open = { '+u': [], '-u': [], '+v': [], '-v': [] };   // bukaan per sisi: [pusat sepanjang sisi, setengah lebar]
    let mainGate = null;
    for (const e of list) {
      const L = e.P.map(([x, y]) => { const q = a.node.worldToLocal(V(x, heightAt(x, y), -y)); return [q.x, -q.z]; });
      const d0 = [L[0][0] - L[1][0], L[0][1] - L[1][1]], l0 = Math.hypot(...d0) || 1; L.unshift([L[0][0] + d0[0] / l0 * 15, L[0][1] + d0[1] / l0 * 15]);   // perpanjang 15 m ke dalam
      const k = L.findIndex((p, i) => i && inS(L[i - 1]) && !inS(p)); if (k < 0) { console.warn('jalan tidak menyentuh platform', id, e.r.a, e.r.b); continue; }
      const [pa, pb] = [L[k - 1], L[k]]; let t = 1; for (const [c, lo, hi] of [[0, u0, u1], [1, v0, v1]]) for (const lim of [lo, hi]) { const tt = (lim - pa[c]) / (pb[c] - pa[c]); if (tt >= 0 && tt < t && Math.abs(pb[c] - pa[c]) > 1e-9) t = tt; }
      const E = [pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t];
      const sd = [['+u', Math.abs(E[0] - u1)], ['-u', Math.abs(E[0] - u0)], ['+v', Math.abs(E[1] - v1)], ['-v', Math.abs(E[1] - v0)]].sort((x, y) => x[1] - y[1])[0][0];
      const c = sd[1] === 'u' ? E[1] : E[0], hw = e.r.w / 2 + 2;
      if (open[sd].some(([c2]) => Math.abs(c2 - c) < hw)) continue;   // dua jalan ke titik yang sama: satu gerbang
      open[sd].push([c, hw]); if (e.main) mainGate = { sd, c, hw };
      // ramp: dari 1,5 m di dalam platform turun ke badan jalan, kemiringan 10%; sisi beton sampai tanah
      const Ew = W(a, E[0], E[1]), slabTop = Ew.y, P = e.P, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
      let s0 = 0, best = 1e9; for (let i = 0; i < P.length - 1; i++) { const ax = P[i][0], ay = P[i][1], bx = P[i + 1][0], by = P[i + 1][1], l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1, tt = THREE.MathUtils.clamp(((Ew.x - ax) * (bx - ax) + (-Ew.z - ay) * (by - ay)) / l2, 0, 1), dd = Math.hypot(ax + (bx - ax) * tt - Ew.x, ay + (by - ay) * tt + Ew.z); if (dd < best) { best = dd; s0 = cum[i] + tt * Math.sqrt(l2); } }
      const at = (s) => { s = THREE.MathUtils.clamp(s, 0, cum.at(-1)); let i = cum.findIndex((c2) => c2 >= s); i = Math.max(1, i); const f = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return P[i - 1].map((v, q) => v + (P[i][q] - v) * f); };
      const rise = slabTop - at(s0)[2]; if (rise < 0.2) continue;
      const Lr = Math.max(10, rise / 0.1), pts = []; (RAMPS.get(e.r) || RAMPS.set(e.r, []).get(e.r)).push({ rev: e.P !== e.r.pts, s0, rise, Lr }); for (let s = -1.5; s <= Lr + 1e-6; s += 1) { const [x, y, z] = at(s0 + Math.max(0, s)), q = s < 0 ? [Ew.x + (Ew.x - at(s0 + 1)[0]) * -s, -Ew.z + (-Ew.z - at(s0 + 1)[1]) * -s] : [x, y];
        pts.push([q[0], q[1], s <= 0 ? slabTop + 0.03 : z + 0.13 + rise * (1 - s / Lr) * (1 - 0.13 / Math.max(rise, 0.13))]); }
      const hw2 = e.r.w / 2, pos = [], id2 = [], sp = [], si = [];
      pts.forEach(([x, y, z], i) => { const [xa, ya] = pts[Math.max(0, i - 1)], [xb, yb] = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(xb - xa, yb - ya) || 1, nx = -(yb - ya) / l, ny = (xb - xa) / l;
        for (const o of [hw2, -hw2]) pos.push(x + nx * o, z, -(y + ny * o));
        for (const o of [hw2, -hw2]) sp.push(x + nx * o, z, -(y + ny * o), x + nx * o, heightAt(x + nx * o, y + ny * o) - 0.6, -(y + ny * o));
        if (i) { const b = 2 * (i - 1); id2.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); const c2 = 4 * (i - 1); for (const o of [0, 2]) si.push(c2 + o, c2 + o + 4, c2 + o + 1, c2 + o + 1, c2 + o + 4, c2 + o + 5); } });
      for (const [pp, ii, m] of [[pos, id2, rampTop], [sp, si, rampSide]]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); g.setIndex(ii); g.computeVertexNormals();
        const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.castShadow = m === rampSide; scene.add(o); }
    }
    // pagar: tiap sisi dipotong bukaan gerbang; tiang tiap 2,4 m, rel atas, panel BRC
    const SIDES = { '-v': [[U0, V0], [U1, V0]], '+u': [[U1, V0], [U1, V1]], '+v': [[U1, V1], [U0, V1]], '-u': [[U0, V1], [U0, V0]] };
    for (const [sd, [A, B]] of Object.entries(SIDES)) {
      const ax = sd[1] === 'u' ? 1 : 0, lo = Math.min(A[ax], B[ax]), hi = Math.max(A[ax], B[ax]), pt = (c) => { const p = [...A]; p[ax] = c; return p; };
      const cuts = open[sd].map(([c, hw]) => [c - hw, c + hw]).sort((x, y) => x[0] - y[0]); let s = lo; const runs = [];
      for (const [c0, c1] of cuts) { if (c0 > s) runs.push([s, Math.min(c0, hi)]); s = Math.max(s, c1); } if (s < hi) runs.push([s, hi]);
      for (const [r0, r1] of runs) { panel(a, pt(r0), pt(r1), 0.05); bar(a, pt(r0), pt(r1), 0.03, H + 0.05); bar(a, pt(r0), pt(r1), 0.03, 0.08);
        const n = Math.max(1, Math.round((r1 - r0) / 2.4)); for (let i = 0; i <= n; i++) { const p = pt(r0 + (r1 - r0) * i / n); bar(a, p, p, i === 0 || i === n ? 0.07 : 0.04, -0.1, H + 0.15); } }
      // gerbang geser: dua tiang besar + daun gerbang terbuka sejajar pagar di sisi dalam, rel di lantai
      const inward = sd[0] === '+' ? -0.45 : 0.45, off = (p) => { const q = [...p]; q[1 - ax] += inward; return q; };
      for (const [c, hw] of open[sd]) {
        for (const cc of [c - hw, c + hw]) { const p = pt(cc); bar(a, p, p, 0.17, -0.1, 2.9); }
        const dir = c + 3 * hw + 0.3 <= hi ? 1 : -1, g0 = c + dir * (hw + 0.3), g1 = c + dir * (3 * hw + 0.2);
        panel(a, off(pt(g0)), off(pt(g1)), 0.2, 2.0); for (const y of [0.2, 2.2]) bar(a, off(pt(g0)), off(pt(g1)), 0.05, y); for (const gc of [g0, g1, (g0 + g1) / 2]) { const p = off(pt(gc)); bar(a, p, p, 0.05, 0.15, 2.25); }
      }
    }
    if (!mainGate) continue;
    // papan nama seksi di luar gerbang utama
    { const { sd, c, hw } = mainGate, ax = sd[1] === 'u' ? 1 : 0, out = sd[0] === '+' ? 1 : -1, fl = sd[1] === 'u' ? (out > 0 ? U1 : U0) : (out > 0 ? V1 : V0), sc = c + hw + 3.5;
      const uv = (al, ac) => ax ? [ac, al] : [al, ac], g = new THREE.Group(), m = sign(a, id), board = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.4, 0.12), [galv, galv, galv, galv, m, m]);
      board.position.y = 2.6; g.add(board); for (const x of [-1.7, 1.7]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.3, 0.12), galv); p.position.set(x, 1.65, 0); g.add(p); }
      const [pu, pv] = uv(sc, fl + out * 0.8); g.position.set(pu, 0, -pv); g.rotation.y = ax ? (out > 0 ? Math.PI / 2 : -Math.PI / 2) : (out > 0 ? 0 : Math.PI); g.traverse((o) => { o.castShadow = true; }); a.node.add(g); }
    // pos operator: cari tempat bebas di dalam pagar dekat gerbang utama (sampel sinar tiap 1,5 m ke model area + pipa/galeri), kalau tidak ada: di luar pagar di atas plinth beton
    const obs = []; a.glb?.traverse((m) => { if (m.isMesh) obs.push(m); }); linkMeshes.forEach((o) => o.traverse((m) => { if (m.isMesh) obs.push(m); }));
    const { sd, c, hw } = mainGate, ax = sd[1] === 'u' ? 1 : 0, out = sd[0] === '+' ? 1 : -1, fence = sd[1] === 'u' ? (out > 0 ? U1 : U0) : (out > 0 ? V1 : V0);
    const lo = ax ? V0 : U0, hi = ax ? V1 : U1, [hl, hd] = [7, 4.6], toUV = (al, ac) => ax ? [ac, al] : [al, ac];
    const free = (al, ac) => { const [cu, cv] = toUV(al, ac), [hu, hv] = ax ? [hd, hl] : [hl, hd];
      const bb = new THREE.Box3().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => W(a, cu + i * hu, cv + j * hv))); bb.min.y = -1e5; bb.max.y = 1e5;
      const cand = obs.filter((m) => boxOf(m).intersectsBox(bb)); if (!cand.length) return true;
      for (let i = -hu; i <= hu + 1e-6; i += 1.5) for (let j = -hv; j <= hv + 1e-6; j += 1.5) { const o = W(a, cu + i, cv + j, 80); rc.set(o, W(a, cu + i, cv + j, 0).sub(o).normalize());
        for (const h of rc.intersectObjects(cand, false)) if (a.node.worldToLocal(h.point.clone()).y > 0.45) return false; }
      return true; };
    let spot = null;
    for (let k = 0; k < 40 && !spot; k++) { const al = c + (k % 2 ? -1 : 1) * (hw + 2 + hl + Math.floor(k / 2) * 2.5), ac = fence - out * (6 + hd); if (al - hl < lo + 1 || al + hl > hi - 1) continue; if (free(al, ac)) spot = [al, ac, 0]; }
    if (!spot) for (let k = 0; k < 20 && !spot; k++) { const al = c + (k % 2 ? -1 : 1) * (hw + 6 + hl + Math.floor(k / 2) * 3), ac = fence + out * (14 + hd), [cu, cv] = toUV(al, ac), [hu, hv] = ax ? [hd, hl] : [hl, hd];
      const G = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([i, j]) => { const p = W(a, cu + i * hu, cv + j * hv); return heightAt(p.x, -p.z); }), p0 = W(a, cu, cv);
      if (Math.max(...G) - Math.min(...G) > 4) continue;
      if (D.roads.some((r) => r.pts.some(([x, y]) => Math.hypot(x - p0.x, y + p0.z) < r.w / 2 + 12))) continue;
      spot = [al, ac, Math.max(...G) + 0.4 - p0.y, Math.min(...G) - 0.6 - p0.y]; }
    if (!spot) { if (id !== '5b') console.warn('pos operator tidak muat', id); continue; }
    const [al, ac, dy, base] = spot, [cu, cv] = toUV(al, ac), b = post.clone(); b.position.set(cu, dy, -cv);
    b.rotation.y = ax ? (out > 0 ? Math.PI / 2 : -Math.PI / 2) : (out > 0 ? 0 : Math.PI);   // pintu menghadap pagar/gerbang
    if (base !== undefined) { const pl = new THREE.Mesh(new THREE.BoxGeometry(14, dy - base, 9.4), concrete); pl.position.set(cu, (dy + base) / 2, -cv); pl.rotation.y = b.rotation.y; pl.castShadow = pl.receiveShadow = true; a.node.add(pl); }
    a.node.add(b); const an = new THREE.Object3D(); an.position.set(cu, dy + 6, -cv); a.node.add(an); anchors['P' + id] = an;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pnl, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, meshM));
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), galv, bars.length), o = new THREE.Object3D(), Y = new THREE.Vector3(0, 1, 0), dv = new THREE.Vector3();
  bars.forEach(([p, q, w], i) => { dv.subVectors(q, p); o.position.copy(p).lerp(q, 0.5); const L = dv.length(); o.quaternion.setFromUnitVectors(Y, L > 1e-6 ? dv.normalize() : Y); o.scale.set(w * 2, Math.max(L, w * 2), w * 2); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
  im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
  dirty = true;
}
fetch('data/models/manifest.json', { cache: 'no-cache' }).then((r) => r.ok ? r.json() : null).then(async (man) => {
  // manifest (assets/build_manifest.py): areas[id].equipment[] = { tag, pos: [x, y, z_puncak] } lokal Sculta (Z-up) -> glTF (x, z, -y)
  if (!man) return;
  // alat yang dimodelkan di area lain dari seksi MB-nya (mis. PD-401 curing di pad heap 5): anchor pindah ke grup area modelnya
  for (const [aid, m] of Object.entries(man.areas || {})) for (const e of (m.equipment || [])) { const o = anchors[e.tag]; if (!o || !AREAS[aid]?.node) continue;
    AREAS[aid].node.add(o); o.userData.area = aid; o.position.set(e.pos[0], e.pos[2] + 3, -e.pos[1]); }
  const a0 = AREAS['0'], f0 = man.areas?.['0']?.equipment || [];
  a0.fac = f0.map((e) => { const o = new THREE.Object3D(); o.position.set(e.pos[0], e.pos[2] + 3, -e.pos[1]); a0.node.add(o); anchors['F' + e.tag] = o; return e; });
  if (curArea === '0') showArea('0');
  INTRO.status('Memuat model 9 seksi pabrik'); await Promise.allSettled(glbLoads); INTRO.status('Menyusun conveyor, pipa dan pagar');   // rak pipa (clearH) dan pos operator butuh model area yang sudah termuat
  buildLinks(); buildPlantFences();
  initFx({ scene, AREAS, D, anim, heightAt, GALL, PIPES, RAMPS, anchors });
  EXP = initExplore({ cover: (px) => { view.over = px; aimView(); }, scene, camera, controls, renderer, AREAS, EQ, D, anchors, anim, fly, world, setPins, fmt, esc, PIPES, set: () => (dirty = true),
    level: () => level, area: () => curArea, showSite, showArea, showEq });
  EXP.level(level, curArea, null);
  INTRO.ready();
  dirty = true;
}).catch((e) => console.error(e));

// ---------- kamera terbang ----------
let tw = null, EXP = null;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function fly(target, dist, polar = 0.9, az, dur = 1400) {
  const dir = az === undefined ? camera.position.clone().sub(controls.target).setY(0) : new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
  if (dir.lengthSq() < 1) dir.set(0.6, 0, 1);
  dist *= Math.max(1, 0.75 * innerHeight / innerWidth);   // layar portrait: mundur supaya objek muat lebar
  dir.normalize().multiplyScalar(dist * Math.sin(polar));
  tw = { d: dur, t0: performance.now(), p0: camera.position.clone(), q0: controls.target.clone(), p1: target.clone().add(dir).add(new THREE.Vector3(0, dist * Math.cos(polar), 0)), q1: target.clone() };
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
// HP: titik bidik kamera digeser ke tengah bagian layar yang tidak tertutup panel/kartu tur (view offset, beranimasi di loop render)
const view = { y: 0, to: 0, over: null };
const aimView = () => { view.to = desk.matches ? 0 : (view.over ?? sheet.offsetHeight - offOf(sheet.className)) / 2; dirty = true; };
const setSheet = (st) => { sheet.className = st; sheet.style.transform = desk.matches ? '' : `translateY(${offOf(st)}px)`; aimView(); };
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
    ...[['Rcamp', 'Ke Pinogu, 11,7 km garis lurus'], ['Rpit', 'Ke pit Sungai Mak']].filter(([k]) => anchors[k]).map(([key, nm]) => ({ key, cls: 'road', label: nm, html: esc(nm), go: null }))]);
  fly(new THREE.Vector3(-650, 600, -150), 2900, 0.95); controls.autoRotate = true; setSheet('peek'); body.scrollTop = 0; enter(); EXP?.level('site');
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
    fly(world(a.node), 420, 0.85); setSheet('half'); body.scrollTop = 0; enter(); EXP?.level('area', id); return;
  }
  body.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => showEq(b.dataset.t)));
  setPins(a.tags.map((t) => ({ key: t, cls: 'eq', label: `${t} ${EQ[t].name}`, html: t, go: () => showEq(t) })));
  fly(world(a.node), Math.max(a.L, a.W) * 1.25 + 180, 0.85); setSheet('half'); body.scrollTop = 0; enter(); EXP?.level('area', id);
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
  wire(tab); enter(); EXP?.level('eq', e.area, tag);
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
  camera.updateProjectionMatrix(); dirty = true; setSheet(sheet.className || 'peek');
  // view offset (lihat aimView) dihitung untuk ukuran layar lama: pasang ulang segera
  if (view.y >= 0.5) camera.setViewOffset(innerWidth, innerHeight, 0, view.y, innerWidth, innerHeight); else camera.clearViewOffset();
}
addEventListener('resize', resize); resize();
camera.position.set(2600, 3800, 3600); controls.target.set(300, 500, -200);
scene.traverse((o) => { if (o.isMesh) [o.material].flat().forEach(grain); });   // material buatan kode (platform, jalan, pipa, tanggul)
showSite();
renderer.setAnimationLoop((t) => {
  if (tw) {
    const k = Math.min(1, (t - tw.t0) / tw.d), s = ease(k);
    camera.position.lerpVectors(tw.p0, tw.p1, s); controls.target.lerpVectors(tw.q0, tw.q1, s); dirty = true;
    if (k >= 1) tw = null;
  }
  controls.update();
  // animasi: jam maju hanya saat tab terlihat; HP dibatasi ±30 fps
  if (anim.on && anim.fns.length && !(mobile && t - (anim.last ?? 0) < 30)) { const dt = Math.min(0.1, (t - (anim.last ?? t)) / 1000); anim.last = t; anim.t += dt; anim.uT.value = anim.t; for (const f of anim.fns) f(anim.t, dt); dirty = true; }
  if (view.y !== view.to) { view.y = Math.abs(view.to - view.y) < 0.5 ? view.to : view.y + (view.to - view.y) * 0.16; if (view.y < 0.5) camera.clearViewOffset(); else camera.setViewOffset(innerWidth, innerHeight, 0, view.y, innerWidth, innerHeight); dirty = true; }
  if (dirty) { aimSun(); anim.lod?.(); composer.render(); slow(t); updatePins(); dirty = false; }
});
