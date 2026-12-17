// Lapisan eksplorasi: tur "Ikuti perjalanan bijih" (pit -> katoda, residu -> dry stack), klik alat langsung di model 3D,
// mode "Rakit seksi" (alat dipasang berurutan sesuai urutan proses), tombol Aliran + legenda, jeda animasi.
// Angka tur dibaca dari data.json (MB-HB v8), tidak diketik ulang.
import * as THREE from 'three';
import { FLOW, flowColor } from './fx.js';

const sv = (d) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  route: sv('<circle cx="4.5" cy="15.5" r="2"/><circle cx="15.5" cy="4.5" r="2"/><path d="M6.5 15.5h5.5a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h5.5"/>'),
  flow: sv('<path d="M2.5 6.5h11M10.5 3.5l3 3-3 3M17.5 13.5h-11M9.5 10.5l-3 3 3 3"/>'),
  build: sv('<path d="M3 17h14M5 17V9l5-3 5 3v8M10 6V2.5M7 2.5h6"/>'),
  pause: sv('<path d="M7 4.5v11M13 4.5v11"/>'), play: sv('<path d="M6.5 4.2v11.6L16 10z"/>'),
  prev: sv('<path d="M12.5 4 6.5 10l6 6"/>'), next: sv('<path d="m7.5 4 6 6-6 6"/>'),
};
const TAG = /^([A-Z]{1,2})(\d{3})[a-z]?(?:_|$)/, UP = new THREE.Vector3(0, 1, 0);

export function initExplore(c) {
  const { scene, camera, controls, renderer, AREAS, EQ, D, anchors, anim, fly, world, setPins, fmt, esc, PIPES } = c;
  const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
  const legendRows = FLOW.filter(([, col]) => anim.flowCols?.has(col) ?? PIPES.some((p) => p.glow === col)).map(([, col, lbl]) => `<span><i style="background:${col}"></i>${lbl}</span>`).join('');
  const dock = el(`<div id="dock" role="toolbar" aria-label="Kontrol tampilan">
    <button id="bTour" class="pri" aria-pressed="false">${ICON.route}<span><span class="wide">Ikuti perjalanan</span><span class="narrow">Tur</span></span></button>
    <button id="bFlow" aria-pressed="false">${ICON.flow}<span>Aliran</span></button>
    <button id="bBuild" hidden>${ICON.build}<span>Rakit<span class="wide"> seksi</span></span></button>
    <button id="bAnim"></button></div>`);
  const legend = el(`<div id="legend" hidden><b>Aliran pipa antar-seksi</b>${legendRows}<small>Panah bergerak searah aliran neraca massa</small></div>`);
  const card = el(`<section id="tour" hidden aria-label="Tur proses"><div class="prog"></div><div class="in" aria-live="polite"><p class="k"></p><h2></h2><p class="tx"></p><div class="tf"></div><div class="clk" hidden></div><ul class="fl"></ul><p class="ft"></p></div>
    <div class="ctl"><button class="prev" aria-label="Langkah sebelumnya">${ICON.prev}</button><button class="play"></button><button class="next" aria-label="Langkah berikutnya">${ICON.next}</button><button class="more" aria-expanded="false">Detail</button><button class="x">Keluar</button></div></section>`);
  const tip = el('<div id="tip" hidden></div>');
  document.body.append(dock, legend, card, tip);
  const $d = (s) => dock.querySelector(s), $c = (s) => card.querySelector(s);

  // ---------- jeda animasi, aliran ----------
  const setAnim = (on) => { anim.on = on; anim.last = undefined; const b = $d('#bAnim'); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Jeda animasi' : 'Putar animasi'); b.title = b.getAttribute('aria-label'); b.innerHTML = on ? ICON.pause : ICON.play; c.set(); };
  setAnim(anim.on); $d('#bAnim').onclick = () => setAnim(!anim.on);
  let flowOn = false;
  const setFlow = (on, ids, areas) => { flowOn = on; anim.setFlow?.(on, ids, areas); $d('#bFlow').setAttribute('aria-pressed', on); legend.hidden = !on; c.set(); };
  $d('#bFlow').onclick = () => setFlow(!flowOn);

  // ---------- alat di model 3D: nama mesh Sculta (CR102a_3, TK201_5, ME702_fx) -> tag MB (CR-102, TK-201, ME-702) ----------
  const tagOf = (o) => { for (let p = o; p && p !== scene; p = p.parent) { const m = TAG.exec(p.name || ''); if (m && EQ[`${m[1]}-${m[2]}`]) return `${m[1]}-${m[2]}`; } return null; };
  const byTag = new Map();
  const index = () => { if (byTag.size) return; for (const a of Object.values(AREAS)) a.node?.traverse((o) => { if (!o.isMesh || !o.material || Array.isArray(o.material)) return; const t = tagOf(o); if (t) (byTag.get(t) || byTag.set(t, []).get(t)).push(o); }); };
  const paint = (tag, col) => { index(); for (const m of byTag.get(tag) || []) {
    if (col) { if (!m.userData.m0) { m.userData.m0 = m.material; m.material = m.material.clone(); } if (m.material.emissive) { m.material.emissive.set(col); m.material.emissiveIntensity = 0.5; } }
    else if (m.userData.m0) { m.material.dispose(); m.material = m.userData.m0; delete m.userData.m0; } } c.set(); };
  let hov = null, sel = null;
  const setHov = (t) => { if (t === hov) return; if (hov && hov !== sel) paint(hov, null); hov = t; if (t && t !== sel) paint(t, '#2a3cff'); };
  const setSel = (t) => { if (t === sel) return; if (sel) paint(sel, null); sel = t; if (t) paint(t, '#ff651b'); if (hov && hov !== sel) paint(hov, '#2a3cff'); };
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), cv = renderer.domElement;
  const roots = () => (c.level() === 'site' ? Object.values(AREAS).map((a) => a.node) : [AREAS[c.area()]?.node]).filter(Boolean);
  const pick = (x, y) => { const r = cv.getBoundingClientRect(); ndc.set((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, camera);
    for (const h of ray.intersectObjects(roots(), true)) { if (!h.object.visible || !h.object.isMesh) continue; const t = tagOf(h.object); if (t) return t; if (!h.object.material?.transparent) return null; }
    return null; };
  let down = null, lastMove = 0;
  cv.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  cv.addEventListener('pointerup', (e) => { const d = down; down = null; if (!d || tour.on || build || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - d.t > 600) return;
    const t = pick(e.clientX, e.clientY); if (t) { setHov(null); tip.hidden = true; c.showEq(t); } });
  cv.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || e.buttons || tour.on || build) return; const now = performance.now(); if (now - lastMove < 60) return; lastMove = now;
    const t = c.level() === 'site' ? null : pick(e.clientX, e.clientY); setHov(t); cv.style.cursor = t ? 'pointer' : '';
    if (t) { tip.innerHTML = `<b>${t}</b>${esc(EQ[t].name)}`; tip.hidden = false; tip.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 18}px)`; } else tip.hidden = true; });
  cv.addEventListener('pointerleave', () => { setHov(null); tip.hidden = true; cv.style.cursor = ''; });

  // ---------- penanda lokasi tur: cincin berdenyut, selalu terlihat ----------

  // ---------- tur: 10 langkah, angka dari neraca massa ----------
  const kpi = (n) => D.kpi.find((k) => k.no === n)?.value ?? NaN, S = (id) => D.streams[id] || {}, E = (t) => EQ[t] || {};
  const A = (id) => () => AREAS[id]?.node && world(AREAS[id].node), T = (t) => () => anchors[t] && world(anchors[t]);
  const STOPS = [
    { at: () => anchors.Rpit && world(anchors.Rpit), dist: 330, title: 'Pit Sungai Mak', pipes: [], ft: 'Letak pit, armada truk dan excavator adalah ilustrasi.',
      tx: `Bijih supergene berkadar ${fmt(kpi(8) / kpi(4) * 100, 2)}% Cu digali dari pit terbuka. Excavator memuat dump truck, lalu truk membawa ROM ke receiving hopper H-101.`,
      figs: [[fmt(kpi(4) / 1e6, 2), 'Mt/thn', 'ROM kering'], [fmt(kpi(8), 0), 't/thn', 'Cu dalam ROM'], [fmt(S('S-101').total), 't/jam', 'ROM masuk hopper']] },
    { at: A('1'), dist: 330, title: 'ROM pad dan crushing', pipes: ['S-104', 'S-109', 'S-110', 'S-117'], inner: ['1'], ft: 'Wheel loader dan operator adalah ilustrasi.',
      tx: 'Di ROM pad, wheel loader membawa bijih dari stockpile naik ramp ke grizzly hopper H-101, lalu apron feeder ME-101 mengumpankannya ke grizzly SC-101. Jaw crusher CR-101 dan cone crusher CR-102 mengecilkan bijih. Oversize dari sizing screen SC-102 kembali ke cone crusher, debu ditangkap baghouse ME-102.',
      figs: [[fmt(E('SC-102').sum_in), 't/jam', 'Umpan sizing screen, dengan balikan'], [fmt(E('CR-102').sum_in), 't/jam', 'Umpan cone crusher'], [fmt(S('S-118').total), 't/jam', 'Bijih crushed ke washer']] },
    { at: A('2'), dist: 360, title: 'Washing dan fines leach', pipes: ['S-204', 'S-212', 'S-218', 'S-222', 'S-224'], inner: ['2'], ft: 'Busur berpanah di atas alat = penanda arah aliran antar-alat seperti di PFD, bukan pipa.',
      tx: 'Washing drum ME-201 melepas clay dari bijih. Desliming screen memotong di 250 µm: coarse lanjut ke aglomerasi, fines di-thicken di CL-201 lalu di-leach di enam tangki agitasi TK-201.',
      figs: [[fmt(kpi(9) / 1e6, 2), 'Mt/thn', 'Coarse ke heap'], [fmt(kpi(10) / 1e6, 2), 'Mt/thn', 'Fines ke tank leach'], [fmt(kpi(3) * 100), '%', 'Recovery Cu fines']] },
    { at: A('3'), dist: 400, title: 'Agglomeration dan curing', pipes: ['S-303', 'S-306', 'S-308', 'S-309', 'S-216'], inner: ['3'],
      tx: 'Drum AG-301 mencampur coarse dengan asam sulfat, air dan binder gypsum supaya partikel halus menempel. Heap tetap permeabel, dan asam mulai bereaksi dengan mineral Cu selama curing.',
      figs: [[fmt(S('S-310').total), 't/jam', 'Aglomerat ke stacker'], [fmt(kpi(21) / 1e3, 0), 'ribu t/thn', 'Binder gypsum'], [fmt(kpi(16)), 'kg/t ROM', 'Asam sulfat dibeli']] },
    { at: A('5'), dist: 1150, title: 'Heap leach pad PD-501', pipes: ['S-501', 'S-504'], inner: ['5'],
      tx: `Stacker SK-401 menumpuk aglomerat di atas liner. Raffinate berasam ${fmt(kpi(14))} g/L dialirkan lewat header ke drip line di puncak heap (denyut biru), menetes 7 L/jam/m², melarutkan Cu, lalu turun sebagai PLS ke parit di tepi pad.`,
      figs: [[fmt(kpi(11)), 'ha', 'Luas heap aktif'], [fmt(S('S-501').total, 0), 't/jam', 'Larutan irigasi'], [fmt(kpi(2) * 100), '%', 'Recovery Cu heap']] },
    { at: A('5b'), dist: 420, title: 'Kolam PLS dan raffinate', pipes: ['S-510', 'S-224', 'S-512', 'S-605', 'S-505'], inner: ['5b'], ft: 'Pompa transfer biru di pangkal pipa yang menanjak adalah asumsi tampilan, tidak ada di neraca massa.',
      tx: 'PLS dari heap dan filtrat tank leach dikumpulkan di kolam PN-501, lalu dipompa ke SX. Raffinate dari SX kembali ke kolam PN-502 dan dipakai lagi sebagai larutan irigasi.',
      figs: [[fmt(kpi(12), 2), 'g/L', 'Cu di PLS'], [fmt(kpi(14)), 'g/L', 'Asam bebas larutan irigasi'], [fmt(E('P-504').sum_in, 0), 't/jam', 'PLS ke SX']] },
    { at: A('6'), dist: 300, title: 'Solvent extraction', pipes: ['S-512', 'S-602', 'S-609', 'S-605', 'S-702'], inner: ['6'],
      tx: 'Di mixer-settler MS-601, Cu berpindah dari PLS ke fase organik. Di MS-602, elektrolit yang lebih asam menarik Cu kembali dari organik, jadi Cu terkumpul dalam larutan yang jauh lebih pekat.',
      figs: [[fmt(kpi(12), 2), 'g/L', 'Cu di PLS'], [fmt(kpi(13), 2), 'g/L', 'Cu di raffinate'], [fmt(S('S-702').cu_gL, 0), 'g/L', 'Cu di elektrolit rich']] },
    { at: T('ME-701'), dist: 95, title: 'Electrowinning', pipes: ['S-702', 'S-703', 'S-708', 'S-711', 'S-705'], inner: ['7'], inside: true, ft: 'Atap dan dinding tankhouse dibuka di tampilan ini. Pelat per sel digambar 30 katoda dan 31 anoda, separuh dari desain A8.',
      tx: `Di dalam tankhouse: tiap sel ME-701 berisi katoda stainless (−) dan anoda Pb-Ca-Sn (+) yang terendam elektrolit ${fmt(S('S-702').cu_gL, 0)} g/L Cu. Arus DC ${fmt(300 * 2 * 60 / 1000, 0)} kA per sel (300 A/m² × 2 m² × 60 katoda, A8) mengalir seri dari sel ke sel (garis kuning). Cu menempel di katoda, O₂ lepas di anoda (gelembung). Setelah satu siklus, crane ME-702 memanen katoda ke stasiun cuci.`, clock: true, dwell: 16000,
      figs: [[`${fmt(S('S-702').cu_gL, 0)} → ${fmt(S('S-701').cu_gL, 0)}`, 'g/L', 'Cu elektrolit masuk → keluar sel'], [fmt(S('S-704').cu, 2), 't/jam', 'Cu dipanen'], [fmt((E('ME-701').heat?.Q_el ?? NaN) / 3600), 'MW', 'Listrik ke sel']] },
    { at: T('ME-803'), dist: 170, title: 'Katoda tembaga 99,99%', pipes: ['S-709', 'S-803', 'S-804', 'S-805'], inner: ['7'],
      tx: 'Katoda dicuci di ME-801, dilepas dari mother blank di mesin stripping ME-802, lalu ditimbang dan di-bundling di ME-803. Truk membawa bundel katoda keluar lewat Main Camp.',
      figs: [['50.000', 't/thn', 'Produksi katoda'], [fmt(S('S-806').total), 't/jam', 'Produk finishing'], [fmt(kpi(1) * 100), '%', 'Recovery Cu keseluruhan']] },
    { at: T('PD-901'), dist: 1300, title: 'Residu ke dry stack', pipes: ['S-903', 'S-904', 'S-515'], inner: ['9'],
      tx: `Cake fines dari belt filter DW-202 dan slurry netralisasi FD-901 ditimbun di TSF dry-stack PD-901 dengan tebal maksimum ${fmt(D.tsf.h_max, 0)} m.`,
      figs: [[fmt(S('S-223').total), 't/jam', 'Cake fines'], [fmt(S('S-904').total), 't/jam', 'Slurry netralisasi'], [fmt(kpi(23) / 1e6, 2), 'Mt/thn', 'Tailing ke TSF, basah']] },
  ];
  // ---------- jam siklus plating EW: A8 Alat Proses (j = 300 A/m², 2 m² per katoda, 60 katoda/sel) + Faraday; siklus 7 hari = ASUMSI tipikal ----------
  const j = 300, eta = S('S-704').cu * 1e6 / 3600 / ((E('ME-701').heat?.Q_el ?? NaN) / 3600 * 1e6 / 2.0 * 63.546 / 2 / 96485),   // efisiensi arus = Cu dipanen MB / Cu teoritis Faraday (I = P_DC / 2,0 V seperti A8)
    kgDay = j * 63.546 / 2 / 96485 * (isFinite(eta) && eta > 0.5 && eta <= 1 ? eta : 0.92) * 86400 / 1000, CYC = 7;   // 7 hari = 14 s animasi (anim.ewF dari fx.js, sama dengan warna katoda)   // kg Cu/m²/hari per sisi
  const clock = { on: false, t0: 0 }, clk = $c('.clk');
  clk.innerHTML = `<svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20" fill="none" stroke="currentColor" stroke-width="2" opacity=".18"/><circle class="arc" cx="22" cy="22" r="20" fill="none" stroke="currentColor" stroke-width="3" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90 22 22)"/><line class="hd" x1="22" y1="22" x2="22" y2="9" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="22" cy="22" r="2.4" fill="currentColor"/></svg>
    <div><b class="d"></b><span class="m"></span><i class="bar"><i></i></i><span class="f">Asumsi siklus ${CYC} hari · ${j} A/m² (A8)</span></div>`;
  const clkTick = (now) => { requestAnimationFrame(clkTick); if (!clock.on || !tour.on) return;
    const f = anim.ewF ?? 0, day = f * CYC, mm = kgDay * day / 8960 * 1000, kg = kgDay * day * 2;   // 2 sisi x 1 m²
    clk.querySelector('.hd').setAttribute('transform', `rotate(${(day % 1) * 360} 22 22)`); clk.querySelector('.arc').setAttribute('stroke-dasharray', `${f * 100} 100`);
    clk.querySelector('.d').textContent = f > 0.97 ? 'Panen katoda' : `Hari ke-${fmt(day, 1)}`;
    clk.querySelector('.m').textContent = `Cu menempel ${fmt(mm, 1)} mm per sisi · ${fmt(kg, 0)} kg per katoda`; clk.querySelector('.bar i').style.transform = `scaleX(${f})`; };
  requestAnimationFrame(clkTick);
  const DWELL = 11000, FT = 'Angka dari MB-HB v8, t/jam per jam operasi seksi. Kecepatan gerak di model adalah ilustrasi.';
  const tour = { on: false, i: 0, play: true, el: 0, last: 0, stops: [] };
  const prog = $c('.prog'), playBtn = $c('.play');
  const setPlay = (p) => { tour.play = p; playBtn.innerHTML = p ? ICON.pause : ICON.play; playBtn.setAttribute('aria-label', p ? 'Jeda tur' : 'Lanjutkan tur'); };
  const fill = (k, h, tx, figs, ft) => { $c('.k').textContent = k; $c('h2').innerHTML = h; $c('.tx').textContent = tx; $c('.ft').textContent = ft;
    $c('.tf').innerHTML = figs.map(([v, u, l]) => `<div><b>${v}<small>${u}</small></b><span>${l}</span></div>`).join('');
    const inn = $c('.in'); inn.classList.remove('rise'); void inn.offsetWidth; inn.classList.add('rise'); };
  const go = (i) => {
    const n = tour.stops.length; tour.i = (i + n) % n; tour.el = 0; const s = tour.stops[tour.i], p = s.at();
    fill(`Langkah ${tour.i + 1} dari ${n}`, esc(s.title), s.tx, s.figs, s.ft ? `${s.ft} ${FT}` : FT);
    prog.innerHTML = tour.stops.map((_, k) => `<i class="${k < tour.i ? 'done' : k === tour.i ? 'cur' : ''}"></i>`).join('');
    setFlow(true, s.pipes, s.inner); anim.ewInside?.(!!s.inside);
    $c('.fl').innerHTML = (s.pipes || []).filter((id) => D.streams[id]?.total > 0.01).map((id) => { const st = D.streams[id];
      return `<li style="--c:${st.solid / st.total > 0.7 ? FLOW[0][1] : flowColor(st.name)}"><i aria-hidden="true"></i><b>${esc(st.src)} → ${esc(st.dst)}</b><span>${esc(st.name.replace(/\s*\(TEAR\)/, '').replace(/\s*→.*$/, ''))}</span><em>${fmt(st.total, st.total < 10 ? 2 : 0)} t/jam</em></li>`; }).join('');
    clock.on = !!s.clock; $c('.clk').hidden = !s.clock; requestAnimationFrame(frame);
    // layar potret: sudut pandang horizontal sempit dan kartu tur menutup bagian bawah, jadi kamera mundur
    fly(p, s.dist * (camera.aspect < 0.8 ? 1.4 : 1), 0.92, undefined, i >= n ? 4200 : 2600);   // loop langkah terakhir -> 1: jarak jauh, terbang lebih pelan controls.autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    c.set();
  };
  const tick = (now) => { if (!tour.on) return; if (tour.play) tour.el += now - tour.last; tour.last = now;
    const dw = tour.stops[tour.i].dwell || DWELL; prog.querySelector('.cur')?.style.setProperty('--k', Math.min(1, tour.el / dw));
    if (tour.el >= dw) go(tour.i + 1);   // go() memutar indeks: setelah langkah terakhir kembali ke langkah 1
    requestAnimationFrame(tick); };
  // HP: kartu tur menutup bagian bawah, jadi titik bidik kamera digeser ke tengah area yang masih terlihat (view offset, bukan memindah target)
  const frame = () => c.cover?.(tour.on ? card.offsetHeight : null);
  addEventListener('resize', () => tour.on && frame());
  const startTour = () => {
    stopBuild(); tour.stops = STOPS.filter((s) => s.at()); if (!tour.stops.length) return;
    tour.on = true; tour.flow0 = flowOn; tour.spd = controls.autoRotateSpeed; controls.autoRotateSpeed = 0.5;
    document.body.classList.add('touring'); card.className = ''; card.hidden = false; $c('.more').textContent = 'Detail'; $c('.more').setAttribute('aria-expanded', 'false'); $c('.x').textContent = 'Keluar'; $d('#bTour').setAttribute('aria-pressed', 'true');
    setPins([]); setSel(null); setFlow(true); setPlay(!matchMedia('(prefers-reduced-motion: reduce)').matches); go(0); tour.last = performance.now(); requestAnimationFrame(tick); $c('.next').focus({ preventScroll: true });
  };
  const stopTour = (home = true) => {
    if (!tour.on) return; tour.on = false; card.hidden = true; document.body.classList.remove('touring'); $d('#bTour').setAttribute('aria-pressed', 'false');
    controls.autoRotateSpeed = tour.spd; setFlow(tour.flow0); c.cover?.(null); if (home) c.showSite(); c.set();
  };
  $d('#bTour').onclick = () => (tour.on ? stopTour() : startTour());
  $c('.prev').onclick = () => (build ? null : go(tour.i - 1));
  $c('.next').onclick = () => (build ? null : go(tour.i + 1));
  playBtn.onclick = () => setPlay(!tour.play);
  // HP: kartu ringkas (teks 2 baris, jam 1 baris, tanpa daftar aliran) supaya model tetap terlihat; Detail membuka semuanya
  $c('.more').onclick = () => { const o = card.classList.toggle('open'); $c('.more').setAttribute('aria-expanded', o); $c('.more').textContent = o ? 'Ringkas' : 'Detail'; requestAnimationFrame(frame); };
  $c('.x').onclick = () => (build ? stopBuild() : stopTour());

  // ---------- rakit seksi: struktur dulu, lalu alat sesuai urutan proses, masing-masing turun dari 40 m ----------
  const STEP = 0.85, FALL = 1.0, H = 40;
  const names = (ids) => ids.slice(0, 2).map((i) => `${D.streams[i]?.name ?? i} (${i})`).join(', ') + (ids.length > 2 ? ` dan ${ids.length - 2} lainnya` : '');
  let build = null;
  const startBuild = (id) => {
    const a = AREAS[id]; if (!a?.node || build || tour.on) return;
    const units = new Map([['_', []]]), add = (t, o) => (units.get(t) || units.set(t, []).get(t)).push(o);
    a.glb?.traverse((o) => { if (o.isMesh || o.isInstancedMesh) add(tagOf(o) ?? '_', o); });
    a.node.children.forEach((o) => { if (/_fx$/.test(o.name)) add(tagOf(o) ?? '_', o); });
    const order = ['_', ...a.tags.filter((t) => units.has(t)), ...[...units.keys()].filter((t) => t !== '_' && !a.tags.includes(t))];
    const W = new THREE.Vector3(), items = [];
    order.forEach((t, k) => units.get(t).forEach((o) => { o.updateWorldMatrix(true, false); o.getWorldPosition(W); const p0 = o.parent.worldToLocal(W.clone());
      items.push({ o, k, p0: o.position.clone(), up: o.parent.worldToLocal(W.clone().add(UP)).sub(p0) }); o.visible = false; }));
    build = { id, items, order, t0: performance.now(), on0: anim.on, k: -1 };
    if (!anim.on) setAnim(true); if (anim.lumps) anim.lumps.visible = false; setSel(null);
    card.className = 'build'; card.hidden = false; $c('.x').textContent = 'Lewati'; $d('#bBuild').classList.add('on'); document.body.classList.add('touring'); prog.innerHTML = order.map(() => '<i></i>').join('');
    c.fly(world(a.node), Math.max(a.L, a.W) * 1.1 + 160, 0.9, undefined, 1200);
  };
  const stopBuild = () => { if (!build) return; for (const it of build.items) { it.o.position.copy(it.p0); it.o.visible = true; }
    if (anim.lumps) anim.lumps.visible = true; if (!build.on0) setAnim(false); build = null; card.hidden = true; $d('#bBuild').classList.remove('on'); document.body.classList.remove('touring'); c.set(); };
  anim.fns.push(() => {
    if (!build) return; const el = (performance.now() - build.t0) / 1000;
    for (const it of build.items) { const u = (el - it.k * STEP) / FALL; it.o.visible = u >= 0; if (u < 0) continue; const e = 1 - Math.pow(1 - Math.min(1, u), 3); it.o.position.copy(it.p0).addScaledVector(it.up, H * (1 - e)); }
    const k = Math.min(build.order.length - 1, Math.floor(el / STEP)), t = build.order[k];
    if (k !== build.k) { build.k = k; const a = AREAS[build.id];
      prog.querySelectorAll('i').forEach((x, j) => (x.className = j < k ? 'done' : j === k ? 'cur' : ''));
      fill(`Rakit seksi ${build.id} · ${k + 1} dari ${build.order.length}`, t === '_' ? 'Struktur, bangunan dan perpipaan' : `<span class="tg">${t}</span> ${esc(EQ[t].name)}`,
        t === '_' ? `Rangka, bangunan dan pipa di ${a.name} dipasang lebih dulu, lalu alat utama mengikuti urutan proses.` : `Masuk: ${names(EQ[t].ins)}. Keluar: ${names(EQ[t].outs)}.`,
        t === '_' ? [] : [[fmt(EQ[t].sum_in), 't/jam', 'Σ masuk'], [fmt(EQ[t].sum_out), 't/jam', 'Σ keluar'], [EQ[t].heat ? fmt(EQ[t].heat.T_out) : '–', '°C', 'T keluar']], 'Bentuk alat dari model Sculta, angka dari MB-HB v8.'); }
    prog.querySelector('.cur')?.style.setProperty('--k', Math.min(1, (el - k * STEP) / STEP));
    if (el > build.order.length * STEP + FALL + 1.2) stopBuild();
  });
  $d('#bBuild').onclick = () => (build ? stopBuild() : startBuild(c.area()));

  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (build) stopBuild(); else if (tour.on) stopTour(); }
    if (!tour.on || build || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    if (e.key === 'ArrowRight') go(tour.i + 1); else if (e.key === 'ArrowLeft') go(tour.i - 1);
  });

  return {
    tour: startTour,
    // dipanggil app.js tiap pindah level (site / area / eq); navigasi oleh pengguna menghentikan tur dan mode rakit
    level(lv, id, tag) {
      if (tour.on) stopTour(false); if (build && build.id !== id) stopBuild();
      $d('#bBuild').hidden = lv === 'site' || !AREAS[id]?.glb || !(AREAS[id].tags || []).length || id === '9b';
      setSel(lv === 'eq' ? tag : null);
      anim.ewInside?.(lv !== 'site' && id === '7');   // di seksi 7 atap tankhouse dibuka supaya sel terlihat
    },
  };
}
