'use strict';
/* =====================================================================
   PARÁBOLA EN VIVO – seguimiento de un objeto con la cámara
   - Detección por diferencia contra el fondo + movimiento (sin importar
     tamaño ni color del objeto).
   - Medidas en centímetros mediante calibración (dos puntos A y B).
   - Marca 3 puntos (inicio, centro, final), calcula la ecuación y
     dibuja vértice, foco, directriz, lado recto y sus extremos.
   ===================================================================== */

/* ---------------------------------------------------------------------
   1. MATEMÁTICA
   --------------------------------------------------------------------- */
function solve3(M, v) {
  const A = M.map((r, i) => [...r, v[i]]);
  let scale = 0;
  for (const r of M) for (const e of r) scale = Math.max(scale, Math.abs(e));
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12 * scale) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = c + 1; r < 3; r++) {
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 4; k++) A[r][k] -= f * A[c][k];
    }
  }
  const x = [0, 0, 0];
  for (let i = 2; i >= 0; i--) {
    let s = A[i][3];
    for (let k = i + 1; k < 3; k++) s -= A[i][k] * x[k];
    x[i] = s / A[i][i];
  }
  return x;
}

/** Parábola exacta y = ax² + bx + c por tres puntos (x1,y1),(x2,y2),(x3,y3). */
function parabola3(p1, p2, p3) {
  const [x1, y1, x2, y2, x3, y3] = [p1.x, p1.y, p2.x, p2.y, p3.x, p3.y];
  const d = (x1 - x2) * (x1 - x3) * (x2 - x3);
  if (Math.abs(d) < 1e-9) return null;
  const a = (x3 * (y2 - y1) + x2 * (y1 - y3) + x1 * (y3 - y2)) / d;
  const b = (x3 * x3 * (y1 - y2) + x2 * x2 * (y3 - y1) + x1 * x1 * (y2 - y3)) / d;
  const c = (x2 * x3 * (x2 - x3) * y1 + x3 * x1 * (x3 - x1) * y2 + x1 * x2 * (x1 - x2) * y3) / d;
  return { a, b, c };
}

/** Ajuste por mínimos cuadrados (x centrada para buena condición numérica). */
function lsq(pts) {
  const n = pts.length;
  if (n < 3) return null;
  let m = 0;
  for (const p of pts) m += p.x;
  m /= n;
  let s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
  for (const p of pts) {
    const u = p.x - m, u2 = u * u;
    s1 += u; s2 += u2; s3 += u2 * u; s4 += u2 * u2;
    t0 += p.y; t1 += u * p.y; t2 += u2 * p.y;
  }
  const sol = solve3([[s4, s3, s2], [s3, s2, s1], [s2, s1, n]], [t2, t1, t0]);
  if (!sol) return null;
  const [A, B, C] = sol;
  return { a: A, b: B - 2 * A * m, c: C - B * m + A * m * m };
}

/** Elementos de la parábola vertical y = ax²+bx+c  ⇔  (x-h)² = 4p(y-k). */
function elementos(f) {
  const { a, b, c } = f;
  const h = -b / (2 * a);
  const k = c - (b * b) / (4 * a);
  const p = 1 / (4 * a);
  const LR = Math.abs(4 * p);
  return {
    a, b, c, h, k, p, LR,
    vertice: [h, k],
    foco: [h, k + p],
    directriz: k - p,
    extremosLR: [[h - 2 * Math.abs(p), k + p], [h + 2 * Math.abs(p), k + p]],
    abre: a > 0 ? 'arriba' : 'abajo'
  };
}

const evalY = (f, x) => f.a * x * x + f.b * x + f.c;

function mediana(arr) {
  const s = [...arr].sort((p, q) => p - q), n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0;
}

/** Quita puntos atípicos (ruido, rebotes) con un ajuste robusto iterativo. */
function limpiar(pts) {
  let cur = pts.slice();
  for (let it = 0; it < 4; it++) {
    if (cur.length < 8) break;
    const f = lsq(cur);
    if (!f) break;
    const res = cur.map(p => Math.abs(p.y - evalY(f, p.x)));
    const med = mediana(res);
    const mad = mediana(res.map(r => Math.abs(r - med)));
    const lim = Math.max(3 * 1.4826 * mad, 0.25);
    const nxt = cur.filter((p, i) => res[i] <= lim);
    if (nxt.length === cur.length || nxt.length < 8) break;
    cur = nxt;
  }
  return cur;
}

/** Elige 3 puntos bien separados (≈4 %, 50 % y 96 % del recorrido en x). */
function elegirTresPuntos(pts) {
  const s = [...pts].sort((p, q) => p.x - q.x);
  const x0 = s[0].x, R = s[s.length - 1].x - x0;
  if (R < 1e-6) return null;
  return [0.04, 0.5, 0.96].map(fr => {
    const tx = x0 + fr * R;
    const near = [...s].sort((p, q) => Math.abs(p.x - tx) - Math.abs(q.x - tx)).slice(0, Math.min(5, s.length));
    return { x: mediana(near.map(p => p.x)), y: mediana(near.map(p => p.y)) };
  });
}

/** Analiza muestras en cm [{x,y}] y devuelve ecuación + elementos o {error}. */
function analizar(samples, metodo = 'tres') {
  if (samples.length < 8) return { error: 'Se detectaron muy pocos puntos (' + samples.length + ').' };
  const limpio = limpiar(samples);
  const marks = elegirTresPuntos(limpio);
  if (!marks) return { error: 'El objeto casi no avanzó en horizontal.' };
  const span = Math.abs(marks[2].x - marks[0].x);
  if (span < 5) return { error: 'Recorrido horizontal demasiado corto (< 5 cm).' };
  const f = metodo === 'lsq' ? lsq(limpio) : parabola3(marks[0], marks[1], marks[2]);
  if (!f || Math.abs(f.a) < 1e-9) return { error: 'La trayectoria es casi una recta; no es una parábola.' };
  if (Math.abs(f.a) * span * span / 4 < 0.5)
    return { error: 'La curvatura es menor a 0.5 cm: trayectoria prácticamente recta.' };
  const el = elementos(f);
  let ss = 0;
  for (const p of limpio) ss += (p.y - evalY(f, p.x)) ** 2;
  return { marks, f, el, limpio, rms: Math.sqrt(ss / limpio.length), metodo, n: samples.length, nUsados: limpio.length };
}

/* ---------------------------------------------------------------------
   2. RASTREADOR (fondo + movimiento, independiente de tamaño y color)
   --------------------------------------------------------------------- */
class Tracker {
  constructor(w, h, opts = {}) {
    this.w = w; this.h = h; this.n = w * h;
    this.thr = opts.thr ?? 45;                         // suma |ΔR|+|ΔG|+|ΔB|
    this.minArea = opts.minArea ?? Math.max(6, Math.round(this.n * 0.00005));
    this.warm = opts.warm ?? 10;                       // cuadros para aprender el fondo
    this.bg = new Float32Array(this.n * 3);
    this.prev = new Uint8ClampedArray(this.n * 4);
    this.fg = new Uint8Array(this.n);
    this.seen = new Uint8Array(this.n);
    this.stack = new Int32Array(this.n);
    this.frames = 0;
  }

  reset() { this.frames = 0; }

  /**
   * rgba: datos del cuadro (w*h*4). pred: {x,y,gate} opcional (continuidad).
   * Devuelve {found, x, y, area, r, listo}
   */
  process(rgba, pred) {
    const { n, w, h, bg, prev, fg, seen, stack, thr } = this;
    if (this.frames === 0) {
      for (let i = 0; i < n; i++) { bg[i * 3] = rgba[i * 4]; bg[i * 3 + 1] = rgba[i * 4 + 1]; bg[i * 3 + 2] = rgba[i * 4 + 2]; }
      prev.set(rgba); this.frames = 1;
      return { found: false, listo: false };
    }
    const calentando = this.frames < this.warm;
    const half = thr * 0.5;
    let fgCount = 0;

    for (let i = 0; i < n; i++) {
      const j = i * 4, k = i * 3;
      const r = rgba[j], g = rgba[j + 1], b = rgba[j + 2];
      const dbg = Math.abs(r - bg[k]) + Math.abs(g - bg[k + 1]) + Math.abs(b - bg[k + 2]);
      let v = 0, alpha = 0.02;
      if (calentando) {
        alpha = 1 / (this.frames + 1);
      } else if (dbg > thr) {
        const mv = Math.abs(r - prev[j]) + Math.abs(g - prev[j + 1]) + Math.abs(b - prev[j + 2]);
        if (mv > half) { v = 2; alpha = 0; } else { v = 1; alpha = 0.01; }
        fgCount++;
      }
      fg[i] = v;
      if (alpha) {
        bg[k] += (r - bg[k]) * alpha; bg[k + 1] += (g - bg[k + 1]) * alpha; bg[k + 2] += (b - bg[k + 2]) * alpha;
      }
    }
    prev.set(rgba);
    this.frames++;
    if (calentando) return { found: false, listo: false };

    // Cambio global (exposición automática, sacudida): reaprender fondo.
    if (fgCount > n * 0.4) {
      for (let i = 0; i < n; i++) { bg[i * 3] = rgba[i * 4]; bg[i * 3 + 1] = rgba[i * 4 + 1]; bg[i * 3 + 2] = rgba[i * 4 + 2]; }
      this.frames = Math.max(1, this.warm - 4);
      return { found: false, listo: false };
    }
    if (fgCount === 0) return { found: false, listo: true };

    // Componentes conexas (4 vecinos) sobre el primer plano.
    seen.fill(0);
    let best = null, bestScore = Infinity;
    for (let s = 0; s < n; s++) {
      if (!fg[s] || seen[s]) continue;
      let sp = 0, area = 0, sx = 0, sy = 0, mov = 0;
      stack[sp++] = s; seen[s] = 1;
      while (sp) {
        const p = stack[--sp];
        const x = p % w, y = (p / w) | 0;
        area++; sx += x; sy += y; if (fg[p] === 2) mov++;
        if (x > 0 && fg[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[sp++] = p - 1; }
        if (x < w - 1 && fg[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[sp++] = p + 1; }
        if (y > 0 && fg[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[sp++] = p - w; }
        if (y < h - 1 && fg[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[sp++] = p + w; }
      }
      if (area < this.minArea || mov < Math.max(3, area * 0.03)) continue;   // ruido o algo estático
      const cx = sx / area + 0.5, cy = sy / area + 0.5;                       // centro del píxel
      let score;
      if (pred) {
        const d = Math.hypot(cx - pred.x, cy - pred.y);
        if (d > pred.gate) continue;
        score = d - Math.sqrt(area) * 0.25;
      } else {
        score = -area;                                                        // el mayor
      }
      if (score < bestScore) { bestScore = score; best = { found: true, listo: true, x: cx, y: cy, area, r: Math.sqrt(area / Math.PI) }; }
    }
    return best || { found: false, listo: true };
  }
}

/* ---------------------------------------------------------------------
   3. APLICACIÓN (solo en navegador)
   --------------------------------------------------------------------- */
function iniciarApp() {
  const $ = id => document.getElementById(id);
  const video = $('video'), ov = $('ov'), octx = ov.getContext('2d');
  const plano = $('plano');
  const GAP_MS = 350;          // tiempo sin ver el objeto para terminar la captura
  const MAX_MUESTRAS = 900;
  const MIN_MUESTRAS = 8;

  let stream = null, corriendo = false;
  let W = 480, H = 360, pcv = null, pctx = null, tracker = null;
  let modo = 'apagado';        // apagado | espera | armado | siguiendo | listo
  let cand = [], traza = [], ultimoVisto = 0, ultima = null;
  let calN = null, calib = null;     // calN: normalizado {ax,ay,bx,by,D}; calib: {Ax,Ay,s} en px de análisis
  let calPaso = 0, calTmp = {};
  let resultado = null;
  let fps = 0, tPrev = 0, idCb = 0;
  const ESCALONES = [320, 480, 640, 0];          // 0 = resolución nativa de la cámara
  let autoW = 640, costo = null, nAuto = 0, bloqueoSubir = false, infoCam = '';
  const anchoElegido = () => { const v = $('selRes').value; return v === 'auto' ? autoW : parseInt(v, 10); };

  /* ---------- utilidades de UI ---------- */
  const setBadge = (txt, cls = '') => { $('badge').textContent = txt; $('badge').className = 'badge ' + cls; };
  const ayuda = t => { $('ayuda').innerHTML = t; };
  const f2 = v => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
  const sg = v => (v < 0 ? '− ' : '+ ') + Math.abs(v).toFixed(2);
  function botones() {
    const cam = !!stream;
    $('btnCal').disabled = !cam;
    $('btnArmar').disabled = !(cam && calib) || modo === 'armado' || modo === 'siguiendo';
    $('btnFin').disabled = modo !== 'siguiendo';
    $('btnReset').disabled = !cam;
  }

  /* ---------- calibración ---------- */
  function guardarCal() { try { localStorage.setItem('parabola_cal', JSON.stringify(calN)); } catch (e) { } }
  function cargarCal() { try { const s = localStorage.getItem('parabola_cal'); if (s) calN = JSON.parse(s); } catch (e) { } }
  function recalcCal() {
    if (!calN) { calib = null; return; }
    const dx = (calN.bx - calN.ax) * W, dy = (calN.by - calN.ay) * H;
    const dist = Math.hypot(dx, dy);
    calib = dist > 1 ? { Ax: calN.ax * W, Ay: calN.ay * H, s: calN.D / dist } : null;
  }
  const aCm = (px, py) => ({ x: (px - calib.Ax) * calib.s, y: (calib.Ay - py) * calib.s });
  const aPx = (x, y) => ({ x: calib.Ax + x / calib.s, y: calib.Ay - y / calib.s });

  $('btnCal').onclick = () => {
    calPaso = 1; calTmp = {}; calN = null; calib = null; $('calForm').classList.add('oculto');
    ayuda('<b>Calibración:</b> toca el punto <b>A</b> sobre tu regla (será el origen 0,0).');
    botones();
  };
  ov.addEventListener('pointerdown', e => {
    if (!calPaso) return;
    e.preventDefault();
    const r = ov.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width, ny = (e.clientY - r.top) / r.height;
    if (calPaso === 1) {
      calTmp = { ax: nx, ay: ny }; calPaso = 2;
      ayuda('Ahora toca el punto <b>B</b> en el otro extremo de la regla.');
    } else if (calPaso === 2) {
      calTmp.bx = nx; calTmp.by = ny; calPaso = 3;
      $('calForm').classList.remove('oculto');
      ayuda('Escribe la distancia <b>real</b> A–B en cm y pulsa Aceptar.');
    }
  });
  $('calOk').onclick = () => {
    const D = parseFloat($('calCm').value);
    if (!(D > 0)) { ayuda('<span class="error">Escribe una distancia válida mayor que 0.</span>'); return; }
    calN = { ...calTmp, D };
    recalcCal();
    if (!calib) { ayuda('<span class="error">A y B están demasiado cerca. Repite la calibración.</span>'); return; }
    guardarCal(); calPaso = 0; $('calForm').classList.add('oculto');
    ayuda('Calibrado: 1 px = <b>' + calib.s.toFixed(4) + ' cm</b>. No muevas el dispositivo. Pulsa <b>Capturar</b>.');
    botones();
  };

  /* ---------- cámara ---------- */
  async function listarCamaras() {
    try {
      const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      const sel = $('selCam'), cur = sel.value;
      sel.innerHTML = '';
      devs.forEach((d, i) => { const o = document.createElement('option'); o.value = d.deviceId; o.textContent = d.label || ('Cámara ' + (i + 1)); sel.appendChild(o); });
      if (cur) sel.value = cur;
    } catch (e) { }
  }

  async function iniciarCamara(deviceId) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      ayuda('<span class="error">Este navegador no permite usar la cámara aquí. Abre la página con <b>http://localhost</b> o con <b>https://</b> (ver servidor.py).</span>');
      return;
    }
    detener();
    try {
      const vid = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } };   // 60 fps
      if (deviceId) vid.deviceId = { exact: deviceId }; else vid.facingMode = { ideal: 'environment' };
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: vid });
    } catch (e) {
      ayuda('<span class="error">No se pudo abrir la cámara: ' + (e.message || e.name) + '</span>');
      return;
    }
    try {   // insiste en 60 fps
      const tr = stream.getVideoTracks()[0];
      await tr.applyConstraints({ frameRate: { ideal: 60 } });
    } catch (e) { }
    video.srcObject = stream;
    await video.play().catch(() => { });
    await new Promise(r => { if (video.videoWidth) r(); else video.onloadedmetadata = () => r(); });
    await listarCamaras();
    try {
      const st = stream.getVideoTracks()[0].getSettings();
      infoCam = 'cámara ' + st.width + '×' + st.height + (st.frameRate ? '@' + Math.round(st.frameRate) : '');
    } catch (e) { infoCam = ''; }
    autoW = 640; bloqueoSubir = false;
    configurarAnalisis();
    $('btnCam').textContent = 'Reiniciar cámara';
    corriendo = true; modo = 'espera';
    setBadge('Aprendiendo fondo…');
    ayuda('Mantén la escena quieta 1 segundo. Luego <b>Calibrar</b>.');
    botones();
    programar();
  }

  function detener() {
    corriendo = false;
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
  }

  function configurarAnalisis() {
    let base = anchoElegido();
    const asp = video.videoWidth / video.videoHeight;
    if (!base || base >= video.videoWidth) base = video.videoWidth;     // nativa
    W = base; H = Math.round(base / asp);
    costo = null; nAuto = -20;
    pcv = document.createElement('canvas'); pcv.width = W; pcv.height = H;
    pctx = pcv.getContext('2d', { willReadFrequently: true });
    tracker = new Tracker(W, H, { thr: parseInt($('thr').value, 10) });
    ov.width = Math.min(video.videoWidth, 1280); ov.height = Math.round(ov.width / asp);
    $('videoWrap').style.aspectRatio = video.videoWidth + '/' + video.videoHeight;
    recalcCal();
    limpiarCaptura();
  }

  function programar() {
    if (!corriendo) return;
    if (video.requestVideoFrameCallback) idCb = video.requestVideoFrameCallback(cuadro);
    else idCb = requestAnimationFrame(t => cuadro(t, null));
  }

  /* ---------- bucle por cuadro (sin retardo añadido) ---------- */
  function cuadro(now, meta) {
    if (!corriendo) return;
    const t = (meta && (meta.captureTime || meta.presentationTime)) || now;
    if (tPrev) { const d = t - tPrev; if (d > 0) fps = fps ? fps * 0.9 + (1000 / d) * 0.1 : 1000 / d; }
    tPrev = t;

    const t0 = performance.now();
    pctx.drawImage(video, 0, 0, W, H);
    const data = pctx.getImageData(0, 0, W, H).data;
    procesar(data, t);
    const dt = performance.now() - t0;
    costo = costo === null ? dt : costo * 0.9 + dt * 0.1;
    adaptarResolucion();
    dibujarOverlay();
    $('hud').textContent = fps.toFixed(0) + ' fps · análisis ' + W + '×' + H + ' (' + costo.toFixed(1) + ' ms)' + (infoCam ? ' · ' + infoCam : '');
    programar();
  }

  /* Modo automático: sube/baja la resolución de análisis para mantener 60 fps.
     Solo cambia mientras no hay captura en curso. */
  function adaptarResolucion() {
    if ($('selRes').value !== 'auto' || (modo !== 'espera' && modo !== 'parado')) return;
    if (++nAuto < 30) return;
    nAuto = 0;
    const i = ESCALONES.indexOf(autoW);
    let nuevo = autoW;
    if (costo > 13 && i > 0) { nuevo = ESCALONES[i - 1]; bloqueoSubir = true; }
    else if (costo < 5 && i < ESCALONES.length - 1 && !bloqueoSubir) nuevo = ESCALONES[i + 1];
    if (nuevo !== autoW) {
      autoW = nuevo; configurarAnalisis(); modo = 'espera'; setBadge('Aprendiendo fondo…'); botones();
    }
  }

  function prediccion() {
    const n = traza.length;
    if (!n) return null;
    const a = traza[n - 1];
    const gate = Math.max(W * 0.12, 12);
    if (n >= 2) {
      const b = traza[n - 2], dt = a.t - b.t;
      if (dt > 0) {
        const lag = Math.min(ultimoVistoDelta(a.t), 200);
        const vx = (a.px - b.px) / dt, vy = (a.py - b.py) / dt;
        return { x: a.px + vx * lag, y: a.py + vy * lag, gate: gate + Math.hypot(vx, vy) * lag * 0.5 };
      }
    }
    return { x: a.px, y: a.py, gate: gate * 1.5 };
  }
  let tAhora = 0;
  const ultimoVistoDelta = ta => Math.max(0, tAhora - ta);

  function procesar(data, t) {
    tAhora = t;
    const r = tracker.process(data, modo === 'siguiendo' ? prediccion() : null);
    ultima = r.found ? r : null;

    if (modo === 'espera' && r.listo) { modo = 'parado'; setBadge('Listo', 'listo'); if (!calib) { /* a la espera de calibrar */ } }

    if (modo === 'armado') {
      if (r.found) {
        const u = cand[cand.length - 1];
        if (u && Math.hypot(r.x - u.px, r.y - u.py) > W * 0.3) cand = [];
        cand.push({ t, px: r.x, py: r.y });
        if (cand.length >= 3) {
          const d = Math.hypot(cand[cand.length - 1].px - cand[0].px, cand[cand.length - 1].py - cand[0].py);
          if (d > W * 0.012) {
            traza = cand.slice(); ultimoVisto = t; modo = 'siguiendo';
            setBadge('Siguiendo…', 'sigue'); botones();
          }
        }
      } else if (cand.length) cand = [];
    } else if (modo === 'siguiendo') {
      if (r.found) {
        traza.push({ t, px: r.x, py: r.y }); ultimoVisto = t;
        if (traza.length >= MAX_MUESTRAS) finalizar();
      } else if (t - ultimoVisto > GAP_MS) finalizar();
    }
  }

  /* ---------- captura ---------- */
  function limpiarCaptura() { cand = []; traza = []; resultado = null; mostrarResultados(null); dibujarPlano(null); }

  $('btnArmar').onclick = () => {
    limpiarCaptura(); modo = 'armado';
    setBadge('Armado: lanza el objeto', 'armado');
    ayuda('Lanza el objeto en el plano de la regla. La captura termina cuando sale de la vista (o pulsa Finalizar).');
    botones();
  };
  $('btnFin').onclick = () => finalizar();
  $('btnReset').onclick = () => {
    modo = 'parado'; limpiarCaptura(); tracker.reset(); modo = 'espera';
    setBadge('Aprendiendo fondo…'); ayuda('Escena quieta un segundo… luego <b>Capturar</b>.'); botones();
  };

  function finalizar() {
    if (modo !== 'siguiendo') return;
    if (!calib) { modo = 'parado'; return; }
    if (traza.length < MIN_MUESTRAS) {
      ayuda('<span class="error">Trayectoria muy corta (' + traza.length + ' puntos). Intenta de nuevo; lanza más lento o mueve la cámara más lejos.</span>');
      traza = []; cand = []; modo = 'armado'; setBadge('Armado: lanza el objeto', 'armado'); botones(); return;
    }
    const muestras = traza.map(p => ({ t: p.t, ...aCm(p.px, p.py) }));
    const res = analizar(muestras, $('selMetodo').value);
    if (res.error) {
      ayuda('<span class="error">' + res.error + '</span> Pulsa Capturar para repetir.');
      resultado = null; mostrarResultados(null, res.error);
      modo = 'parado'; setBadge('Sin resultado', ''); botones(); return;
    }
    resultado = res; modo = 'listo';
    setBadge('Listo', 'listo');
    ayuda('Parábola calculada. Pulsa <b>Capturar</b> para otra medición.');
    mostrarResultados(res); dibujarPlano(res); verificarPython(res); botones();
  }

  $('selMetodo').onchange = () => {
    if (modo === 'listo' && traza.length) {
      const res = analizar(traza.map(p => ({ t: p.t, ...aCm(p.px, p.py) })), $('selMetodo').value);
      if (!res.error) { resultado = res; mostrarResultados(res); dibujarPlano(res); verificarPython(res); }
    }
  };
  $('thr').oninput = () => { $('thrVal').textContent = $('thr').value; if (tracker) tracker.thr = parseInt($('thr').value, 10); };
  $('selRes').onchange = () => { autoW = 640; bloqueoSubir = false; if (stream) { configurarAnalisis(); modo = 'espera'; setBadge('Aprendiendo fondo…'); botones(); } };
  $('selCam').onchange = () => iniciarCamara($('selCam').value);
  $('btnCam').onclick = () => iniciarCamara($('selCam').value || null);

  /* ---------- resultados ---------- */
  function mostrarResultados(res, err) {
    const dl = $('resDatos'), vacio = $('resVacio');
    $('pyEstado').textContent = ''; $('pyEstado').className = 'py';
    if (!res) {
      dl.classList.add('oculto'); vacio.classList.remove('oculto');
      vacio.innerHTML = err ? '<span class="error">' + err + '</span>' : 'Aún no hay trayectoria.';
      return;
    }
    const E = res.el;
    const fila = (k, v, cls = '') => '<dt>' + k + '</dt><dd class="' + cls + '">' + v + '</dd>';
    const m = res.marks;
    dl.innerHTML =
      fila('Ecuación', 'y = ' + E.a.toFixed(6) + ' x² ' + sg(E.b).replace(' ', ' ') + ' x ' + sg(E.c), 'eq') +
      fila('Forma canónica', '(x ' + (E.h < 0 ? '+ ' : '− ') + Math.abs(E.h).toFixed(2) + ')² = ' + (1 / E.a).toFixed(2) + ' (y ' + (E.k < 0 ? '+ ' : '− ') + Math.abs(E.k).toFixed(2) + ')') +
      fila('Puntos marcados',
        m.map((p, i) => 'P' + (i + 1) + ' (' + f2(p.x) + ', ' + f2(p.y) + ')').join('<br>')) +
      fila('Vértice V', '(' + f2(E.h) + ', ' + f2(E.k) + ') cm') +
      fila('Foco F', '(' + f2(E.foco[0]) + ', ' + f2(E.foco[1]) + ') cm') +
      fila('Directriz', 'y = ' + f2(E.directriz) + ' cm') +
      fila('Parámetro p', f2(E.p) + ' cm (abre hacia ' + E.abre + ')') +
      fila('Lado recto LR', f2(E.LR) + ' cm') +
      fila('Extremos de LR', 'L (' + f2(E.extremosLR[0][0]) + ', ' + f2(E.extremosLR[0][1]) + ')<br>R (' + f2(E.extremosLR[1][0]) + ', ' + f2(E.extremosLR[1][1]) + ')') +
      fila('Ajuste', 'RMS = ' + f2(res.rms) + ' cm · ' + res.nUsados + '/' + res.n + ' muestras');
    vacio.classList.add('oculto'); dl.classList.remove('oculto');
  }

  async function verificarPython(res) {
    const el = $('pyEstado');
    if (res.metodo !== 'tres') { el.textContent = ''; return; }
    el.textContent = 'Verificando con Python…';
    try {
      const r = await fetch('api/parabola', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ puntos: res.marks.map(p => [p.x, p.y]) })
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const py = await r.json();
      if (py.error) throw new Error(py.error);
      const dif = Math.max(Math.abs(py.a - res.el.a), Math.abs(py.h - res.el.h) / 1000, Math.abs(py.k - res.el.k) / 1000, Math.abs(py.p - res.el.p) / 1000);
      el.className = 'py ' + (dif < 1e-6 ? 'ok' : 'mal');
      el.textContent = dif < 1e-6
        ? '✔ Verificado con Python: mismos resultados (vértice, foco, directriz, LR).'
        : '⚠ Python y JavaScript difieren (' + dif.toExponential(2) + ').';
    } catch (e) {
      el.className = 'py';
      el.textContent = 'Python no conectado (ejecuta servidor.py para la verificación). Los cálculos de arriba son de JavaScript.';
    }
  }

  /* ---------- dibujo sobre el video ---------- */
  function dibujarOverlay() {
    const g = octx, k = ov.width / W, lw = Math.max(2, ov.width / 300), fs = Math.round(Math.max(12, ov.width / 40));
    g.clearRect(0, 0, ov.width, ov.height);
    g.lineWidth = lw; g.font = 'bold ' + fs + 'px system-ui,sans-serif'; g.textBaseline = 'bottom';
    const P = (x, y) => [x * k, y * k];
    const punto = (x, y, r, col, txt) => {
      g.fillStyle = col; g.strokeStyle = '#000'; g.beginPath(); g.arc(x * k, y * k, r, 0, 7); g.fill(); g.stroke();
      if (txt) { g.fillStyle = col; g.strokeText(txt, x * k + r + 3, y * k - r); g.fillText(txt, x * k + r + 3, y * k - r); }
    };

    // calibración
    const cn = calPaso ? calTmp : calN;
    if (cn && cn.ax !== undefined) {
      const ax = cn.ax * W, ay = cn.ay * H;
      if (cn.bx !== undefined) {
        const bx = cn.bx * W, by = cn.by * H;
        g.strokeStyle = '#7CFC00'; g.beginPath(); g.moveTo(...P(ax, ay)); g.lineTo(...P(bx, by)); g.stroke();
        punto(bx, by, lw * 2.5, '#7CFC00', 'B');
      }
      punto(ax, ay, lw * 2.5, '#7CFC00', 'A (0,0)');
    }

    // rastro
    g.fillStyle = '#ffd23f88';
    for (const p of traza) { g.beginPath(); g.arc(p.px * k, p.py * k, lw * 0.9, 0, 7); g.fill(); }

    // objeto detectado
    if (ultima && (modo === 'armado' || modo === 'siguiendo' || modo === 'parado')) {
      g.strokeStyle = modo === 'siguiendo' ? '#7CFC00' : '#ffffff88';
      g.beginPath(); g.arc(ultima.x * k, ultima.y * k, Math.max(ultima.r * k, lw * 2) + lw, 0, 7); g.stroke();
    }

    // marca P1 en vivo
    if (modo === 'siguiendo' && traza.length) punto(traza[0].px, traza[0].py, lw * 2.8, '#ff4d6d', 'P1');

    // resultado
    if (resultado && calib) {
      const { f, el, limpio, marks } = resultado;
      const xs = limpio.map(p => p.x), x0 = Math.min(...xs), x1 = Math.max(...xs), pad = (x1 - x0) * 0.08;
      g.strokeStyle = '#ffd23f'; g.lineWidth = lw * 1.4; g.beginPath();
      for (let i = 0; i <= 80; i++) {
        const x = x0 - pad + (x1 - x0 + 2 * pad) * i / 80, q = aPx(x, evalY(f, x));
        if (i) g.lineTo(q.x * k, q.y * k); else g.moveTo(q.x * k, q.y * k);
      }
      g.stroke(); g.lineWidth = lw;
      marks.forEach((m, i) => { const q = aPx(m.x, m.y); punto(q.x, q.y, lw * 2.8, '#ff4d6d', 'P' + (i + 1)); });
      const v = aPx(el.h, el.k), fo = aPx(el.foco[0], el.foco[1]);
      punto(v.x, v.y, lw * 2.4, '#4cc9f0', 'V'); punto(fo.x, fo.y, lw * 2.4, '#7CFC00', 'F');
      const L = aPx(...el.extremosLR[0]), R = aPx(...el.extremosLR[1]);
      g.strokeStyle = '#ff9f1c'; g.beginPath(); g.moveTo(L.x * k, L.y * k); g.lineTo(R.x * k, R.y * k); g.stroke();
      punto(L.x, L.y, lw * 2, '#ff9f1c'); punto(R.x, R.y, lw * 2, '#ff9f1c');
      const d1 = aPx(x0 - pad, el.directriz), d2 = aPx(x1 + pad, el.directriz);
      g.strokeStyle = '#c77dff'; g.setLineDash([lw * 3, lw * 3]); g.beginPath(); g.moveTo(d1.x * k, d1.y * k); g.lineTo(d2.x * k, d2.y * k); g.stroke(); g.setLineDash([]);
    }
  }

  /* ---------- plano cartesiano ---------- */
  function nice(step) {
    const e = Math.pow(10, Math.floor(Math.log10(step))), f = step / e;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e;
  }

  function dibujarPlano(res) {
    const dpr = window.devicePixelRatio || 1;
    const cw = plano.clientWidth || 600, ch = plano.clientHeight || 450;
    plano.width = Math.round(cw * dpr); plano.height = Math.round(ch * dpr);
    const g = plano.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0b0e13'; g.fillRect(0, 0, cw, ch);
    if (!res) {
      g.fillStyle = '#8d98a8'; g.font = '14px system-ui'; g.textAlign = 'center';
      g.fillText('El plano se dibuja al terminar la captura', cw / 2, ch / 2); return;
    }
    const E = res.el, f = res.f;
    const xs = [0, E.h, E.foco[0], ...E.extremosLR.map(p => p[0]), ...res.marks.map(p => p.x), ...res.limpio.map(p => p.x)];
    const ys = [0, E.k, E.foco[1], E.directriz, ...res.marks.map(p => p.y), ...res.limpio.map(p => p.y)];
    let xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
    const mx = Math.max((xmax - xmin) * 0.1, 1), my = Math.max((ymax - ymin) * 0.12, 1);
    xmin -= mx; xmax += mx; ymin -= my; ymax += my;
    const m = 28;                                                        // margen para las etiquetas
    const s = Math.min((cw - 2 * m) / (xmax - xmin), (ch - 2 * m) / (ymax - ymin));   // escala 1:1 en x e y
    const cx = (xmin + xmax) / 2, cy = (ymin + ymax) / 2;
    const X = x => cw / 2 + (x - cx) * s, Y = y => ch / 2 - (y - cy) * s;
    const xv0 = cx - cw / 2 / s, xv1 = cx + cw / 2 / s, yv0 = cy - ch / 2 / s, yv1 = cy + ch / 2 / s;

    // cuadrícula
    const paso = nice(60 / s);
    g.font = '11px system-ui'; g.lineWidth = 1;
    g.textAlign = 'center'; g.textBaseline = 'top';
    for (let x = Math.ceil(xv0 / paso) * paso; x <= xv1; x += paso) {
      const px = X(x); g.strokeStyle = Math.abs(x) < paso / 1e3 ? '#8d98a8' : '#1d2430';
      g.beginPath(); g.moveTo(px, 0); g.lineTo(px, ch); g.stroke();
      g.fillStyle = '#6f7a8a'; g.fillText(+x.toFixed(6) + '', px, ch - 14);
    }
    g.textAlign = 'left'; g.textBaseline = 'middle';
    for (let y = Math.ceil(yv0 / paso) * paso; y <= yv1; y += paso) {
      const py = Y(y); g.strokeStyle = Math.abs(y) < paso / 1e3 ? '#8d98a8' : '#1d2430';
      g.beginPath(); g.moveTo(0, py); g.lineTo(cw, py); g.stroke();
      g.fillStyle = '#6f7a8a'; g.fillText(+y.toFixed(6) + '', 3, py - 7);
    }
    g.fillStyle = '#8d98a8'; g.textAlign = 'right'; g.textBaseline = 'bottom';
    g.fillText('x (cm)', cw - 4, ch - 16); g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText('y (cm)', 4, 2);

    g.save(); g.beginPath(); g.rect(0, 0, cw, ch); g.clip();

    // eje de simetría
    g.setLineDash([4, 4]); g.strokeStyle = '#4cc9f066';
    g.beginPath(); g.moveTo(X(E.h), 0); g.lineTo(X(E.h), ch); g.stroke();
    // directriz
    g.strokeStyle = '#c77dff'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(0, Y(E.directriz)); g.lineTo(cw, Y(E.directriz)); g.stroke(); g.setLineDash([]);
    // parábola
    g.strokeStyle = '#ffd23f'; g.lineWidth = 2.4; g.beginPath();
    for (let px = 0; px <= cw; px += 2) {
      const x = xv0 + px / s, py = Y(evalY(f, x));
      px ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.stroke();
    // lado recto
    g.strokeStyle = '#ff9f1c'; g.lineWidth = 2.2; g.beginPath();
    g.moveTo(X(E.extremosLR[0][0]), Y(E.extremosLR[0][1])); g.lineTo(X(E.extremosLR[1][0]), Y(E.extremosLR[1][1])); g.stroke();
    g.restore();

    // muestras
    g.fillStyle = '#ffffff55';
    for (const p of res.limpio) { g.beginPath(); g.arc(X(p.x), Y(p.y), 1.6, 0, 7); g.fill(); }

    const dot = (x, y, col, label, r = 5, dx = 8, dy = -8) => {
      g.fillStyle = col; g.strokeStyle = '#000'; g.lineWidth = 1.5; g.beginPath(); g.arc(X(x), Y(y), r, 0, 7); g.fill(); g.stroke();
      g.font = 'bold 12px system-ui'; g.textAlign = dx >= 0 ? 'left' : 'right'; g.textBaseline = 'alphabetic';
      g.lineWidth = 3; g.strokeStyle = '#0b0e13'; g.strokeText(label, X(x) + dx, Y(y) + dy); g.fillStyle = col; g.fillText(label, X(x) + dx, Y(y) + dy);
    };
    const c = (x, y) => '(' + f2(x) + ', ' + f2(y) + ')';
    const arriba = E.a < 0;       // si abre hacia abajo, las etiquetas del vértice van arriba
    res.marks.forEach((p, i) => dot(p.x, p.y, '#ff4d6d', 'P' + (i + 1) + ' ' + c(p.x, p.y), 5, i === 2 ? -8 : 8, i === 1 ? 16 : -8));
    dot(E.h, E.k, '#4cc9f0', 'V ' + c(E.h, E.k), 6, 8, arriba ? -10 : 18);
    dot(E.foco[0], E.foco[1], '#7CFC00', 'F ' + c(E.foco[0], E.foco[1]), 6, 8, arriba ? 18 : -10);
    dot(E.extremosLR[0][0], E.extremosLR[0][1], '#ff9f1c', 'L ' + c(...E.extremosLR[0]), 5, -8, arriba ? 16 : -8);
    dot(E.extremosLR[1][0], E.extremosLR[1][1], '#ff9f1c', 'R ' + c(...E.extremosLR[1]), 5, 8, arriba ? 16 : -8);
    g.font = '12px system-ui'; g.fillStyle = '#c77dff'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText('directriz y = ' + f2(E.directriz), 6, Y(E.directriz) - 5);
    g.fillStyle = '#ff9f1c'; g.textAlign = 'center';
    g.fillText('LR = ' + f2(E.LR) + ' cm', X(E.h), Y(E.foco[1]) + (arriba ? 30 : -22));
  }

  window.addEventListener('resize', () => dibujarPlano(resultado));
  window.addEventListener('beforeunload', detener);

  cargarCal();
  dibujarPlano(null);
  botones();
}

if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', iniciarApp);
if (typeof module !== 'undefined') module.exports = { parabola3, lsq, elementos, analizar, limpiar, elegirTresPuntos, Tracker };
