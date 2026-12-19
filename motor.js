/* Regnemotor for «Porteføljehjelp»
   Rene funksjoner uten nettleser, slik at de kan testes for seg (osascript -l JavaScript).
   Alle avkastninger og svingninger er per år der annet ikke står. Ukedata: 52 uker per år. */
var Motor = (function () {
"use strict";

const KONF = { lav: 0.25, middels: 0.5, hoy: 0.8 };   // sikkerhet i Black-Litterman-meninger
const TAU = 0.05;
const SKATT_ASK = 0.3784, SKATT_RENTE = 0.22;

/* ---------- Små hjelpere ---------- */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const mulv = (C, w) => C.map(row => { let s = 0; for (let j = 0; j < w.length; j++) s += row[j] * w[j]; return s; });
const quad = (w, C) => dot(w, mulv(C, w));
const sub = (C, idx) => idx.map(i => idx.map(j => C[i][j]));
const sum = a => a.reduce((s, x) => s + x, 0);

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Løser M x = b (liten, symmetrisk positiv matrise) med Gauss-eliminasjon og delvis pivotering
function solve(M, b) {
  const n = b.length, A = M.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c] || 1e-12;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / d; if (f) for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
  }
  return A.map((r, i) => r[n] / (r[i] || 1e-12));
}

/* ---------- Data ---------- */
function prepare(arr) {
  const meta = arr[0], uker = meta.uker, N = uker.length, A = new Map();
  const dager = meta.dager || [], Nd = dager.length;
  for (const rec of arr.slice(1)) {
    const p = Float64Array.from(rec.p, v => v == null ? NaN : v);
    const r = new Float64Array(N).fill(NaN);
    for (let t = 1; t < N; t++) if (p[t] > 0 && p[t - 1] > 0) r[t] = p[t] / p[t - 1] - 1;
    let first = 0; while (first < N && !(p[first] > 0)) first++;
    const d = rec.d ? Float64Array.from(rec.d, v => v == null ? NaN : v) : new Float64Array(Nd).fill(NaN);
    let last = NaN; for (let i = Nd - 1; i >= 0; i--) if (d[i] > 0) { last = d[i]; break; }
    if (!(last > 0)) last = p[N - 1];
    A.set(rec.id, { id: rec.id, t: rec.t, navn: rec.navn, sektor: rec.sektor, beskr: rec.beskr || "", kilde: rec.kilde || "", p, r, d, first, last, u: Array.isArray(rec.u) && rec.u.every(x => isFinite(x)) ? rec.u : null });
  }
  // Sparekonto: styringsrenten uke for uke (avkastning i uke t)
  const rate = Float64Array.from(meta.styringsrente || [], v => v == null ? NaN : v / 100);
  const cashW = new Float64Array(N);
  for (let t = 1; t < N; t++) { const y = isFinite(rate[t - 1]) ? rate[t - 1] : 0.02; cashW[t] = Math.pow(1 + y, 1 / 52) - 1; }
  const M = A.get("NORGE").r, U = A.get("USA").r;
  for (const a of A.values()) {
    const b = a.t === "aksje" ? beta(a.r, M, 1, N - 1) : 1;
    const rx = new Float64Array(N);
    for (let t = 1; t < N; t++) {
      if (isFinite(a.r[t])) rx[t] = a.r[t];
      else if (a.t === "fond" && a.id !== "NORGE") rx[t] = isFinite(U[t]) ? U[t] : 0;
      else if (a.t === "rente") rx[t] = cashW[t];
      else rx[t] = b * (isFinite(M[t]) ? M[t] : 0);
    }
    a.rx = rx; a.betaAll = b;
  }
  A.set("ANNEN", { id: "ANNEN", t: "aksje", navn: "Annen aksje på Oslo Børs", sektor: "Annet", beskr: "Anslag for en typisk enkeltaksje.", p: null, r: null, d: null, first: 0, last: NaN, rx: A.get("NORGE").rx, syntetisk: true });
  const rateNow = rate.length ? rate[rate.length - 1] : 0.045;
  return { meta, uker, N, dager, Nd, A, rate, cashW, rateNow, rente3: meta.rente3 != null ? meta.rente3 / 100 : null };
}
function beta(r, m, t0, t1) {
  let n = 0, sx = 0, sy = 0, sxy = 0, syy = 0;
  for (let t = t0; t <= t1; t++) { const x = r[t], y = m[t]; if (isFinite(x) && isFinite(y)) { n++; sx += x; sy += y; sxy += x * y; syy += y * y; } }
  if (n < 30) return 1;
  const cov = sxy / n - (sx / n) * (sy / n), v = syy / n - (sy / n) ** 2;
  return v > 0 ? cov / v : 1;
}

/* ---------- Kovarians med krymping (Ledoit og Wolf 2004, konstant korrelasjon) ---------- */
// X: kolonner med ukeavkastning (samme lengde T). Returnerer ukentlig kovarians og krympingsgrad.
function covariance(cols, shrink) {
  const k = cols.length, T = cols[0].length;
  const Xc = cols.map(c => { const m = sum(c) / T; return Float64Array.from(c, x => x - m); });
  const S = Array.from({ length: k }, () => new Array(k).fill(0));
  for (let i = 0; i < k; i++) for (let j = 0; j <= i; j++) { let s = 0; const a = Xc[i], b = Xc[j]; for (let t = 0; t < T; t++) s += a[t] * b[t]; S[i][j] = S[j][i] = s / T; }
  if (!shrink || k < 2) return { C: S.map(r => r.map(x => x * T / (T - 1))), delta: 0 };
  const sd = S.map((r, i) => Math.sqrt(r[i]));
  let rbar = 0; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (i !== j) rbar += S[i][j] / (sd[i] * sd[j]);
  rbar /= k * (k - 1);
  const F = S.map((r, i) => r.map((x, j) => i === j ? x : rbar * sd[i] * sd[j]));
  // pi, rho og gamma fra artikkelen
  let pi = 0, rho = 0, gamma = 0;
  const sq = Xc.map(c => Float64Array.from(c, x => x * x));
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
    let pij = 0; const a = Xc[i], b = Xc[j];
    for (let t = 0; t < T; t++) { const v = a[t] * b[t] - S[i][j]; pij += v * v; }
    pij /= T; pi += pij;
    if (i === j) rho += pij;
    else {
      let tii = 0, tjj = 0;
      for (let t = 0; t < T; t++) { const xy = a[t] * b[t] - S[i][j]; tii += (sq[i][t] - S[i][i]) * xy; tjj += (sq[j][t] - S[j][j]) * xy; }
      tii /= T; tjj /= T;
      rho += (rbar / 2) * (Math.sqrt(S[j][j] / S[i][i]) * tii + Math.sqrt(S[i][i] / S[j][j]) * tjj);
    }
    gamma += (F[i][j] - S[i][j]) ** 2;
  }
  const kappa = gamma > 0 ? (pi - rho) / gamma : 0, delta = clamp(kappa / T, 0, 1);
  return { C: S.map((r, i) => r.map((x, j) => (delta * F[i][j] + (1 - delta) * x) * T / (T - 1))), delta, rbar };
}

// Årlig varians for den midterste aksjen (medianen) av alle aksjene i datasettet, i samme periode
function typiskVarians(D, W) {
  D.typisk = D.typisk || {}; if (D.typisk[W]) return D.typisk[W];
  const v = []; for (const a of D.A.values()) if (a.t === "aksje" && !a.syntetisk) { const s = covariance([a.rx.subarray(D.N - W, D.N)], false); v.push(s.C[0][0] * 52); }
  v.sort((a, b) => a - b); return D.typisk[W] = v.length ? v[v.length >> 1] : 0;
}
// Ren historikk for én plassering, fra den første kursen siden har: avkastning per år med utbytte, svingning og største fall
function historikk(D, id) {
  const a = D.A.get(id); if (!a || !a.p) return null; const f = a.first, N = D.N, år = (N - 1 - f) * 7 / 365.25; if (!(år > 1)) return null;
  return Object.assign(serieTall(D, a.p, f), { fra: D.uker[f], utbytte: a.u });
}
function serieTall(D, v, f) {
  const N = D.N; let n = 0, s = 0, q = 0; for (let t = f + 1; t < N; t++) { const r = v[t] / v[t - 1] - 1; n++; s += r; q += r * r; }
  return { avk: Math.pow(v[N - 1] / v[f], 365.25 / ((N - 1 - f) * 7)) - 1, vol: Math.sqrt((q - s * s / n) / (n - 1) * 52), fall: maxDD(v, f, N - 1).dd };
}
// Risikotall 1–7 som på faktaarket til fond (KID, EU-forordning 2017/653, vedlegg II): svingning per år de siste 5 årene.
// Fondene bruker «VaR-ekvivalent volatilitet» fra dagskurser; uten skjevhet og tykke haler er den lik vanlig svingning per år.
const RISIKO_GRENSER = [0.005, 0.05, 0.12, 0.20, 0.30, 0.80];
function risikotall(D, v) {
  const f = Math.max(0, D.N - 1 - 260), vol = serieTall(D, v, f).vol;
  let k = 1; for (const g of RISIKO_GRENSER) if (vol >= g) k++;
  return { k, vol, fra: D.uker[f] };
}
// Dårligste hele kalenderår
function versteAar(D, v) {
  let ut = null, fra = 0; const iår = D.uker[D.N - 1].slice(0, 4);
  for (let t = 1; t < D.N; t++) if (D.uker[t].slice(0, 4) !== D.uker[t - 1].slice(0, 4)) { const r = v[t - 1] / v[fra] - 1, y = D.uker[t - 1].slice(0, 4); if (y !== iår && (!ut || r < ut.r)) ut = { r, y }; fra = t - 1; }
  return ut;
}

/* ---------- Statistikk for valgte plasseringer ---------- */
// o: { histYears, shrink, rf, mrp, fee, views: [{id, q, c}] }
function buildStats(D, ids, o) {
  const { N, A } = D, W = Math.min(N - 2, Math.round(o.histYears * 52)), t0 = N - W, k = ids.length;
  const cols = ids.map(id => A.get(id).rx.subarray(t0, N));
  const M = A.get("NORGE").rx.subarray(t0, N);
  const cv = covariance(cols, o.shrink);
  const C = cv.C.map(r => r.map(x => x * 52));
  const b = ids.map((id, i) => beta(cols[i], M, 0, W - 1));
  ids.forEach((id, i) => {
    if (A.get(id).syntetisk) { b[i] = 1; C[i][i] = Math.max(C[i][i], typiskVarians(D, W)); }   // svinger som den midterste av aksjene i datasettet
  });
  const bAdj = b.map(x => 2 / 3 * x + 1 / 3);
  const termPrem = D.rente3 != null ? D.rente3 - D.rateNow : 0;
  const muCapm = ids.map((id, i) => {
    const t = A.get(id).t;
    if (t === "fond") return o.rf + o.mrp - o.fee;
    if (t === "rente") return o.rf + termPrem - o.fee;
    return o.rf + bAdj[i] * o.mrp;
  });
  const bl = blackLitterman(C, muCapm, ids, o.views || []);
  const cagr = ids.map(id => {
    const a = A.get(id); if (!a.p) return NaN;
    const ta = Math.max(t0 - 1, a.first); const yrs = (N - 1 - ta) / 52;
    return yrs > 0.5 ? Math.pow(a.p[N - 1] / a.p[ta], 1 / yrs) - 1 : NaN;
  });
  return { ids, C, vol: ids.map((_, i) => Math.sqrt(C[i][i])), beta: b, bAdj, muCapm, mu: bl.mu, viewsUsed: bl.used, cagr, W, delta: cv.delta, rbar: cv.rbar, termPrem };
}

/* ---------- Black-Litterman: blander CAPM med egne meninger ---------- */
// Meninger er absolutte: «id gir q per år», med sikkerhet c (0–1). Omega = tau * varians * (1 - c) / c.
function blackLitterman(C, pi, ids, views) {
  const vs = views.map(v => ({ i: ids.indexOf(v.id), q: +v.q, c: KONF[v.c] || +v.c || 0.5 })).filter(v => v.i >= 0 && isFinite(v.q));
  if (!vs.length) return { mu: pi.slice(), used: [] };
  const K = vs.length;
  const Mk = vs.map((a, r) => vs.map((b, c) => TAU * C[a.i][b.i] + (r === c ? TAU * C[a.i][a.i] * (1 - a.c) / a.c : 0)));
  const x = solve(Mk, vs.map(v => v.q - pi[v.i]));
  const mu = pi.map((p, i) => p + TAU * vs.reduce((s, v, r) => s + C[i][v.i] * x[r], 0));
  return { mu, used: vs.map(v => ({ id: ids[v.i], q: v.q, c: v.c, fra: pi[v.i], til: mu[v.i] })) };
}

/* ---------- Fordelingsmetoder ---------- */
// Lik risiko: hver plassering bidrar like mye til svingningene
function erc(C) {
  const k = C.length; if (k === 1) return [1];
  let w = C.map((r, i) => 1 / Math.sqrt(r[i]));
  let s = sum(w); w = w.map(x => x / s);
  for (let it = 0; it < 800; it++) {
    const Cw = mulv(C, w), s2 = dot(w, Cw);
    let dev = 0;
    w = w.map((wi, i) => { const rc = Math.max(1e-12, wi * Cw[i] / s2); dev = Math.max(dev, Math.abs(rc - 1 / k)); return wi * Math.sqrt((1 / k) / rc); });
    s = sum(w); w = w.map(x => x / s);
    if (dev < 1e-8) break;
  }
  return w;
}
function riskContrib(w, C) {
  const Cw = mulv(C, w), s2 = dot(w, Cw);
  return w.map((x, i) => s2 > 0 ? x * Cw[i] / s2 : 0);
}
// Projeksjon på {w: sum = 1, 0 <= w <= cap} (halveringssøk etter terskelen tau)
function projCap(v, cap, out) {
  const n = v.length; cap = Math.max(cap, 1 / n + 1e-12);
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) { if (v[i] < lo) lo = v[i]; if (v[i] > hi) hi = v[i]; }
  lo -= cap + 1;
  for (let it = 0; it < 60; it++) {
    const m = (lo + hi) / 2; let s = 0;
    for (let i = 0; i < n; i++) { const x = v[i] - m; s += x <= 0 ? 0 : x >= cap ? cap : x; }
    if (s > 1) lo = m; else hi = m;
    if (hi - lo < 1e-13) break;
  }
  const tau = (lo + hi) / 2; out = out || new Float64Array(n);
  for (let i = 0; i < n; i++) { const x = v[i] - tau; out[i] = x <= 0 ? 0 : x >= cap ? cap : x; }
  return out;
}
function maxEig(C) { let v = C.map(() => 1), l = 1; for (let i = 0; i < 80; i++) { const w = mulv(C, v); l = Math.hypot(...w) || 1; v = w.map(x => x / l); } return l; }
// Minimerer ½ w'Cw − λ μ'w med akselerert projisert gradient (FISTA)
function solveMV(C, mu, lam, w0, L, cap) {
  const k = mu.length, step = 1 / L, Cf = new Float64Array(k * k);
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) Cf[i * k + j] = C[i][j];
  let w = Float64Array.from(w0 || new Array(k).fill(1 / k)), y = Float64Array.from(w), wn = new Float64Array(k), g = new Float64Array(k), tk = 1;
  for (let it = 0; it < 4000; it++) {
    for (let i = 0; i < k; i++) { let s = 0; const o = i * k; for (let j = 0; j < k; j++) s += Cf[o + j] * y[j]; g[i] = y[i] - step * (s - lam * mu[i]); }
    projCap(g, cap, wn);
    const tn = (1 + Math.sqrt(1 + 4 * tk * tk)) / 2, f = (tk - 1) / tn;
    let diff = 0;
    for (let i = 0; i < k; i++) { const d = wn[i] - w[i]; if (Math.abs(d) > diff) diff = Math.abs(d); y[i] = wn[i] + f * d; w[i] = wn[i]; }
    tk = tn;
    if (diff < 1e-9) break;
  }
  return Array.from(w);
}
// Effisient front: punkter fra lavest risiko til høyest avkastning
function frontier(C, mu, cap) {
  const k = mu.length;
  if (k === 1) return [{ vol: Math.sqrt(C[0][0]), mu: mu[0], w: [1] }];
  const L = maxEig(C), lams = [0];
  for (let i = 0; i < 28; i++) lams.push(Math.pow(10, -3 + 6 * i / 27));
  lams.push(1e6);
  let w = null; const pts = [];
  for (const lam of lams) { w = solveMV(C, mu, lam, w, L, cap); pts.push({ vol: Math.sqrt(Math.max(0, quad(w, C))), mu: dot(w, mu), w: w.slice(), lam }); }
  const out = [];
  for (const p of pts) { const last = out[out.length - 1]; if (!last || (p.mu > last.mu + 1e-7 && p.vol > last.vol - 1e-9)) out.push(p); }
  return out;
}
function mixPts(a, b, t) { return { vol: a.vol + t * (b.vol - a.vol), mu: a.mu + t * (b.mu - a.mu), w: a.w.map((x, i) => x + t * (b.w[i] - x)) }; }
// Maks Sharpe (tangentporteføljen) mot renten rf
function tangency(C, mu, rf, cap, F) {
  F = F || frontier(C, mu, cap);
  let bi = 0, bs = -Infinity;
  F.forEach((p, i) => { const s = (p.mu - rf) / Math.max(p.vol, 1e-9); if (s > bs) { bs = s; bi = i; } });
  // finere søk mellom naboene
  const L = maxEig(C), lo = F[Math.max(bi - 1, 0)].lam, hi = F[Math.min(bi + 1, F.length - 1)].lam;
  let best = F[bi];
  if (lo != null && hi != null && hi > lo) {
    let w = F[bi].w;
    for (let i = 0; i <= 16; i++) {
      const lam = lo + (hi - lo) * i / 16; w = solveMV(C, mu, lam, w, L, cap);
      const p = { vol: Math.sqrt(quad(w, C)), mu: dot(w, mu), w: w.slice(), lam };
      if ((p.mu - rf) / p.vol > (best.mu - rf) / best.vol) best = p;
    }
  }
  return best;
}
function frontierAtVol(F, v) {
  if (v <= F[0].vol) return F[0];
  for (let j = 0; j < F.length - 1; j++) if (F[j + 1].vol >= v) return mixPts(F[j], F[j + 1], (v - F[j].vol) / Math.max(F[j + 1].vol - F[j].vol, 1e-12));
  return F[F.length - 1];
}
function frontierAtMu(F, m) {
  if (m <= F[0].mu) return F[0];
  for (let j = 0; j < F.length - 1; j++) if (F[j + 1].mu >= m) return mixPts(F[j], F[j + 1], (m - F[j].mu) / Math.max(F[j + 1].mu - F[j].mu, 1e-12));
  return F[F.length - 1];
}

/* ---------- Historikk ---------- */
function mixReturns(D, ids, w, key) {
  const rr = new Float64Array(D.N);
  ids.forEach((id, i) => { if (!w[i]) return; const x = D.A.get(id)[key || "rx"]; for (let t = 1; t < D.N; t++) rr[t] += w[i] * x[t]; });
  return rr;
}
// Verdiutvikling når andelen a står i investeringene og resten i den trygge delen (safe: ukeavkastning)
function planIndex(D, rr, a, safe) {
  const v = new Float64Array(D.N); v[0] = 1;
  for (let t = 1; t < D.N; t++) v[t] = v[t - 1] * (1 + (1 - a) * safe[t] + a * rr[t]);
  return v;
}
function maxDD(v, t0, t1) {
  let peak = v[t0], pT = t0, best = 0, bP = t0, bT = t0;
  for (let t = t0; t <= t1; t++) { if (v[t] > peak) { peak = v[t]; pT = t; } const d = 1 - v[t] / peak; if (d > best) { best = d; bP = pT; bT = t; } }
  return { dd: best, peakT: bP, troughT: bT };
}
function recovery(v, d) {
  if (d.dd <= 0.0005) return 0;
  const target = v[d.peakT];
  for (let t = d.troughT; t < v.length; t++) if (v[t] >= target) return t - d.troughT;
  return null;
}
function shareForLimit(D, rr, L, safe) {
  if (!isFinite(L)) return 1;
  const f = a => maxDD(planIndex(D, rr, a, safe), 0, D.N - 1).dd;
  if (f(1) <= L) return 1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 28; i++) { const m = (lo + hi) / 2; if (f(m) <= L) lo = m; else hi = m; }
  return lo;
}
function weekIndex(D, ds) { const u = D.uker; let lo = 0, hi = u.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (u[m] < ds) lo = m + 1; else hi = m; } return lo; }
function dayIndex(D, ds) { const u = D.dager; if (!u.length || ds < u[0]) return -1; let lo = 0, hi = u.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (u[m] <= ds) lo = m; else hi = m - 1; } return lo; }

/* ---------- Planen ---------- */
// cfg: funds, stocks, stockShare, safe ("spare"|"halv"|"rente"), method ("erc"|"mv"|"ew"), riskMode ("fall"|"vol"|"mu"),
//      L (fallgrense), targetVol, targetMu, cap, histYears, shrink, rf, mrp, fee, views
function computePlan(D, cfg) {
  const has = id => D.A.has(id);
  const funds = cfg.funds.filter(id => has(id) && D.A.get(id).t === "fond");
  const stocks = cfg.stocks.filter(id => has(id) && D.A.get(id).t === "aksje" && !D.A.get(id).syntetisk);
  const b = cfg.safe === "rente" ? 1 : cfg.safe === "halv" ? 0.5 : 0;
  const risky = [...funds, ...stocks];
  const ids = [...risky, ...(b > 0 ? ["RENTE"] : [])];
  if (!ids.length) return null;
  const st = buildStats(D, ids, cfg);
  const kR = risky.length, ri = risky.map((_, i) => i), rI = b > 0 ? kR : -1;
  const muS = (1 - b) * cfg.rf + (b > 0 ? b * st.mu[rI] : 0);
  // Den trygge delen uke for uke (historisk styringsrente og rentefondet)
  const safe = new Float64Array(D.N);
  const RX = b > 0 ? D.A.get("RENTE").rx : null;
  for (let t = 1; t < D.N; t++) safe[t] = (1 - b) * D.cashW[t] + (b > 0 ? b * RX[t] : 0);

  // 1) Fordeling innenfor investeringene
  let wR = [], share = 0, Fr = null, note = null, method = cfg.method;
  if (kR) {
    const CR = sub(st.C, ri), muR = ri.map(i => st.mu[i]);
    const fi = funds.map((_, i) => i), si = stocks.map((_, i) => funds.length + i);
    share = !stocks.length ? 0 : !funds.length ? 1 : cfg.stockShare;
    if (method === "mv") {
      Fr = frontier(CR, muR, cfg.cap);
      wR = tangency(CR, muR, cfg.rf, cfg.cap, Fr).w;
    } else {
      wR = new Array(kR).fill(0);
      const inner = method === "ew" ? (C => C.map(() => 1 / C.length)) : erc;
      if (funds.length) inner(sub(CR, fi)).forEach((x, j) => { wR[fi[j]] = x * (1 - share); });
      if (stocks.length) inner(sub(CR, si)).forEach((x, j) => { wR[si[j]] = x * share; });
    }
  }
  const full = (a, w) => { const out = new Array(ids.length).fill(0); for (let i = 0; i < kR; i++) out[i] = a * w[i]; if (b > 0) out[rI] = (1 - a) * b; return out; };
  const statsAt = (a, w) => { const wf = full(a, w); return { mu: dot(wf, st.mu) + (1 - a) * (1 - b) * cfg.rf, vol: Math.sqrt(Math.max(0, quad(wf, st.C))) }; };

  // Laveste og høyeste forventede avkastning med dette utvalget (grensene på glidebryteren)
  const range = kR ? [statsAt(0, wR).mu, Math.max(statsAt(1, wR).mu, Fr ? Fr[Fr.length - 1].mu : -Infinity)] : [muS, muS];

  // 2) Hvor mye som skal stå trygt
  let own = false;
  let a = 0, rr = kR ? mixReturns(D, risky, wR) : new Float64Array(D.N);
  if (kR) {
    if (cfg.riskMode === "vol" || cfg.riskMode === "mu") {
      const key = cfg.riskMode === "vol" ? "vol" : "mu", target = cfg.riskMode === "vol" ? cfg.targetVol : cfg.targetMu;
      const top = statsAt(1, wR)[key], bottom = statsAt(0, wR)[key];
      if (target <= bottom) { a = 0; if (target < bottom - 1e-6) note = key === "vol" ? "lav" : "lavmu"; }
      else if (target <= top) { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (statsAt(m, wR)[key] < target) lo = m; else hi = m; } a = (lo + hi) / 2; }
      else if (method === "mv" && Fr) {
        const p = key === "vol" ? frontierAtVol(Fr, target) : frontierAtMu(Fr, target);
        wR = p.w; a = 1; rr = mixReturns(D, risky, wR);
        if ((key === "vol" ? p.vol : p.mu) < target - 1e-4) note = "maks";
      } else { a = 1; note = "maks"; }
    } else a = shareForLimit(D, rr, cfg.L, safe);
    // Egne vekter: brukeren har satt andelene selv. Det som ikke er fordelt, står trygt.
    if (cfg.own) {
      const o = risky.map(id => Math.max(0, +cfg.own[id] || 0)), s = sum(o);
      own = true; note = null; a = Math.min(1, s);
      if (s > 0) { wR = o.map(x => x / s); rr = mixReturns(D, risky, wR); }
      share = s > 0 ? sum(o.slice(funds.length)) / s : 0;
    }
  }
  const w = full(a, wR), cash = (1 - a) * (1 - b);
  const s = statsAt(a, wR), idx = planIndex(D, rr, a, safe), dd = maxDD(idx, 0, D.N - 1).dd;
  // Historisk ukeavkastning for hele planen (brukes i simuleringen)
  const hist = new Float64Array(D.N); for (let t = 1; t < D.N; t++) hist[t] = idx[t] / idx[t - 1] - 1;
  const rc = riskContrib(w, st.C);
  const mix = kR ? { mu: dot(wR, ri.map(i => st.mu[i])), vol: Math.sqrt(quad(wR, sub(st.C, ri))) } : null;
  return { ids, funds, stocks, risky, st, w, wR, a, b, cash, share, mu: s.mu, vol: s.vol, muS, mix, idx, hist, dd, rc, safe, note, method, Fr, range, own };
}

/* ---------- Egne vekter ---------- */
// W: andel av alle pengene per id. Det som mangler opp til 1, er den trygge delen ("_TRYGG").
// Setter summen av keys til target og lar resten krympe eller vokse i samme forhold, så alt alltid blir 100 %.
// base: forslaget, brukes som forhold når en gruppe står på null.
function shiftWeights(W, keys, target, base) {
  target = clamp(target, 0, 1);
  const all = Object.keys(W), inn = keys.filter(k => all.includes(k)), ut = all.filter(k => !inn.includes(k)), out = {};
  const fill = (ks, tot) => {
    const s = sum(ks.map(k => W[k])); let w = ks.map(k => W[k]);
    if (s <= 1e-9) { w = ks.map(k => (base && base[k]) || 0); if (sum(w) <= 1e-9) w = ks.map(() => 1); }
    const t = sum(w); ks.forEach((k, i) => { out[k] = tot * w[i] / t; });
  };
  if (!inn.length) return Object.assign({}, W);
  if (!ut.length) { fill(inn, 1); return out; }
  fill(inn, target);
  // Var alt i gruppen fra før, går det som blir til overs til den trygge delen
  if (sum(ut.map(k => W[k])) <= 1e-9 && ut.includes("_TRYGG")) ut.forEach(k => { out[k] = k === "_TRYGG" ? 1 - target : 0; });
  else fill(ut, 1 - target);
  return out;
}

/* ---------- Kriser ---------- */
const KRISER = [
  { navn: "Finanskrisen", tid: "2008–09", fra: "2008-05-16", til: "2009-03-13" },
  { navn: "Oljeprisfallet", tid: "2014–16", fra: "2014-06-20", til: "2016-02-12" },
  { navn: "Koronakrakket", tid: "2020", fra: "2020-02-14", til: "2020-03-27" },
  { navn: "Rentesjokket", tid: "2022", fra: "2021-12-31", til: "2022-10-14" }
];
function crisisTable(D, idx) {
  const ref = planIndex(D, D.A.get("NORGE").rx, 1, D.cashW), alle = maxDD(idx, 0, D.N - 1), alleR = maxDD(ref, 0, D.N - 1);
  return KRISER.map(k => {
    const i0 = weekIndex(D, k.fra), i1 = weekIndex(D, k.til);
    // Ligger bunnen for det største fallet i denne krisen, brukes det fallet. Da blir tallet det samme som «største fall» ellers på siden.
    const inni = x => x.dd > 0 && x.troughT >= i0 && x.troughT <= i1;
    const p = inni(alle) ? alle : maxDD(idx, i0, i1), r = inni(alleR) ? alleR : maxDD(ref, i0, i1);
    return Object.assign({}, k, { plan: p.dd, rec: recovery(idx, p), ref: r.dd });
  });
}

/* ---------- Simulering av fremtiden ---------- */
const NSIM = 2000;
// Normalfordelt (log-normal) avkastning måned for måned
function simNormal(mu, vol, months, lump, monthly, opts) {
  opts = opts || {};
  const R = rng(20261128), ml = (Math.log(1 + mu) - vol * vol / 2) / 12, sd = vol / Math.sqrt(12);
  const V = new Float64Array(NSIM).fill(lump), A = new Float64Array(NSIM).fill(1), B = new Float64Array(NSIM), U = new Float64Array(NSIM).fill(1), Pk = new Float64Array(NSIM).fill(1), DD = new Float64Array(NSIM);
  const recs = recorder(months, lump);
  const z = () => { const u = Math.max(R(), 1e-12), v = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  for (let m = 0; m < months; m++) {
    for (let i = 0; i < NSIM; i++) {
      const g = Math.exp(ml + sd * z());
      V[i] = (V[i] + monthly) * g; A[i] *= g; B[i] = (B[i] + 1) * g;
      U[i] *= g; if (U[i] > Pk[i]) Pk[i] = U[i]; const d = 1 - U[i] / Pk[i]; if (d > DD[i]) DD[i] = d;
    }
    recs.rec(m + 1, V, monthly);
  }
  return finish(recs, V, A, B, DD, lump, monthly, months);
}
// Ekte historiske uker trukket i blokker på 13 uker, flyttet slik at snittet blir den nøkterne forventningen
function simBoot(hist, t0, mu, months, lump, monthly, block) {
  block = block || 13;
  const R = rng(20261217), T = hist.length;
  let m0 = 0, n = 0; for (let t = t0; t < T; t++) { m0 += hist[t]; n++; }
  m0 /= n;
  const shift = Math.pow(1 + mu, 1 / 52) - 1 - m0;
  const weeks = Math.round(months * 52 / 12);
  const V = new Float64Array(NSIM).fill(lump), A = new Float64Array(NSIM).fill(1), B = new Float64Array(NSIM), U = new Float64Array(NSIM).fill(1), Pk = new Float64Array(NSIM).fill(1), DD = new Float64Array(NSIM);
  const pos = new Int32Array(NSIM), left = new Int32Array(NSIM);
  const recs = recorder(months, lump);
  const monthOf = k => Math.floor(k * 12 / 52);
  for (let k = 0; k < weeks; k++) {
    const dep = k === 0 || monthOf(k) !== monthOf(k - 1);
    for (let i = 0; i < NSIM; i++) {
      if (left[i] === 0) { pos[i] = t0 + Math.floor(R() * (T - t0)); left[i] = block; }   // sirkulære blokker: hver uke like sannsynlig
      const g = 1 + hist[pos[i]] + shift; pos[i] = pos[i] + 1 < T ? pos[i] + 1 : t0; left[i]--;
      if (dep) { V[i] += monthly; B[i] += 1; }
      V[i] *= g; A[i] *= g; B[i] *= g;
      U[i] *= g; if (U[i] > Pk[i]) Pk[i] = U[i]; const d = 1 - U[i] / Pk[i]; if (d > DD[i]) DD[i] = d;
    }
    const mNext = monthOf(k + 1);
    if (k === weeks - 1 || mNext !== monthOf(k)) recs.rec(Math.min(months, k === weeks - 1 ? months : mNext), V, monthly);
  }
  return finish(recs, V, A, B, DD, lump, monthly, months);
}
function q(sorted, p) { const x = p * (sorted.length - 1), lo = Math.floor(x), hi = Math.ceil(x); return sorted[lo] + (sorted[hi] - sorted[lo]) * (x - lo); }
function recorder(months, lump) {
  const step = Math.max(1, Math.floor(months / 160)), pts = [{ m: 0, p10: lump, p50: lump, p90: lump, inv: lump }], tmp = new Float64Array(NSIM);
  let lastM = 0;
  return { pts, rec(m, V, monthly) {
    if (m <= lastM) return;
    lastM = m;
    if (m % step === 0 || m === months) { tmp.set(V); tmp.sort(); pts.push({ m, p10: q(tmp, .1), p50: q(tmp, .5), p90: q(tmp, .9), inv: lump + monthly * m }); }
  } };
}
function finish(recs, V, A, B, DD, lump, monthly, months) {
  const inv = lump + monthly * months;
  let below = 0; for (let i = 0; i < NSIM; i++) if (V[i] < inv) below++;
  const dd = Float64Array.from(DD).sort();
  return { months, pts: recs.pts, end: recs.pts[recs.pts.length - 1], probBelow: below / NSIM, V, A, B, monthly, lump, inv, dd50: q(dd, 0.5), dd90: q(dd, 0.9) };
}
// Hva må spares hver måned for å nå målet i andelen conf av forløpene? (verdi = lump*A + x*B)
function solveGoal(sim, goal, conf, adj) {
  const need = new Float64Array(NSIM);
  for (let i = 0; i < NSIM; i++) {
    // adj gjør verdien om til etter skatt / dagens kroner; tilnærmet lineært, så vi løser med noen få iterasjoner
    let x = (goal - sim.lump * sim.A[i]) / sim.B[i];
    if (adj) for (let it = 0; it < 6; it++) { const v = adj(sim.lump * sim.A[i] + x * sim.B[i], sim.lump + x * sim.months, x); const dv = adj(sim.lump * sim.A[i] + (x + 100) * sim.B[i], sim.lump + (x + 100) * sim.months, x + 100) - v; if (dv <= 0) break; x += (goal - v) / (dv / 100); }
    need[i] = x;
  }
  need.sort();
  const m = q(need, conf);
  return m <= 0 ? 0 : Math.ceil(m / 10) * 10;
}
function probGoal(sim, goal, adj) {
  let hit = 0;
  for (let i = 0; i < NSIM; i++) { const v = adj ? adj(sim.V[i], sim.inv, sim.monthly) : sim.V[i]; if (v >= goal) hit++; }
  return hit / NSIM;
}

/* ---------- Skatt og prisstigning ---------- */
// Omtrentlig: alt i fond og aksjer står på aksjesparekonto (ASK) og skattlegges når du tar ut alt ved slutten.
// Renter på sparekonto skattlegges hvert år (trekkes fra avkastningen i simuleringen). Rentefond: 22 % av gevinsten ved salg.
function taxAdjuster(plan, months, lump, o) {
  const eq = plan.a, bond = (1 - plan.a) * plan.b, s = o.skjerming, yrs = months / 12;
  // skjermingsfradraget vokser omtrent med skjermingsrenten på det som er satt inn
  const f0 = Math.pow(1 + s, yrs) - 1; let f1 = 0;
  for (let k = 0; k < months; k++) f1 += Math.pow(1 + s, (months - k) / 12) - 1;
  return function (v, inv, monthly) {
    const mn = monthly != null ? monthly : (inv - lump) / Math.max(months, 1);
    const skj = lump * f0 + mn * f1;
    const gain = v - inv;
    const tax = SKATT_ASK * Math.max(0, eq * gain - eq * skj) + SKATT_RENTE * Math.max(0, bond * gain);
    return v - tax;
  };
}
function cashTaxDrag(plan, rf) { return plan.cash * rf * SKATT_RENTE; }
const realFactor = (infl, months) => Math.pow(1 + infl, -months / 12);

/* ---------- Test på data modellen ikke har sett (walk-forward) ---------- */
// Hvert år: anslå risiko med data før datoen, lag fordelingen, hold den i ett år.
function walkForward(D, cfg) {
  const funds = cfg.funds.filter(id => D.A.has(id) && D.A.get(id).t === "fond");
  const stocks = cfg.stocks.filter(id => D.A.has(id) && D.A.get(id).t === "aksje" && !D.A.get(id).syntetisk);
  const risky = [...funds, ...stocks]; if (!risky.length) return null;
  const W = Math.round(Math.min(cfg.histYears, 3) * 52);   // minst tre år før første fordeling
  const Wfull = Math.round(cfg.histYears * 52);
  const { N, A, uker } = D;
  const starts = []; for (let t = W + 1; t < N - 26; t++) if (uker[t].slice(0, 4) !== uker[t - 1].slice(0, 4)) starts.push(t);
  const methods = ["erc", "mv", "minvar", "ew", "obx"];
  const idx = {}; methods.forEach(m => { idx[m] = new Float64Array(N).fill(NaN); idx[m][starts[0] - 1] = 1; });
  const weightsLog = [];
  for (let s = 0; s < starts.length; s++) {
    const t = starts[s], tEnd = s + 1 < starts.length ? starts[s + 1] : N;
    const win = Math.min(Wfull, t - 1), t0 = t - win;
    // bare plasseringer som har fullstendige kurser i hele vinduet (ingen anslag)
    const ok = risky.filter(id => { const r = A.get(id).r; for (let u = t0; u < t; u++) if (!isFinite(r[u])) return false; return true; });
    const okF = ok.filter(id => A.get(id).t === "fond"), okS = ok.filter(id => A.get(id).t === "aksje");
    const cols = ok.map(id => A.get(id).r.subarray(t0, t));
    let W_ = {};
    if (ok.length) {
      const C = covariance(cols, cfg.shrink).C.map(r => r.map(x => x * 52));
      const M = A.get("NORGE").r.subarray(t0, t);
      const rfT = D.rate[t] || 0;
      const mu = ok.map((id, i) => A.get(id).t === "fond" ? rfT + cfg.mrp - cfg.fee : rfT + (2 / 3 * beta(cols[i], M, 0, win - 1) + 1 / 3) * cfg.mrp);
      const sh = !okS.length ? 0 : !okF.length ? 1 : cfg.stockShare;
      const bucket = inner => { const w = new Array(ok.length).fill(0); const fi = ok.map((id, i) => i).filter(i => A.get(ok[i]).t === "fond"), si = ok.map((id, i) => i).filter(i => A.get(ok[i]).t === "aksje"); if (fi.length) inner(sub(C, fi)).forEach((x, j) => { w[fi[j]] = x * (1 - sh); }); if (si.length) inner(sub(C, si)).forEach((x, j) => { w[si[j]] = x * sh; }); return w; };
      const F = frontier(C, mu, cfg.cap);
      W_ = { erc: bucket(erc), ew: ok.map(() => 1 / ok.length), mv: tangency(C, mu, rfT, cfg.cap, F).w, minvar: F[0].w };
      weightsLog.push({ dato: uker[t], ids: ok, w: W_ });
    }
    for (const m of methods) {
      for (let u = t; u < tEnd; u++) {
        let r = 0;
        if (m === "obx") r = A.get("NORGE").r[u];
        else if (ok.length) { const w = W_[m]; for (let i = 0; i < ok.length; i++) { const x = A.get(ok[i]).r[u]; r += w[i] * (isFinite(x) ? x : 0); } }
        idx[m][u] = idx[m][u - 1] * (1 + (isFinite(r) ? r : 0));
      }
    }
  }
  const t0 = starts[0] - 1, res = {};
  for (const m of methods) {
    const v = idx[m], yrs = (N - 1 - t0) / 52;
    const r = []; for (let u = t0 + 1; u < N; u++) r.push(v[u] / v[u - 1] - 1);
    const mean = sum(r) / r.length, sd = Math.sqrt(r.reduce((s, x) => s + (x - mean) ** 2, 0) / (r.length - 1)) * Math.sqrt(52);
    let ex = 0; for (let u = t0 + 1; u < N; u++) ex += (v[u] / v[u - 1] - 1) - D.cashW[u];
    const exAnn = ex / (N - 1 - t0) * 52;
    res[m] = { cagr: Math.pow(v[N - 1] / v[t0], 1 / yrs) - 1, vol: sd, dd: maxDD(v, t0, N - 1).dd, sharpe: exAnn / sd, idx: v };
  }
  return { start: uker[starts[0]], t0, res, rebal: starts.length, weightsLog };
}

/* ---------- Lekepenger ---------- */
// Handler lagres som {dato, id, kr} (kr > 0 kjøp, < 0 salg). Antall andeler regnes fra kursen den dagen,
// så det blir riktig også når kursene justeres for utbytte senere.
function priceWeek(D, id, t) { const a = D.A.get(id); return a && a.p ? a.p[t] : NaN; }
function priceDay(D, id, i) { const a = D.A.get(id); return a && a.d ? a.d[i] : NaN; }
// Fører opp en portefølje langs en tidsakse. axis: "uke" eller "dag".
function paperRun(D, game, axis, tEnd) {
  const price = axis === "dag" ? priceDay : priceWeek;
  const at = axis === "dag" ? ds => dayIndex(D, ds) : ds => weekIndex(D, ds);
  const dates = axis === "dag" ? D.dager : D.uker;
  const t0 = at(game.start);
  const trades = game.trades.map(tr => Object.assign({}, tr, { t: at(tr.dato) })).sort((x, y) => x.t - y.t);
  const units = new Map(); let cash = game.cash0, k = 0, inn = game.cash0;
  const series = [], invested = new Map();
  const cashRate = axis === "dag" ? Math.pow(1 + D.rateNow, 1 / 252) - 1 : null;
  for (let t = t0; t <= tEnd; t++) {
    if (t > t0) cash *= 1 + (axis === "dag" ? cashRate : D.cashW[t]);   // pengene på konto får sparerente
    while (k < trades.length && trades[k].t <= t) {
      const tr = trades[k++];
      if (tr.id === "_INN") { cash += tr.kr; inn += tr.kr; continue; }   // innskudd av nye lekepenger
      const px = price(D, tr.id, tr.t);
      if (px > 0) { units.set(tr.id, (units.get(tr.id) || 0) + tr.kr / px); invested.set(tr.id, (invested.get(tr.id) || 0) + tr.kr); cash -= tr.kr; }
    }
    let v = cash; for (const [id, u] of units) { const px = price(D, id, t); if (px > 0) v += u * px; }
    series.push({ t, dato: dates[t], v });
  }
  const hold = [...units].filter(([, u]) => u > 1e-9).map(([id, u]) => { const px = price(D, id, tEnd); return { id, u, px, v: u * px, inn: invested.get(id) || 0 }; });
  return { series, cash, hold, inn, value: series.length ? series[series.length - 1].v : game.cash0 };
}
// Sammenligning: det samme beløpet i en fast fordeling fra start (ukentlig rebalansert)
// flows: valgfrie innskudd [{dato, kr}] som settes inn i samme fordeling den dagen/uka
// cashShare: andel som står på sparekonto (får styringsrenten), resten følger ids/w
function benchRun(D, ids, w, startDs, tEnd, amount, axis, flows, cashShare) {
  const dag = axis === "dag", at = dag ? ds => dayIndex(D, ds) : ds => weekIndex(D, ds);
  const cs = cashShare || 0, t0 = at(startDs), add = new Map();
  for (const f of flows || []) { const t = Math.max(t0, at(f.dato)); add.set(t, (add.get(t) || 0) + f.kr); }
  const cr = dag ? Math.pow(1 + D.rateNow, 1 / 252) - 1 : 0, out = [];
  let v = amount + (add.get(t0) || 0); out.push({ t: t0, v });
  for (let t = t0 + 1; t <= tEnd; t++) {
    let r = 0;
    ids.forEach((id, i) => { let x; if (dag) { const a = D.A.get(id).d; x = a[t] / a[t - 1] - 1; } else x = D.A.get(id).rx[t]; r += w[i] * (isFinite(x) ? x : 0); });
    r = (1 - cs) * r + cs * (dag ? cr : D.cashW[t]);
    v = v * (1 + r) + (add.get(t) || 0); out.push({ t, v });
  }
  return out;
}

return { KONF, KRISER, NSIM, SKATT_ASK, SKATT_RENTE, clamp, dot, mulv, quad, sub, sum, rng, solve, prepare, beta, covariance, buildStats, blackLitterman,
  erc, riskContrib, projCap, solveMV, frontier, tangency, frontierAtVol, frontierAtMu, mixReturns, planIndex, maxDD, recovery, shareForLimit,
  weekIndex, dayIndex, computePlan, shiftWeights, crisisTable, simNormal, simBoot, solveGoal, probGoal, taxAdjuster, cashTaxDrag, realFactor, walkForward,
  priceWeek, priceDay, paperRun, benchRun, historikk, serieTall, versteAar, typiskVarians, RISIKO_GRENSER, risikotall };
})();
if (typeof module !== "undefined") module.exports = Motor;
