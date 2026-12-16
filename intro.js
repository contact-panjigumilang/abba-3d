// Layar pembuka: peta Indonesia zoom ke Sungai Mak (Bone Bolango, Gorontalo) selama model dimuat, lalu kartu pembuka dengan
// angka utama dan dua pilihan: ikuti perjalanan bijih (tur) atau jelajahi sendiri. Garis pantai dari data/nusantara.json (Natural Earth,
// domain publik); kalau berkas belum ada, peta dilewati dan hanya kartu yang tampil.
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function initIntro({ D, fmt, onStart }) {
  const kpi = (n) => D.kpi.find((k) => k.no === n)?.value;
  const { lat, lon } = D.site, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const box = document.createElement('div'); box.id = 'intro';
  box.innerHTML = `<canvas aria-hidden="true"></canvas>
    <section class="card" aria-labelledby="introT">
      <img src="logo-lockup.svg" alt="PT ABBA Indonesia" width="112" height="60">
      <h1 id="introT">Pabrik copper cathode Sungai Mak</h1>
      <p class="lead">Heap leach, solvent extraction dan electrowinning di Bone Bolango, Gorontalo. Model 3D tapak di atas terrain DEMNAS, angka dari neraca massa dan neraca panas.</p>
      <div class="nums">
        <div><b>50.000<small>t/thn</small></b><span>Katoda Cu 99,99%</span></div>
        <div><b>${fmt(kpi(1) * 100)}<small>%</small></b><span>Recovery Cu</span></div>
        <div><b>${fmt(kpi(4) / 1e6, 2)}<small>Mt/thn</small></b><span>ROM kering</span></div>
        <div><b>${fmt(kpi(7))}<small>thn</small></b><span>Umur tambang</span></div>
      </div>
      <div class="go">
        <button class="pri" data-m="tour" disabled><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="4.5" cy="15.5" r="2"/><circle cx="15.5" cy="4.5" r="2"/><path d="M6.5 15.5h5.5a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h5.5"/></svg>Ikuti perjalanan bijih</button>
        <button data-m="free" disabled>Jelajahi sendiri</button>
      </div>
      <p class="st" role="status"><i></i><span>Memuat terrain Sungai Mak</span></p>
    </section>
    <p class="coord">${fmt(lat, 2)}° LU · ${fmt(lon, 2)}° BT</p>`;
  document.body.append(box);
  const cv = box.querySelector('canvas'), cx = cv.getContext('2d'), st = box.querySelector('.st span');
  let map = null, t0 = performance.now(), raf = 0, ready = false, W = 0, H = 0;
  const size = () => { const d = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0); };
  size(); addEventListener('resize', size);
  fetch('data/nusantara.json').then((r) => (r.ok ? r.json() : null)).then((m) => { map = m; }).catch(() => {});

  // kamera peta: dari seluruh Indonesia ke Teluk Tomini, titik tapak sedikit di kanan tengah supaya tidak tertutup kartu
  const A = { lon: 118, lat: -2.2, span: 50 }, B = { lon: lon - (innerWidth > 720 ? 0.9 : 0.4), lat: lat - 0.15, span: 3.2 };
  const draw = (now) => {
    const t = still ? 1 : Math.min(1, Math.max(0, (now - t0 - 900) / 3400)), e = ease(t), wide = W > 720;
    const span = Math.exp(Math.log(A.span) + (Math.log(B.span) - Math.log(A.span)) * e), c0 = A.lon + (B.lon - A.lon) * e, c1 = A.lat + (B.lat - A.lat) * e;
    const k = (wide ? W * 0.62 : W) / span, ox = wide ? W * 0.62 : W / 2, oy = wide ? H / 2 : H * 0.34;
    const X = (x) => ox + (x - c0) * k, Y = (y) => oy - (y - c1) * k;
    cx.fillStyle = '#f3f5fd'; cx.fillRect(0, 0, W, H);
    // garis lintang/bujur tiap 1° (zoom dekat) atau 5° (jauh)
    const g = span > 12 ? 5 : 1; cx.strokeStyle = 'rgba(0,20,217,.08)'; cx.lineWidth = 1; cx.beginPath();
    for (let x = Math.ceil((c0 - span) / g) * g; x <= c0 + span; x += g) { cx.moveTo(X(x), 0); cx.lineTo(X(x), H); }
    for (let y = Math.ceil((c1 - span) / g) * g; y <= c1 + span; y += g) { cx.moveTo(0, Y(y)); cx.lineTo(W, Y(y)); }
    cx.stroke();
    if (map) for (const [key, fill, line] of [['other', '#e3e6f2', '#c3c8de'], ['idn', '#ffffff', '#0014d9']]) {
      cx.beginPath(); for (const ring of map[key] || []) { ring.forEach(([x, y], i) => (i ? cx.lineTo(X(x), Y(y)) : cx.moveTo(X(x), Y(y)))); cx.closePath(); }
      cx.fillStyle = fill; cx.fill(); cx.strokeStyle = line; cx.lineWidth = key === 'idn' ? 1.2 : 0.8; cx.stroke();
    }
    // titik tapak: denyut oranye seperti aksen poster
    const sx = X(lon), sy = Y(lat), p = still ? 0.4 : ((now - t0) / 1600) % 1;
    cx.beginPath(); cx.arc(sx, sy, 6 + 22 * p, 0, 7); cx.strokeStyle = `rgba(255,101,27,${0.8 * (1 - p)})`; cx.lineWidth = 2; cx.stroke();
    cx.beginPath(); cx.arc(sx, sy, 5.5, 0, 7); cx.fillStyle = '#ff651b'; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = '#fff'; cx.stroke();
    cx.font = '600 13px Poppins, system-ui, sans-serif'; cx.fillStyle = '#0a0f3d'; cx.globalAlpha = Math.min(1, e * 2);
    const lb = 'Sungai Mak, Bone Bolango', lw = cx.measureText(lb).width; cx.fillText(lb, sx + 14 + lw > W - 12 ? sx - 14 - lw : sx + 14, sy - 10); cx.globalAlpha = 1;
    if (map && e < 0.45) { cx.font = '700 italic 15px Poppins, system-ui, sans-serif'; cx.fillStyle = `rgba(0,20,217,${0.75 * (1 - e / 0.45)})`; cx.fillText('INDONESIA', X(113.5), Y(-5.2)); }
    if (map && e > 0.55) { cx.font = '500 13px Poppins, system-ui, sans-serif'; cx.fillStyle = `rgba(75,81,112,${Math.min(1, (e - 0.55) * 3)})`; cx.fillText('Teluk Tomini', X(121.6), Y(-0.45)); cx.fillText('Laut Sulawesi', X(122.2), Y(1.55)); }
    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);
  const close = (mode) => { box.classList.add('out'); setTimeout(() => { cancelAnimationFrame(raf); box.remove(); }, 650); onStart(mode); };
  box.querySelectorAll('.go button').forEach((b) => (b.onclick = () => close(b.dataset.m)));
  return {
    status: (s) => { if (!ready) st.textContent = s; },
    ready() { ready = true; box.classList.add('ok'); st.textContent = 'Model siap'; box.querySelectorAll('.go button').forEach((b) => (b.disabled = false)); box.querySelector('.go .pri').focus({ preventScroll: true }); },
  };
}
