// Animasi dashboard 3D PT ABBA: material berjalan di conveyor, drum berputar, pusaran di tangki agitasi dan thickener, stacker heap berayun,
// crane tankhouse memanen katoda, truk di jalan angkut, permukaan kolam beriak, panah aliran di pipa (tombol Aliran).
// Semua posisi dari sumber model (assets/area_*.sculta, koordinat lokal area: x, y, z atas). Kecepatan dan siklus = ilustrasi, bukan hasil neraca.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), sst = (e) => e * e * (3 - 2 * e), clamp = THREE.MathUtils.clamp;
// keyframe [[t, a, b, ...], ...] dengan smoothstep; t di luar rentang ditahan di ujung
export const kf = (K, t) => { let i = K.length - 2; for (let k = 0; k < K.length - 1; k++) if (t < K[k + 1][0]) { i = k; break; }
  const a = K[i], b = K[i + 1], f = sst(clamp((t - a[0]) / (b[0] - a[0] || 1), 0, 1)); return a.slice(1).map((v, j) => v + (b[j + 1] - v) * f); };

// conveyor di dalam area (tools: regex conv() di assets/area_*.sculta): [nama, x1, y1, z1, x2, y2, z2], arah aliran 1 -> 2
const CONVS = { 1: [['ME101', -70, -25, 1.45, -59, -25, 1.45], ['CV101', -37, -25, 2, -8, -25, 6.5], ['CV102', 4, -31, 2, 34, -38, 9], ['CV103', 46, -2, 2, 4, -6, 6], ['CV104', 6, -17, 1.5, 71, 12, 22], ['conv_ke_area2', 78, 10, 2, 78, 54, 9]],
  2: [['conv_dari_area1', -127, 50, 5, -114, 50, 7], ['CV201', -58, 50, 2, -40, 78, 6], ['conv_ke_area3', -40, 78, 6, 127, 78, 9], ['conv_cake', 88, 20, 2, 110, 8, 7]],
  3: [['conv_dari_area2', -103, 62, 5, -103, 4, 10], ['conv_ag_a', -100, 2, 9, -88, 15, 6], ['conv_ag_b', -100, -2, 9, -88, -15, 6], ['conv_keluar_a', -72, 15, 2, -45, 0, 6], ['conv_keluar_b', -72, -15, 2, -45, 0, 6], ['CV301', -45, 0, 6, 146, 0, 9]] };

// jenis aliran pipa antar-seksi (warna panah + legenda), dicocokkan dari nama aliran MB
export const FLOW = [[/(?!)/, '#f2b25c', 'Padatan (conveyor, screw)'], [/^O2|udara/i, '#d4a6ff', 'Gas (O₂, udara)'], [/PLS/, '#38e0c8', 'PLS'], [/lektrolit/, '#5aa9ff', 'Elektrolit'], [/^Asam/, '#ffcf3a', 'Asam sulfat'],
  [/lurry|Cake|Bleed/, '#e0954f', 'Slurry, cake, bleed'], [/Air/, '#b9d4ff', 'Air proses'], [/./, '#9be07a', 'Raffinate, filtrat, larutan lain']];
export const flowColor = (name) => FLOW.find(([re]) => re.test(name))[1];
// pipa yang ada di model area (assets/area_*.sculta, koordinat lokal x, y, z): [stream MB, titik dari hulu ke hilir]
const INNER_P = { 2: [['S-215', [[-2, -60, 1], [8, -60, 1], [8, -50, 21]]], ['S-217', [[60, -16, 2], [60, -38, 2], [60, -38, 21], [60, -48.8, 21]]]],
  3: [['S-303', [[-95, -48, 1], [-82, -40, 1], [-82, -17, 5]]], ['S-308', [[-60, -40, 1], [-74, -30, 1], [-74, -17, 5]]], ['S-306', [[-60, 50, 3], [-72, 30, 5], [-86, 17, 6]]]],
  5: [['S-501', [[634, 150, 1.4], [570, 150, 7.4], [-510, 150, 7.4]]], ['S-501', [[570, -150, 7.4], [-510, -150, 7.4]]], ['S-504', [[640, -185, 0.5], [-648, -185, 0.5]]]],
  '5b': [['S-510', [[-120, 110, 3.5], [-60, 110, 3.5]]], ['S-512', [[-5, 4, 1], [-5, -6, 1], [118, -6, 1]]], ['S-605', [[118, 6, 1], [60, 6, 1], [60, 15, 3.5]]]],
  6: [['S-602', [[8.6, -48, 6.2], [8.6, 30, 6.2], [29, 30, 6.2], [29, 30, 4]]], ['S-609', [[7.4, 48, 6.2], [7.4, -48, 6.2]]]],
  7: [['S-703', [[-32, 30, 1], [-25, 30, 1], [-25, 19, 3], [-25, 12, 3]]]],
  9: [['S-903', [[22, 6, 1], [10, 4, 1], [0, 4, 6]]], ['S-904', [[0, 6, 1], [0, -30, 1], [58, -30, 1]]]] };

export function initFx({ scene, AREAS, D, anim, heightAt, GALL, PIPES, RAMPS, anchors }) {
  scene.updateMatrixWorld(true);
  const S2L = (x, y, z) => V(x, z, -y), L2W = (id, x, y, z) => AREAS[id].node.localToWorld(S2L(x, y, z));
  const M = (color, roughness = 0.7, metalness = 0, extra = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }); m.userData.grain = 1; return m; };
  const fns = anim.fns, box = (g, w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const cyl = (g, r, h, x, y, z, m, rx = 0, rz = 0, seg = 16) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; g.add(o); return o; };
  // pemindah ke dalam induk: posisi dunia -> lokal induk (grup baru di dalam GLB yang mungkin bernode transform)
  const pivotIn = (par, w) => { const g = new THREE.Group(); par.updateMatrixWorld(true); g.position.copy(par.worldToLocal(w.clone())); par.add(g); return g; };

  // ---------- material di belt: gumpalan bijih bergerak 2,2 m/s di atas muatan statis ----------
  const belts = [], seg = (a, b) => { const n = Math.max(1, Math.round(a.distanceTo(b))); return Array.from({ length: n + 1 }, (_, i) => a.clone().lerp(b, i / n)); };
  for (const [id, list] of Object.entries(CONVS)) if (AREAS[id]?.node) for (const [, x1, y1, z1, x2, y2, z2] of list) belts.push(seg(L2W(id, x1, y1, z1 + 0.62), L2W(id, x2, y2, z2 + 0.62)));
  const D6 = THREE.MathUtils.degToRad(6), dg = THREE.MathUtils.degToRad(-98.3), dh = [Math.cos(dg), Math.sin(dg)];
  if (AREAS['5']?.node) for (const f of [0.17, 0.5, 0.83]) { const cx = 640 - 14 * f, cy = 100 - 96 * f, hl = 15 * Math.cos(D6), hz = 15 * Math.sin(D6);   // grasshopper heap: naik ke arah stacker
    belts.push(seg(L2W('5', cx - hl * dh[0], cy - hl * dh[1], 2.8 - hz + 0.55), L2W('5', cx + hl * dh[0], cy + hl * dh[1], 2.8 + hz + 0.55))); }
  for (const P of GALL) belts.push(P);
  const lumpG = new THREE.DodecahedronGeometry(0.2, 0), lumpM = M('#6e4f37', 0.95);
  const lumps = []; belts.forEach((P, b) => { for (let s = 0; s < P.length - 1; s += 0.95) lumps.push([b, s + Math.random() * 0.4, Math.random() * 6.28, 0.7 + Math.random() * 0.7]); });
  const LM = new THREE.InstancedMesh(lumpG, lumpM, lumps.length); LM.castShadow = true; LM.frustumCulled = false; scene.add(LM); anim.lumps = LM;
  const o3 = new THREE.Object3D(), tv = new THREE.Vector3();
  fns.push((t) => { lumps.forEach(([b, s0, r, sc], i) => { const P = belts[b], L = P.length - 1, s = (s0 + t * 2.2) % L, k = Math.floor(s);
    tv.copy(P[k]).lerp(P[Math.min(L, k + 1)], s - k); o3.position.copy(tv); o3.rotation.set(r, r * 1.7, 0); o3.scale.setScalar(sc); o3.updateMatrix(); LM.setMatrixAt(i, o3.matrix); });
    LM.instanceMatrix.needsUpdate = true; });

  // ---------- drum scrubber (ME-201) dan drum aglomerasi (AG-301): garis las/lifter di cangkang supaya putaran terlihat ----------
  const stripeM = M('#3a3d40', 0.6, 0.4);
  for (const [id, x, y, r, l, w, nm] of [['2', -104, 60, 2.5, 12, 1.2, 'ME201a'], ['2', -104, 40, 2.5, 12, 1.2, 'ME201b'], ['3', -80, 15, 2, 12, 1.0, 'AG301a'], ['3', -80, -15, 2, 12, 1.0, 'AG301b']]) {
    if (!AREAS[id]?.node) continue; const g = new THREE.Group(); g.name = nm + '_fx'; g.position.copy(S2L(x, y, r + 1.7)); AREAS[id].node.add(g);
    for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5, b = box(g, l * 0.82, 0.08, 0.35, 0, Math.cos(a) * (r + 0.03), Math.sin(a) * (r + 0.03), stripeM); b.rotation.x = a; }
    fns.push((t) => { g.rotation.x = t * w; });
  }

  // ---------- pusaran permukaan: tangki leach fines TK-201 (6), tangki netralisasi FD-901 (2), jejak rake thickener CL-201 ----------
  const swirl = (arms, curl, wdt, a) => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.translate(128, 128); x.strokeStyle = `rgba(255,255,255,${a})`; x.lineWidth = wdt; x.lineCap = 'round';
    for (let k = 0; k < arms; k++) { x.beginPath(); for (let r = 6; r < 124; r += 2) { const t = k * 2 * Math.PI / arms + r * curl; r === 6 ? x.moveTo(r * Math.cos(t), r * Math.sin(t)) : x.lineTo(r * Math.cos(t), r * Math.sin(t)); } x.stroke(); }
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx; };
  const sw = swirl(6, 0.032, 5, 0.55), rake = swirl(2, 0.002, 3, 0.35);
  const disc = (id, x, y, z, r, tex, color, w, nm) => { if (!AREAS[id]?.node) return; const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48), M(color, 0.25, 0, { map: tex, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.copy(S2L(x, y, z)); m.renderOrder = 2; m.name = nm + '_fx'; AREAS[id].node.add(m); fns.push((t) => { m.rotation.z = -t * w; }); };
  for (let i = 0; i < 6; i++) disc('2', 12 + i * 21.5, -50, 19.27, 9.5, sw, '#e3d6bf', 0.6 + i * 0.03, 'TK201');
  for (const x of [-20, 0]) disc('9', x, 10, 6.77, 3.3, sw, '#eef0ee', 0.9, 'FD901');
  disc('2', -35, -52, 5.78, 26.6, rake, '#dfe9e2', 0.07, 'CL201');

  // ---------- stacker radial SK-401 di heap: berayun ±20° di sekitar poros (628, 0), lengkap dengan bijih di boom ----------
  const a5 = AREAS['5'], sk = []; a5?.glb?.traverse((m) => { if (m.isMesh && /^SK401/.test(m.name)) sk.push(m); });
  if (sk.length) { const piv = pivotIn(sk[0].parent, a5.node.localToWorld(S2L(628, 0, 0.6))); piv.name = 'SK401_pivot'; sk.forEach((m) => piv.attach(m));
    const n = 40, SM = new THREE.InstancedMesh(lumpG, lumpM, n); piv.add(SM); const base = piv.position.clone();
    fns.push((t) => { piv.rotation.y = 0.35 * Math.sin(t * 2 * Math.PI / 70);
      for (let i = 0; i < n; i++) { const u = ((i / n + t * 2.2 / 45) % 1), d = u * 43.6; o3.position.set(-d, 1.6 + u * 10.9 + 0.62, 0); o3.rotation.set(i, i * 1.3, 0); o3.scale.setScalar(0.8 + (i % 3) * 0.25); o3.updateMatrix(); SM.setMatrixAt(i, o3.matrix); }
      SM.instanceMatrix.needsUpdate = true; }); void base; }

  // ---------- overhead crane tankhouse (rel di y ±16,8, z 10,8): panen katoda dari sel EW ke area stripping ----------
  if (AREAS['7']?.node) {
    const ylw = M('#f2b705', 0.55, 0.3), dk = M('#2b2d30', 0.7, 0.4), cu = M('#c8784a', 0.35, 0.8), crane = new THREE.Group(); crane.name = 'ME702_fx'; AREAS['7'].node.add(crane);
    for (const s of [-0.75, 0.75]) box(crane, 0.5, 1.3, 35.2, s, 11.45, 0, ylw);   // dua girder jembatan
    for (const s of [-1, 1]) box(crane, 3.2, 0.9, 1.1, 0, 11.25, s * 16.8, dk);      // end truck di atas rel
    const trol = new THREE.Group(); crane.add(trol); box(trol, 2.6, 1.0, 2.4, 0, 12.6, 0, dk);
    const rope = box(trol, 0.06, 1, 0.06, 0, 0, 0, dk), hook = new THREE.Group(); trol.add(hook);
    box(hook, 3.2, 0.25, 1.4, 0, 1.25, 0, ylw); for (let k = 0; k < 7; k++) box(hook, 0.05, 1.05, 1.0, -1.35 + k * 0.45, 0.6, 0, cu);   // rak katoda
    const K = [[0, -20, 8, 2.4], [4, -20, 8, 2.4], [9, -20, 8, 7.2], [19, 52, -4, 7.2], [23, 52, -4, 2.4], [29, 52, -4, 2.4], [33, 52, -4, 7.2], [42, -48, -8, 7.2], [46, -48, -8, 2.4], [52, -48, -8, 2.4], [56, -48, -8, 7.2], [66, -20, 8, 7.2], [70, -20, 8, 2.4]];
    fns.push((t) => { const [x, y, z] = kf(K, t % 70); crane.position.set(x, 0, 0); trol.position.z = -y; hook.position.y = z; rope.scale.y = 12.1 - (z + 1.4); rope.position.y = (12.1 + z + 1.4) / 2; });
  }

  // ---------- interior sel EW (tampilan 'masuk gedung'): atap + dinding kaca memudar dan terangkat, pelat katoda (-) dan anoda (+) terendam elektrolit,
  // arus DC seri antar-sel (garis kuning berjalan), gelembung O2 di anoda. Sel di x = -74 + 1,45i, baris y = ±8 (area_7.sculta), pelat per sel digambar 30 + 31
  // (separuh dari 60 katoda desain A8) sama dengan batang penggantung di model. Warna katoda berubah dari stainless ke tembaga mengikuti siklus plating (anim.ewF).
  anim.ewF = 0;
  if (AREAS['7']?.node) {
    const a7 = AREAS['7'].node, cells = [];
    for (let i = 0; i < 78; i++) cells.push([-74 + i * 1.45, 8]); for (let i = 0; i < 77; i++) cells.push([-74 + i * 1.45, -8]);
    const shell = []; AREAS['7'].glb?.traverse((o) => { if (o.isMesh && /^(atap|dinding_atas|dinding_finishing)$/.test(o.name)) { o.material = o.material.clone(); shell.push([o, o.material.opacity, o.position.y]); } });
    const inner = new THREE.Group(); inner.name = 'ME701_inside_fx'; inner.visible = false; a7.add(inner);
    const plate = new THREE.BoxGeometry(1.0, 1.0, 0.02), cMat = M('#b9c0c6', 0.35, 0.85), aMat = M('#3b3f44', 0.6, 0.6);
    const cat = new THREE.InstancedMesh(plate, cMat, cells.length * 30), an = new THREE.InstancedMesh(plate, aMat, cells.length * 31), o3 = new THREE.Object3D();
    let ci = 0, ai = 0;
    for (const [x, y] of cells) { for (let k = 0; k < 30; k++) { o3.position.copy(S2L(x, y - 3.0 + 0.2 * k, 3.85)); o3.updateMatrix(); cat.setMatrixAt(ci++, o3.matrix); }
      for (let k = 0; k < 31; k++) { o3.position.copy(S2L(x, y - 3.1 + 0.2 * k, 3.82)); o3.scale.set(0.92, 0.96, 1); o3.updateMatrix(); an.setMatrixAt(ai++, o3.matrix); o3.scale.set(1, 1, 1); } }
    inner.add(cat, an);
    // busbar seri: baris +8 mengalir ke +x, baris -8 kembali ke -x (loop dari rectifier RC-701)
    const bar = (y, dir) => { const g = new THREE.PlaneGeometry(113.5, 0.35); g.rotateX(-Math.PI / 2); const m = new THREE.MeshBasicMaterial({ color: '#ffd23a', transparent: true, depthWrite: false, fog: false });
      m.onBeforeCompile = (sh) => { sh.uniforms.uT = anim.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vX;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvX = position.x;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT; varying float vX;').replace('#include <color_fragment>', `#include <color_fragment>
          float d = fract(vX * ${(dir / 4).toFixed(3)} - uT * 1.2); diffuseColor.a = 0.25 + 0.75 * smoothstep(0.0, 0.1, d) * (1.0 - smoothstep(0.3, 0.45, d));`); };
      const o = new THREE.Mesh(g, m); o.position.copy(S2L(-74 + 77 * 1.45 / 2, y, 4.66)); o.renderOrder = 4; inner.add(o); };
    for (const y of [8, -8]) for (const e of [-3.35, 3.35]) bar(y + e, y > 0 ? 1 : -1);
    // gelembung O2 di permukaan pelat anoda: naik dari z 3,4 ke 4,3 lalu ulang
    const bp = [], bph = [];
    for (const [x, y] of cells) for (let k = 0; k < 8; k++) { const p = S2L(x + (Math.random() - 0.5) * 0.9, y - 3.1 + 0.2 * Math.floor(Math.random() * 31) + 0.012, 3.4); bp.push(p.x, p.y, p.z); bph.push(Math.random()); }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute('aPh', new THREE.Float32BufferAttribute(bph, 1));
    const bm = new THREE.PointsMaterial({ color: '#f2fbff', size: 2.5, sizeAttenuation: false, transparent: true, depthWrite: false });
    bm.onBeforeCompile = (sh) => { sh.uniforms.uT = anim.uT;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; attribute float aPh; varying float vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = fract(uT * 0.6 + aPh); transformed.y += vF * 0.9;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vF;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= sin(vF * 3.1416) * 0.9;'); };
    const bub = new THREE.Points(bg, bm); bub.renderOrder = 3; inner.add(bub);
    // siklus plating 14 s = 7 hari (lihat explore.js), katoda stainless -> tembaga; tampilan dalam: 0 = tertutup, 1 = atap terbuka
    const cS = new THREE.Color('#b9c0c6'), cC = new THREE.Color('#b8693f'), st = { k: 0, to: 0 };
    anim.ewInside = (on) => { st.to = on ? 1 : 0; };
    fns.push((t, dt) => { anim.ewF = (t % 14) / 14;
      if (st.k !== st.to) { st.k = Math.abs(st.to - st.k) < 0.01 ? st.to : st.k + (st.to - st.k) * Math.min(1, dt * 3);
        for (const [o, op, y0] of shell) { o.material.opacity = op * (1 - st.k); o.visible = st.k < 0.98; o.position.y = y0 + 8 * st.k; }
        inner.visible = st.k > 0.02; }
      if (inner.visible) cMat.color.copy(cS).lerp(cC, Math.min(1, anim.ewF / 0.6) * (anim.ewF < 0.97 ? 1 : 0)); });
  }

  // ---------- air kolam (PLS, raffinate, event, air proses), overflow thickener, organik settler SX, elektrolit sel EW: normal bergelombang + kilau matahari bergerak ----------
  // elektrolit EW tembus pandang supaya pelat anoda/katoda yang terendam terlihat saat atap tankhouse dibuka
  const water = (src) => { const m = M(src.color, 0.06, 0.05, src.name === 'elektrolit' ? { transparent: true, opacity: 0.5, depthWrite: false } : {}); m.onBeforeCompile = (sh) => { sh.uniforms.uT = anim.uT;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWq;').replace('#include <project_vertex>', '#include <project_vertex>\nvWq = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWq; uniform float uT;').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 q = vWq.xz; float t = uT;
        vec2 g = vec2(cos(q.x * 0.21 + t * 1.1) * 0.6 + cos((q.x + q.y) * 0.13 - t * 0.8) * 0.5 + cos(q.x * 0.73 - q.y * 0.41 + t * 1.9) * 0.3,
                      cos(q.y * 0.19 - t * 0.9) * 0.6 + cos((q.x - q.y) * 0.11 + t * 0.7) * 0.5 + cos(q.y * 0.67 + q.x * 0.37 - t * 1.6) * 0.3);
        normal = normalize((viewMatrix * vec4(normalize(vec3(-g.x * 0.07, 1.0, -g.y * 0.07)), 0.0)).xyz);`); };
    return m; };
  const wcache = new Map();
  for (const a of Object.values(AREAS)) a.glb?.traverse((o) => { if (!o.isMesh || !/^(air_|overflow|organik|elektrolit|larutan_pls)/.test(o.material?.name || '')) return;
    o.material = wcache.get(o.material.name) ?? wcache.set(o.material.name, water(o.material)).get(o.material.name); o.receiveShadow = true; });

  // ---------- irigasi drip di puncak heap (gamtek PD-501 v3: drip 7 L/jam/m², header di y = 150, puncak sel rinse + leach x -570..570, y ±156, z = 7,2) ----------
  // Satu bidang shader di atas puncak: lateral tiap 10 m (nyata ±0,6-1 m, dijarangkan supaya terbaca dari jauh) dengan pita basah,
  // denyut biru = larutan bergerak dari header, titik berkedip = emitter menetes. Lebar garis minimal ±1 px (fwidth) supaya tetap tampak saat zoom out.
  if (AREAS['5']?.node) {
    const g = new THREE.PlaneGeometry(1140, 306); g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, fog: false });
    m.onBeforeCompile = (sh) => { sh.uniforms.uT = anim.uT;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP; varying float vD;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvP = vec2(position.x, -position.z); vD = -mvPosition.z;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform float uT; varying vec2 vP; varying float vD;
        float hs(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        // vis: garis + tetesan hanya tampil kalau jarak lateral di layar cukup lebar (>±6 px); kalau tidak, menyatu jadi warna rata (dulu: seluruh heap biru)
        vec2 fw = fwidth(vP); float aa = max(fw.x, fw.y), vis = 1.0 - smoothstep(0.7, 1.6, aa);
        float k = floor(vP.x / 10.0), dx = abs(vP.x - (k * 10.0 + 5.0)), w = max(0.1, fw.x * 0.6);
        float dx4 = abs(mod(vP.x + 15.0, 40.0) - 20.0), vis4 = 1.0 - smoothstep(3.0, 6.5, aa);   // dari jauh: tiap lateral ke-4 saja (40 m), denyutnya tetap terbaca
        float line = max((1.0 - smoothstep(w, w + fw.x, dx)) * vis, (1.0 - smoothstep(w, w + fw.x, dx4)) * vis4), wet = mix(0.3, 1.0 - smoothstep(0.5, 2.2, dx), vis);   // pita tanah lembap, dari jauh = rata-ratanya
        float along = 153.0 - vP.y,   // jarak dari header (y = 150 Sculta; bidang berpusat di y = -3)
        d = fract(along / 18.0 - uT * 0.45 + hs(vec2(k, 1.0)) * 0.3), pu = smoothstep(0.0, 0.06, d) * (1.0 - smoothstep(0.18, 0.3, d));
        float ey = floor(along / 12.0), de = length(vec2(dx, along - ey * 12.0 - 6.0)), r = max(0.3, 1.1 * aa), drop = (1.0 - smoothstep(r, r * 1.6, de)) * pow(fract(uT * 0.7 + hs(vec2(k, ey))), 12.0) * 0.8 * vis;
        float far = 1.0 - smoothstep(2400.0, 3400.0, vD);
        vec3 c = mix(vec3(0.13, 0.08, 0.05), mix(vec3(0.04, 0.04, 0.045), vec3(0.3, 0.72, 1.0), pu), line);   // tanah lembap -> pipa HDPE hitam -> denyut larutan
        diffuseColor.rgb = mix(c, vec3(0.75, 0.92, 1.0), drop);
        diffuseColor.a = (wet * 0.3 + line * (0.6 + 0.4 * pu) + drop) * far;`); };
    const o = new THREE.Mesh(g, m); o.position.copy(S2L(0, -3, 7.24)); o.renderOrder = 2; o.name = 'PD501_drip_fx'; AREAS['5'].node.add(o);
  }

  // ---------- panah aliran di pipa antar-area (tombol Aliran): warna per jenis larutan, bergerak searah aliran MB ----------
  const ac = document.createElement('canvas'); ac.width = 128; ac.height = 32; const ax = ac.getContext('2d'); ax.fillStyle = '#fff';
  // pola komet 1D (tidak bergantung keliling tube): pita dasar redup, ekor memudar, kepala terang di hilir. Bentuk chevron 2D hilang saat dibungkus ke tube.
  for (let x = 0; x < 128; x++) { ax.globalAlpha = x < 34 ? 0.22 : x < 100 ? 0.22 + 0.78 * ((x - 34) / 66) ** 1.6 : x < 110 ? 1 : 0.22; ax.fillRect(x, 0, 1, 32); } ax.globalAlpha = 1;
  const arrowTex = new THREE.CanvasTexture(ac); arrowTex.wrapS = THREE.RepeatWrapping; arrowTex.anisotropy = 4;
  // tube panah menebal sebanding jarak kamera (vertex shader): dari jarak tur 300-1.500 m tetap ±7 px, dari dekat kembali ke radius asli
  const arrow = (curve, r, col, seg) => { const L = curve.getLength(), tx = arrowTex.clone(); tx.repeat.set(L / 12, 1); tx.needsUpdate = true;
    const g = new THREE.TubeGeometry(curve, seg ?? Math.ceil(L / 2), r, 8), { tubularSegments: T, radialSegments: R } = g.parameters, ctr = new Float32Array((T + 1) * (R + 1) * 3);
    for (let i = 0; i <= T; i++) { const q = curve.getPointAt(i / T); for (let j = 0; j <= R; j++) ctr.set([q.x, q.y, q.z], (i * (R + 1) + j) * 3); }   // urutan vertex = TubeGeometry
    g.setAttribute('ctr', new THREE.BufferAttribute(ctr, 3));
    const mat = new THREE.MeshBasicMaterial({ map: tx, color: col, transparent: true, depthWrite: false, fog: false });
    mat.onBeforeCompile = (sh) => { sh.uniforms.uW = { value: 0.0045 / r };
      sh.vertexShader = 'attribute vec3 ctr;\nuniform float uW;\n' + sh.vertexShader.replace('#include <begin_vertex>', 'float kk = clamp(distance((modelMatrix * vec4(ctr, 1.0)).xyz, cameraPosition) * uW, 1.0, 14.0);\nvec3 transformed = ctr + (position - ctr) * kk;'); };
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.visible = false; m.renderOrder = 3; scene.add(m); return { m, tx, col }; };
  const flows = PIPES.map((p) => ({ ...arrow(p.curve, p.r + 0.09, p.glow), id: p.id }));   // .ar diisi setelah areaOf tersedia
  // di dalam area: (1) pipa yang ada di model, (2) conveyor dalam area, (3) busur penanda antar-alat untuk aliran MB yang tidak punya pipa/conveyor di model
  // (busur = penanda arah seperti di PFD, bukan pipa nyata; padatan lewat chute/conveyor sudah ditandai di (2))
  const SOLID = FLOW[0][1], strm = D.streams, inner = [], has = new Set(PIPES.map((p) => p.id)), colOf = (s) => (s.solid / s.total > 0.7 ? SOLID : flowColor(s.name));
  const poly = (W) => { const c = new THREE.CurvePath(); for (let i = 1; i < W.length; i++) c.add(new THREE.LineCurve3(W[i - 1], W[i])); return c; };
  for (const [id, list] of Object.entries(INNER_P)) if (AREAS[id]?.node) for (const [sid, P] of list) { const c = poly(P.map(([x, y, z]) => L2W(id, x, y, z)));
    inner.push({ ...arrow(c, 0.45, strm[sid] ? colOf(strm[sid]) : SOLID, Math.ceil(c.getLength() / 1.5)), id: sid, area: id }); has.add(sid); }
  for (const [id, list] of Object.entries(CONVS)) if (AREAS[id]?.node) for (const [, x1, y1, z1, x2, y2, z2] of list) { const c = poly([L2W(id, x1, y1, z1 + 1.6), L2W(id, x2, y2, z2 + 1.6)]); inner.push({ ...arrow(c, 0.4, SOLID), area: id }); }
  const eqArea = Object.fromEntries(D.equipment.map((e) => [e.tag, e.area])), areaOf = (t) => anchors?.[t]?.userData.area ?? eqArea[t], W = (t) => anchors?.[t]?.getWorldPosition(V(0, 0, 0)), pair = new Map();
  // tankhouse beratap: busur akan menembus atap, jadi aliran area 7 digambar sebagai pipa siku di ketinggian rak (1,5 m di bawah tepi atap), tembus dinding
  scene.updateMatrixWorld(true); let roof7 = null; AREAS['7']?.glb?.traverse((o) => { if (o.isMesh && o.name === 'atap') roof7 = new THREE.Box3().setFromObject(o).min.y; });
  const pipe7 = M('#8d9399', 0.45, 0.6);
  for (const [sid, s] of Object.entries(strm)) { if (has.has(sid) || !(s.total > 0.05) || s.solid / s.total > 0.7) continue; const a = W(s.src), b = W(s.dst), ar = areaOf(s.src);
    if (!a || !b || ar !== areaOf(s.dst)) continue; const dd = a.distanceTo(b); if (dd < 8 || dd > 260) continue;
    const k = [s.src, s.dst].sort().join('|'), n = pair.get(k) ?? 0; pair.set(k, n + 1);   // aliran bolak-balik antar dua alat: busur kedua digeser ke samping
    const mid = a.clone().lerp(b, 0.5).add(V(b.z - a.z, 0, a.x - b.x).normalize().multiplyScalar(n * 4)); mid.y = Math.max(a.y, b.y) + clamp(dd * 0.3, 4, 22);
    if (ar === '7' && roof7 !== null) { const n7 = AREAS['7'].node, la = n7.worldToLocal(a.clone()), lb = n7.worldToLocal(b.clone()), h = roof7 - 1.5 - n * 1.0;
      let P = [a, ...[[la.x, la.z], [lb.x, la.z], [lb.x, lb.z]].map(([x, z]) => { const w = n7.localToWorld(V(x, 0, z)); w.y = h; return w; }), b];
      const ew = s.dst === 'ME-701' ? 1 : s.src === 'ME-701' ? -1 : 0;
      if (ew) {   // ke/dari ME-701: header di bibir deret sel (umpan = deret +8, overflow = deret -8), masuk dari ujung deret setinggi bibir, bukan lewat atas crane
        const o = ew > 0 ? la : lb, ox = o.x, oy = -o.z, oz = o.y, yH = ew * (4.6 - n * 0.6), zH = 4.8, xe = Math.abs(ox + 76) < Math.abs(ox - 40) ? -76 : 40, xf = xe < 0 ? 38 : -74;
        const Q = [[ox, oy, oz], [ox, oy, zH], [xe, oy, zH], [xe, yH, zH], [xf, yH, zH]].map(([x, y, z]) => n7.localToWorld(S2L(x, y, z)));
        P = ew > 0 ? Q : Q.reverse(); }
      const cv = poly(P);
      const pm = new THREE.Mesh(new THREE.TubeGeometry(cv, 64, 0.3, 8), pipe7); pm.name = 'pipa_fx'; scene.add(pm);
      inner.push({ ...arrow(cv, 0.45, flowColor(s.name), Math.ceil(cv.getLength() / 1.5)), id: sid, area: ar }); continue; }
    inner.push({ ...arrow(new THREE.QuadraticBezierCurve3(a, mid, b), 0.45, flowColor(s.name)), id: sid, area: ar }); }
  for (const f of flows) f.ar = [areaOf(strm[f.id]?.src), areaOf(strm[f.id]?.dst)];
  anim.flowCols = new Set([...flows, ...inner].map((f) => f.col));
  // ids: pipa langkah tur ini saja; areas: semua penanda dalam area itu; tanpa ids = semua (tombol Aliran)
  anim.setFlow = (on, ids, areas) => { for (const f of flows) f.m.visible = on && (!ids || ids.includes(f.id) || f.ar.some((a) => (areas || []).includes(a)));
    for (const f of inner) f.m.visible = on && (!ids || (areas || []).includes(f.area) || (!!f.id && ids.includes(f.id))); };
  fns.push((t) => { const o = -t * 3 / 12; for (const f of flows) if (f.m.visible) f.tx.offset.x = o; for (const f of inner) if (f.m.visible) f.tx.offset.x = o; });

  // ---------- pompa transfer (ASUMSI tampilan, tidak ada di MB): pipa antar-seksi yang sumbernya bukan pompa tetapi rutenya naik di atas titik awal.
  // Cairan tidak bisa mengalir ke tempat lebih tinggi tanpa pompa, dan pompa hanya bisa menghisap ±7 m, jadi pompa diletakkan di sumber.
  // lantai di bawah titik dunia: raycast ke model area (abaikan atap, dinding kaca, crane, pipa, objek animasi *_fx), kalau tidak kena = terrain
  const rc = new THREE.Raycaster(), DOWN = V(0, -1, 0), SKIP = /^(atap|dinding|rel_crane|ME702|C701|kolom|header|busbar|pipa|lampu|pohon|bendera)/, nodes = Object.values(AREAS).map((a) => a.node).filter(Boolean);
  const isFx = (o) => { for (let q = o; q; q = q.parent) if (/_fx$/.test(q.name)) return true; return false; };
  const floorAt = (w, top = 60) => { rc.set(V(w.x, w.y + top, w.z), DOWN); rc.far = top + 80;
    for (const h of rc.intersectObjects(nodes, true)) { if (!h.face || SKIP.test(h.object.name) || isFx(h.object)) continue; if (h.face.normal.clone().transformDirection(h.object.matrixWorld).y > 0.6) return h.point.y; }
    return heightAt(w.x, -w.z); };
  const pc = M('#2f6fb0', 0.45, 0.3), pmo = M('#59636e', 0.5, 0.5), pbase = M('#3a3f45', 0.7, 0.3); anim.pumpIds = [];
  for (const p of PIPES) { const s = strm[p.id]; if (!s || /^P-/.test(s.src)) continue; const P = p.curve.getPoints(400), y0 = P[0].y;
    if (Math.max(...P.map((q) => q.y)) - y0 < 1.5 && P.at(-1).y <= y0) continue;
    // pangkal riser = titik pertama yang mulai naik; pompa inline di sana: hisap dari arah alat (outlet samping, app.js sideOut), discharge naik
    const i = Math.max(0, P.findIndex((q, k) => k < P.length - 1 && P[k + 1].y > q.y + 0.02)), q = P[i], q0 = P[0];
    const h = Math.hypot(q.x - q0.x, q.z - q0.z) > 0.5 ? q0 : null, f = P.slice(i).find((r) => Math.hypot(r.x - q.x, r.z - q.z) > 3) ?? P.at(-1);
    const d = h ? V(q.x - h.x, 0, q.z - h.z).normalize() : V(f.x - q.x, 0, f.z - q.z).normalize(), g = new THREE.Group();
    g.position.set(q.x + d.x * 0.8, 0, q.z + d.z * 0.8); g.position.y = floorAt(g.position.clone().setY(q.y), 0.6); g.rotation.y = Math.atan2(-d.z, d.x); g.name = 'pompa_transfer_fx';
    box(g, 3.0, 0.3, 1.1, 0, 0.15, 0, pbase); cyl(g, 0.5, 0.45, -0.8, 0.85, 0, pc, 0, Math.PI / 2, 20); cyl(g, 0.38, 1.3, 0.55, 0.75, 0, pmo, 0, Math.PI / 2, 16); cyl(g, 0.16, 0.9, -0.8, 1.5, 0, pc, 0, 0, 10);
    scene.add(g); anim.pumpIds.push(p.id); }

  // ---------- truk: jalan angkut pit -> ROM, cake filter -> dry stack, katoda -> camp, pickup pengawas ----------
  const ylw = M('#f2b705', 0.55, 0.2), dk = M('#2b2d30', 0.8, 0.2), gl = M('#1c2630', 0.15, 0.6), tyre = M('#141516', 0.95), wht = M('#eceae4', 0.5, 0.2), blu = M('#24408f', 0.5, 0.3), cuM = M('#c8784a', 0.35, 0.8), ore = M('#7b5b3f', 1);
  const wheel = (g, x, z, r, w) => cyl(g, r, w, x, r, z, tyre, Math.PI / 2, 0, 14);
  const dumpTruck = (s) => { const g = new THREE.Group(), k = new THREE.Group(); g.scale.setScalar(s);   // dump truck rigid (±CAT 777): 10,5 x 6,4 x 5 m
    box(g, 9.4, 1.0, 3.2, 0, 1.9, 0, dk); box(g, 2.2, 2.0, 2.3, 3.6, 3.4, -1.7, ylw); box(g, 2.24, 0.8, 2.34, 3.6, 3.7, -1.7, gl); box(g, 1.2, 1.5, 3.0, 4.6, 2.6, 0.6, ylw);
    g.add(k); k.position.set(-4.6, 2.5, 0); box(k, 7.6, 0.4, 6.0, 3.8, 0, 0, ylw); for (const z of [-2.85, 2.85]) box(k, 7.6, 2.4, 0.3, 3.8, 1.2, z, ylw); box(k, 0.3, 2.8, 6.0, 7.5, 1.4, 0, ylw); box(k, 2.6, 0.3, 6.0, 8.9, 2.9, 0, ylw);
    const load = box(k, 6.4, 1.6, 5.2, 3.6, 1.2, 0, ore); load.scale.y = 0.9;
    for (const z of [-2.5, 2.5]) wheel(g, 3.4, z, 1.35, 1.1); for (const z of [-3.0, -1.9, 1.9, 3.0]) wheel(g, -2.6, z, 1.35, 1.0);
    g.userData = { bed: k, load }; return g; };
  const flatbed = () => { const g = new THREE.Group(); box(g, 9, 0.6, 2.4, 0, 1.3, 0, dk); box(g, 2.0, 2.4, 2.4, 3.6, 2.6, 0, blu); box(g, 2.04, 0.8, 2.44, 3.6, 3.1, 0, gl); box(g, 6.2, 0.2, 2.5, -1.1, 1.7, 0, dk);
    for (let i = 0; i < 4; i++) for (const z of [-0.6, 0.6]) box(g, 1.05, 0.55, 1.05, -3.4 + i * 1.5, 2.1, z, cuM);
    for (const x of [3.4, -1.2, -2.6, -3.9]) for (const z of [-1.1, 1.1]) wheel(g, x, z, 0.5, 0.35); g.userData = {}; return g; };
  const pickup = () => { const g = new THREE.Group(); box(g, 5.2, 0.9, 1.9, 0, 0.95, 0, wht); box(g, 2.2, 0.85, 1.85, 0.5, 1.8, 0, wht); box(g, 2.24, 0.5, 1.89, 0.5, 1.9, 0, gl);
    box(g, 0.1, 0.2, 1.5, 0.5, 2.3, 0, M('#e8a317', 0.5)); for (const x of [1.6, -1.6]) for (const z of [-0.85, 0.85]) wheel(g, x, z, 0.4, 0.3); g.userData = {}; return g; };
  // jaringan jalan: Dijkstra antar simpul (area, camp, pit, 9b); simpul perantara yang berplatform dilewati lewat jalan keliling di luar pagar (8 m dari tepi)
  const R = D.roads, near = (r, id) => (r.a === id ? 0 : r.b === id ? 1 : -1);
  const route = (A, B) => { const dist = { [A]: 0 }, prev = {}, Q = new Set(R.flatMap((r) => [r.a, r.b]));
    for (;;) { let u = null; for (const q of Q) if (dist[q] !== undefined && (u === null || dist[q] < dist[u])) u = q; if (u === null || u === B) break; Q.delete(u);
      for (const r of R) { const v = r.a === u ? r.b : r.b === u ? r.a : null; if (v && dist[u] + r.L < (dist[v] ?? Infinity)) { dist[v] = dist[u] + r.L; prev[v] = [u, r]; } } }
    const seq = []; for (let v = B; v !== A; v = prev[v][0]) seq.unshift([prev[v][1], prev[v][0], v]); return seq; };
  const lift = (r, rev) => { const P = rev ? [...r.pts].reverse() : r.pts.map((p) => [...p]), cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const Lt = cum.at(-1); return P.map((p, i) => { let z = p[2] + 0.12; for (const q of RAMPS.get(r) || []) { const se = (q.rev !== rev) ? Lt - cum[i] : cum[i]; if (se < q.s0 + q.Lr) z += q.rise * (1 - clamp((se - q.s0) / q.Lr, 0, 1)); } return [p[0], p[1], z, r.w]; }); };
  const trimEnd = (P, d, atStart) => { let acc = 0; const Q = atStart ? [...P].reverse() : [...P]; while (Q.length > 2) { const a = Q.at(-1), b = Q.at(-2), l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (acc + l > d) break; acc += l; Q.pop(); } return atStart ? Q.reverse() : Q; };
  const around = (id, p, q) => { const a = AREAS[id], s = a.slab; if (!s) return [];   // keliling persegi platform + 8 m, arah terpendek
    const hu0 = s[0] - 8, hu1 = s[1] + 8, hv0 = s[2] - 8, hv1 = s[3] + 8, lo = (x, y) => { const v = a.node.worldToLocal(V(x, heightAt(x, y), -y)); return [v.x, -v.z]; }, gl2 = (u, v) => { const w = a.node.localToWorld(V(u, 0, -v)); return [w.x, -w.z]; };
    const per = 2 * (hu1 - hu0 + hv1 - hv0), tOf = ([u, v]) => { const d = [[Math.abs(v - hv0), 'b'], [Math.abs(u - hu1), 'r'], [Math.abs(v - hv1), 't'], [Math.abs(u - hu0), 'l']].sort((x, y) => x[0] - y[0])[0][1];
      const uu = clamp(u, hu0, hu1), vv = clamp(v, hv0, hv1); return d === 'b' ? uu - hu0 : d === 'r' ? (hu1 - hu0) + vv - hv0 : d === 't' ? (hu1 - hu0) + (hv1 - hv0) + hu1 - uu : 2 * (hu1 - hu0) + (hv1 - hv0) + hv1 - vv; };
    const at = (t) => { t = ((t % per) + per) % per; const W = hu1 - hu0, H = hv1 - hv0; if (t < W) return [hu0 + t, hv0]; t -= W; if (t < H) return [hu1, hv0 + t]; t -= H; if (t < W) return [hu1 - t, hv1]; t -= W; return [hu0, hv1 - t]; };
    const t0 = tOf(lo(p[0], p[1])), t1 = tOf(lo(q[0], q[1])); let dt = ((t1 - t0) % per + per) % per; if (dt > per / 2) dt -= per;
    const out = []; for (let i = 0, n = Math.max(2, Math.ceil(Math.abs(dt) / 6)); i <= n; i++) { const [x, y] = gl2(...at(t0 + dt * i / n)); out.push([x, y, heightAt(x, y) + 0.1, 8]); } return out; };
  const path = (A, B) => { const seq = route(A, B); let P = [];
    seq.forEach(([r, from, to], k) => { let L = lift(r, near(r, from) === 1); if (k > 0) L = trimEnd(L, 30, true); if (k < seq.length - 1) L = trimEnd(L, 30, false);
      if (k > 0) P.push(...around(from, P.at(-1), L[0])); P.push(...L); });
    const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    return { P, cum, L: cum.at(-1) }; };
  const sample = (pa, s) => { const { P, cum } = pa; s = clamp(s, 0, pa.L); let lo = 0, hi = cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const f = (s - cum[lo]) / (cum[hi] - cum[lo] || 1); return P[lo].map((v, j) => v + (P[hi][j] - v) * f); };
  const fleets = [];
  const fleet = (A, B, n, make, v, dwA, dwB, dump) => { const pa = path(A, B); if (pa.L < 50) return; const T = 2 * pa.L / v + dwA + dwB + 8;
    for (let i = 0; i < n; i++) { const g = make(); g.rotation.order = 'YZX'; scene.add(g); fleets.push({ g, pa, v, T, off: i * T / n, dwA, dwB, dump }); } };
  fleet('pit', '1', 5, () => dumpTruck(1), 8, 14, 10, true);
  fleet('2', '9b', 3, () => dumpTruck(0.66), 8, 12, 10, true);
  fleet('7', 'camp', 1, flatbed, 9, 14, 14, false);
  fleet('0', '3', 1, pickup, 11, 20, 20, false); fleet('0', '6', 1, pickup, 11, 25, 15, false);
  const L = (p, d, n) => [p[0] + n[0] * d, p[1] + n[1] * d];
  fns.push((t) => { for (const f of fleets) { const { pa, v, T, dwA, dwB, g } = f, u = (t + f.off) % T, tr = pa.L / v;
    // fase: muat di A | maju A->B | bongkar + putar di B | kembali | putar di A
    let s, dir, turn = 0, tilt = 0, loaded;
    if (u < dwA) { s = 0; dir = 1; loaded = u > dwA * 0.5; } else if (u < dwA + tr) { s = (u - dwA) * v; dir = 1; loaded = true; }
    else if (u < dwA + tr + dwB + 4) { const w = u - dwA - tr; s = pa.L; dir = 1; loaded = w < dwB * 0.55; tilt = f.dump ? Math.sin(clamp(w / dwB, 0, 1) * Math.PI) : 0; turn = sst(clamp((w - dwB) / 4, 0, 1)); }
    else if (u < dwA + 2 * tr + dwB + 4) { s = pa.L - (u - dwA - tr - dwB - 4) * v; dir = -1; loaded = false; }
    else { s = 0; dir = -1; loaded = false; turn = sst(clamp((u - dwA - 2 * tr - dwB - 4) / 4, 0, 1)); }
    const p = sample(pa, s), a = sample(pa, s - 4 * dir), b = sample(pa, s + 4 * dir), hd = Math.atan2(b[1] - a[1], b[0] - a[0]), nl = [-(b[1] - a[1]), b[0] - a[0]], nn = Math.hypot(...nl) || 1;
    const side = p[3] / 4 * (1 - 2 * turn), q = L(p, side, [nl[0] / nn, nl[1] / nn]);   // lajur kiri arah gerak; saat berputar pindah ke lajur seberang
    g.position.set(q[0], Math.max(p[2], heightAt(q[0], q[1]) + 0.1), -q[1]); g.rotation.y = hd + turn * Math.PI; g.rotation.z = Math.atan2(b[2] - a[2], 8) * (1 - 2 * turn);
    if (g.userData.bed) { g.userData.bed.rotation.z = tilt * 0.85; g.userData.load.visible = loaded; } } });

  // ---------- excavator di lantai pit (D.pit dari app.js): ayun antara tumpukan hasil peledakan di kaki bench dan truk di titik muat ----------
  if (D.pit) { const { exc: X, truck: Tk, pile: Pl, zf } = D.pit, f = [Tk[0] - X[0], Tk[1] - X[1]], fl = Math.hypot(...f);
    const g = new THREE.Group(); g.position.set(X[0], zf, -X[1]); g.rotation.y = Math.atan2(f[1] / fl, f[0] / fl); scene.add(g);
    for (const z of [-2.1, 2.1]) box(g, 7, 1.4, 1.2, 0, 0.7, z, dk);
    const up = new THREE.Group(); up.position.y = 1.5; g.add(up); box(up, 6, 2.4, 4.4, -1, 1.2, 0, ylw); box(up, 2.2, 2.2, 1.8, 1.4, 3.2, -1.3, ylw); box(up, 2.24, 0.9, 1.84, 1.4, 3.5, -1.3, gl);
    const boom = new THREE.Group(); boom.position.set(2, 2.4, 0.6); up.add(boom); box(boom, 9, 1.0, 0.9, 4.2, 0, 0, ylw);
    const stick = new THREE.Group(); stick.position.set(8.6, 0, 0); boom.add(stick); box(stick, 1.0, 6, 0.8, 0, -2.8, 0, ylw); box(stick, 2.0, 1.6, 2.2, 0.4, -5.8, 0, dk);
    const pile = new THREE.Mesh(new THREE.ConeGeometry(14, 8, 9), ore); pile.scale.set(1, 1, 1.6); pile.position.set(Pl[0], zf + 3.6, -Pl[1]); pile.rotation.y = g.rotation.y; pile.castShadow = pile.receiveShadow = true; scene.add(pile);
    fns.push((t) => { const [sv, bm] = kf([[0, 3.1, 0.2], [3, 3.1, -0.35], [6, 0.2, 0.45], [8, 0.2, 0.2], [11, 3.1, 0.2]], t % 11); up.rotation.y = sv; boom.rotation.z = bm; stick.rotation.z = -bm * 0.6; }); }
  // ---------- ROM pad (area 1): wheel loader (±CAT 988, 11 x 4 m) memindah bijih dari stockpile ROM, naik ramp truk, menumpahkan ke grizzly hopper H-101 ----------
  // ramp: x -108 -> -83 naik 6 m, y -30..-20; hopper terbuka ke arah ramp; stockpile pusat (-80, 35) r 22 (assets/area_1.sculta). Siklus = ilustrasi.
  if (AREAS['1']?.node) { const a1 = AREAS['1'].node, ld = new THREE.Group(), arm = new THREE.Group(), bk = new THREE.Group(); ld.rotation.order = 'YZX'; ld.name = 'loader_fx'; a1.add(ld);
    box(ld, 4.6, 1.7, 2.8, -1.6, 1.9, 0, ylw); box(ld, 1.2, 1.2, 2.6, -4.0, 2.3, 0, dk); box(ld, 2.2, 2.3, 2.3, 0.4, 3.9, 0, ylw); box(ld, 2.24, 1.0, 2.34, 0.4, 4.4, 0, gl); box(ld, 2.8, 1.3, 2.4, 2.0, 1.8, 0, ylw);
    for (const x of [2.4, -2.4]) for (const z of [-1.55, 1.55]) wheel(ld, x, z, 1.05, 0.85);
    arm.position.set(2.8, 2.7, 0); ld.add(arm); for (const z of [-1.0, 1.0]) box(arm, 3.8, 0.4, 0.32, 1.9, 0, z, ylw);
    bk.position.set(3.8, 0, 0); arm.add(bk); box(bk, 0.25, 1.5, 3.4, 0.2, -0.45, 0, dk); box(bk, 1.5, 0.2, 3.4, 0.9, -1.15, 0, dk); const bl = box(bk, 1.2, 0.7, 3.0, 0.85, -0.7, 0, ore);
    const H = Math.PI / 2, rampZ = (x, y) => (Math.abs(y + 25) < 5.5 && x > -108 ? clamp((x + 108) / 25, 0, 1) * 6 : 0);
    // [t, x, y, arah (rad, 0 = +x), boom, tilt bucket, muatan]
    const K = [[0, -86, 0, H, -0.3, 0.2, 0], [4, -86, 8.5, H, -0.42, 0, 0], [6.5, -86, 9, H, -0.25, 0.55, 1], [8, -86, 6, H, -0.15, 0.55, 1], [14, -100, -16, H / 2, 0, 0.55, 1],
      [18, -114, -25, 0, 0, 0.55, 1], [24, -87.5, -25, 0, 0.45, 0.5, 1], [26, -87.5, -25, 0, 0.62, 0.5, 1], [28, -87.5, -25, 0, 0.62, -0.9, 0], [30, -87.5, -25, 0, 0.5, 0.3, 0],
      [35, -114, -25, 0, 0, 0.3, 0], [40, -100, -16, H / 2, -0.2, 0.25, 0], [44, -86, -3, H, -0.3, 0.2, 0], [46, -86, 0, H, -0.3, 0.2, 0]];
    fns.push((t) => { const [x, y, hd, bm, tl, ldd] = kf(K, t % 46), z = rampZ(x, y), dz = rampZ(x + 2 * Math.cos(hd), y) - rampZ(x - 2 * Math.cos(hd), y);
      ld.position.copy(S2L(x, y, z)); ld.rotation.y = hd; ld.rotation.z = Math.atan2(dz, 4); arm.rotation.z = bm; bk.rotation.z = tl; bl.visible = ldd > 0.5; }); }

  // ---------- operator: jaket himpunan hitam/silver (bisa dibolak-balik: sisi dalam = warna lawan di kerah dan resleting), helm proyek kuning (operator) / putih (pengawas, QC)
  // ditempatkan di titik proses yang memang butuh manusia. Skala 1,25x (proporsi kartun, kepala besar) supaya terlihat dari kamera tur. Posisi = ASUMSI tampilan.
  // [area, titik Sculta [[x, y], ...] (1 titik = diam, >1 = berjalan bolak-balik), lihat ke [x, y], jaket 0 hitam / 1 silver, helm 'y'/'w', gaya 'i' inspeksi (bawa tablet) / '' biasa, tugas]
  const OPS = [
    ['1', [[-100, 2]], [-90, -20], 0, 'y', '', 'Pengatur lalu lintas ROM pad (spotter)'], ['1', [[60, -44]], [40, -30], 1, 'w', 'i', 'Operator ruang kontrol crushing'],
    ['1', [[10, -2], [55, 14]], null, 0, 'y', 'i', 'Inspeksi belt conveyor CV-104'], ['1', [[-20, 26.5]], [-20, 20], 1, 'y', '', 'Cek baghouse ME-102'],
    ['2', [[30, 32], [80, 32]], null, 0, 'y', 'i', 'Operator belt filter DW-202 (cek cake)'], ['2', [[-35, -23]], [-35, -52], 1, 'y', 'i', 'Sampling underflow thickener CL-201'],
    ['2', [[23, -36]], [23, -50], 0, 'w', '', 'Pengawas tangki leach TK-201'], ['2', [[-68, 17]], [-68, 12], 1, 'y', '', 'Operator pompa air cuci P-201'],
    ['3', [[-100, -40]], [-115, -50], 0, 'y', '', 'Operator bongkar asam FD-301'], ['3', [[-92, 0], [-66, 0]], null, 1, 'y', 'i', 'Operator drum aglomerasi AG-301'],
    ['3', [[-52, 44]], [-60, 50], 0, 'y', '', 'Operator silo gypsum B-301'],
    ['5', [[480, 144], [380, 144]], null, 0, 'y', 'i', 'Teknisi irigasi (cek emitter drip)'], ['5', [[200, -144], [80, -144]], null, 1, 'y', 'i', 'Teknisi irigasi (cek emitter drip)'],
    ['5', [[642, 20]], [628, 0], 1, 'y', '', 'Operator stacker SK-401'], ['5', [[634, 143]], [634, 150], 0, 'y', '', 'Operator pompa irigasi P-501'],
    ['5b', [[-60, 11]], [-60, 55], 1, 'w', 'i', 'Sampling PLS kolam PN-501'], ['5b', [[3, 9]], [-5, 4], 0, 'y', '', 'Operator pompa PLS P-504'],
    ['6', [[-32, -16], [-6, -16]], null, 0, 'y', 'i', 'Operator SX (cek pemisahan fasa settler)'], ['6', [[44, 30]], [35, 30], 1, 'y', '', 'Operator tangki organik FD-601'],
    ['6', [[65, -33.5]], [50, -20], 0, 'w', '', 'Operator ruang kontrol SX'],
    ['7', [[-70, 0], [30, 0]], null, 0, 'y', 'i', 'Cek hubung singkat sel EW (kamera IR)'], ['7', [[-60, 12.2], [20, 12.2]], null, 1, 'y', 'i', 'Cek hubung singkat sel EW (kamera IR)'],
    ['7', [[56, 1]], [62, 6], 0, 'y', '', 'Operator mesin stripping ME-802'], ['7', [[64, -12]], [64, -8], 1, 'w', 'i', 'QC katoda (timbang + sampel) ME-803'],
    ['7', [[-55, -22]], [-55, -30], 0, 'y', '', 'Teknisi rectifier RC-701'], ['7', [[48, -22], [70, -22]], null, 1, 'w', '', 'Logistik bundel katoda'],
    ['9', [[30, 2]], [22, 10], 0, 'y', '', 'Operator pembuat susu kapur ME-901'], ['9', [[-35, -14.5]], [-35, -20], 1, 'y', '', 'Operator rumah pompa slurry ke TSF'],
    ['0', [[70, -30], [-2, -30]], null, 1, 'w', '', 'Engineer proses ke kantin'], ['0', [[60, -30]], [62, -31], 0, 'w', '', 'Rapat pagi di depan kantor'], ['0', [[62, -31]], [60, -30], 1, 'y', '', 'Rapat pagi di depan kantor'],
    ['0', [[110, -45]], [110, -60], 0, 'y', '', 'Satpam pos jaga'] ];
  { const mg = (list) => { const g = list.map(([w, h, d, x, y, z]) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)); return g.length > 1 ? mergeGeometries(g) : g[0]; };
    const hel = mergeGeometries([new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.0, 0.85, 1.08).translate(0, 0.33, 0), new THREE.CylinderGeometry(0.235, 0.235, 0.025, 18).translate(0, 0.33, 0.015), new THREE.BoxGeometry(0.2, 0.025, 0.09).translate(0, 0.335, 0.215)]);
    const G = { torso: mg([[0.46, 0.64, 0.28, 0, 0.32, 0]]), trim: mg([[0.38, 0.09, 0.3, 0, 0.62, 0], [0.05, 0.54, 0.02, 0, 0.3, 0.145]]), arm: mg([[0.13, 0.58, 0.15, 0, -0.29, 0]]), hand: mg([[0.1, 0.1, 0.1, 0, -0.63, 0]]),
      leg: mg([[0.17, 0.78, 0.2, 0, -0.39, 0]]), boot: mg([[0.19, 0.1, 0.28, 0, -0.81, 0.04]]), head: mg([[0.32, 0.32, 0.3, 0, 0.18, 0]]), face: mg([[0.05, 0.06, 0.02, -0.07, 0.2, 0.155], [0.05, 0.06, 0.02, 0.07, 0.2, 0.155], [0.08, 0.02, 0.02, 0, 0.11, 0.155]]),
      helm: hel, tab: mg([[0.2, 0.03, 0.26, 0, -0.62, 0.12]]) };
    for (const k of ['head', 'face', 'helm']) G[k].scale(1.25, 1.25, 1.25);   // kepala chibi (dari pivot leher)
    const N = OPS.length + 1, mk = (g, n, col, rough = 0.6, metal = 0) => { const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: col, roughness: rough, metalness: metal }), n); m.castShadow = true; m.frustumCulled = false; m.name = 'operator_fx'; scene.add(m); return m; };
    const I = { torso: mk(G.torso, N, '#fff', 0.5, 0.15), trim: mk(G.trim, N, '#fff', 0.5, 0.15), arm: mk(G.arm, 2 * N, '#fff', 0.5, 0.15), hand: mk(G.hand, 2 * N, '#fff'), leg: mk(G.leg, 2 * N, '#2a2f38', 0.8), boot: mk(G.boot, 2 * N, '#3b2a1e', 0.8),
      head: mk(G.head, N, '#fff'), face: mk(G.face, N, '#1a1a1a'), helm: mk(G.helm, N, '#fff', 0.35, 0.05), tab: mk(G.tab, N, '#22262b', 0.3, 0.2) };
    const JK = ['#1b1c1f', '#c4c9cf'].map((c) => new THREE.Color(c)), SK = ['#b98a63', '#c79b74', '#a97a55', '#d1a684'].map((c) => new THREE.Color(c)), HM = { y: new THREE.Color('#f2c200'), w: new THREE.Color('#f4f4f2') };
    const P = []; OPS.forEach(([id, pts, look, jk, hm, st, job], i) => { if (!AREAS[id]?.node) return;
      const W2 = pts.map(([x, y]) => L2W(id, x, y, 0)), path = [];   // titik jalan tiap ±2 m, tinggi dari raycast (platform, grating sel EW, puncak heap)
      W2.forEach((w, k) => { if (!k) { path.push(w); return; } const a = W2[k - 1], n = Math.max(1, Math.round(a.distanceTo(w) / 2)); for (let j = 1; j <= n; j++) path.push(a.clone().lerp(w, j / n)); });
      path.forEach((w) => (w.y = floorAt(w))); const cum = [0]; for (let k = 1; k < path.length; k++) cum.push(cum[k - 1] + path[k].distanceTo(path[k - 1]));
      const lk = look ? L2W(id, look[0], look[1], 0) : null, yaw0 = lk ? Math.atan2(lk.x - path[0].x, lk.z - path[0].z) : 0;
      I.torso.setColorAt(i, JK[jk]); I.trim.setColorAt(i, JK[1 - jk]); I.arm.setColorAt(2 * i, JK[jk]); I.arm.setColorAt(2 * i + 1, JK[jk]); I.head.setColorAt(i, SK[i % 4]); I.hand.setColorAt(2 * i, SK[i % 4]); I.hand.setColorAt(2 * i + 1, SK[i % 4]); I.helm.setColorAt(i, HM[hm]);
      P.push({ i, path, cum, L: cum.at(-1), yaw0, insp: st === 'i', off: i * 7.3, job }); });
    if (D.pit) { const { exc: X, truck: Tk, zf } = D.pit, f = [Tk[0] - X[0], Tk[1] - X[1]], l = Math.hypot(...f) || 1, n = [-f[1] / l, f[0] / l], q = V(X[0] + f[0] * 0.5 + n[0] * 16, zf, -(X[1] + f[1] * 0.5 + n[1] * 16)), i = P.length;
      if (i < N) { I.torso.setColorAt(i, JK[1]); I.trim.setColorAt(i, JK[0]); I.arm.setColorAt(2 * i, JK[1]); I.arm.setColorAt(2 * i + 1, JK[1]); I.head.setColorAt(i, SK[1]); I.hand.setColorAt(2 * i, SK[1]); I.hand.setColorAt(2 * i + 1, SK[1]); I.helm.setColorAt(i, HM.y);
        P.push({ i, path: [q], cum: [0], L: 0, yaw0: Math.atan2(X[0] - q.x, -X[1] - q.z), insp: false, off: 3, job: 'Spotter excavator di pit' }); } }
    for (const k in I) { I[k].count = (k === 'arm' || k === 'hand' || k === 'leg' || k === 'boot' ? 2 : 1) * P.length; if (I[k].instanceColor) I[k].instanceColor.needsUpdate = true; }
    anim.operators = P.map((p) => p.job);
    const SC = 1.25, root = new THREE.Matrix4(), loc = new THREE.Matrix4(), out = new THREE.Matrix4(), qq = new THREE.Quaternion(), sv = V(SC, SC, SC), up = V(0, 1, 0), pos = V(0, 0, 0), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
    const set = (m, k, x, y, rx, ry = 0) => { loc.makeRotationFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')).setPosition(x, y, 0); out.multiplyMatrices(root, loc); m.setMatrixAt(k, out); };
    const pose = (t) => { for (const p of P) { const { i, path, cum, L } = p, v = 1.15, pause = 3, T = L > 0 ? 2 * L / v + 2 * pause : 1, u = (t + p.off) % T; let s = 0, dir = 1, walk = false;
        if (L > 0) { if (u < pause) s = 0; else if (u < pause + L / v) { s = (u - pause) * v; walk = true; } else if (u < 2 * pause + L / v) { s = L; dir = -1; } else { s = L - (u - 2 * pause - L / v) * v; dir = -1; walk = true; } }
        let k = 0; while (k < cum.length - 2 && cum[k + 1] < s) k++; const a = path[k], b = path[Math.min(k + 1, path.length - 1)], f = cum[k + 1] > cum[k] ? (s - cum[k]) / (cum[k + 1] - cum[k]) : 0;
        pos.copy(a).lerp(b, clamp(f, 0, 1)); let yaw = p.yaw0;
        if (L > 0) { const fw = (dir > 0 ? b.clone().sub(a) : a.clone().sub(b)); yaw = Math.atan2(fw.x, fw.z); if (!walk) yaw += Math.sin(t * 0.6 + p.off) * 0.6; }
        else yaw += Math.sin(t * 0.35 + p.off) * 0.35;
        const ph = walk ? (t * v * 3.4 + p.off) : 0, sw = walk ? Math.sin(ph) * 0.55 : 0, bob = walk ? Math.abs(Math.cos(ph)) * 0.035 : 0;
        root.compose(pos, qq.setFromAxisAngle(up, yaw), sv);
        set(I.torso, i, 0, 0.84 + bob, 0); set(I.trim, i, 0, 0.84 + bob, 0); set(I.head, i, 0, 1.5 + bob, 0, walk ? 0 : Math.sin(t * 0.9 + p.off) * 0.4); set(I.face, i, 0, 1.5 + bob, 0, walk ? 0 : Math.sin(t * 0.9 + p.off) * 0.4); set(I.helm, i, 0, 1.5 + bob, 0, walk ? 0 : Math.sin(t * 0.9 + p.off) * 0.4);
        const aR = p.insp ? -1.05 + Math.sin(t * 1.3 + p.off) * 0.06 : -sw * 0.8, aL = sw * 0.8 + (walk ? 0 : Math.sin(t * 0.5 + p.off) * 0.05);
        for (const [m, k2, x, y, r] of [[I.arm, 2 * i, -0.3, 1.42, aL], [I.arm, 2 * i + 1, 0.3, 1.42, aR], [I.hand, 2 * i, -0.3, 1.42, aL], [I.hand, 2 * i + 1, 0.3, 1.42, aR], [I.leg, 2 * i, -0.11, 0.86, sw], [I.leg, 2 * i + 1, 0.11, 0.86, -sw], [I.boot, 2 * i, -0.11, 0.86, sw], [I.boot, 2 * i + 1, 0.11, 0.86, -sw]]) set(m, k2, x, y + bob, r);
        if (p.insp) set(I.tab, i, 0.3, 1.42 + bob, aR); else I.tab.setMatrixAt(i, ZERO); }
      for (const k in I) I[k].instanceMatrix.needsUpdate = true; };
    pose(0); fns.push((t) => pose(t)); }
}
