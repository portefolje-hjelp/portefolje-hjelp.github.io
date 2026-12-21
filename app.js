{
"use strict";
const M = window.Motor;

/* ---------- Hjelpere ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const NF0 = new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 0 });
const NF1 = new Intl.NumberFormat("nb-NO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nfd = d => new Intl.NumberFormat("nb-NO", { minimumFractionDigits: d, maximumFractionDigits: d });
const kr = x => NF0.format(Math.round(x)) + " kr";
const skr = x => (x >= 0 ? "+" : "−") + kr(Math.abs(x));
const pct = (x, d = 0) => nfd(d).format(100 * x) + "\u00a0%";   // hardt mellomrom: tallet og % brytes ikke fra hverandre
const spct = (x, d = 1) => (x >= 0 ? "+" : "−") + pct(Math.abs(x), d);
const mpct = (x, d = 1) => (x < 0 && +(100 * Math.abs(x)).toFixed(d) > 0 ? "−" : "") + pct(Math.abs(x), d);   // aldri «−0,0 %»
const fallPct = x => x >= 0.995 ? pct(Math.min(x, 0.999), 1) : pct(x);   // nesten alt er ikke alt: «99,7 %», ikke «100 %»
const minFall = x => x < 0.005 ? pct(0) : "−" + fallPct(x);
const NBSP = " ";
const probText = p => p < 0.005 ? "Under 1" + NBSP + "%" : p > 0.995 ? "Over 99" + NBSP + "%" : pct(p);
const pctTrim = x => nfd(2).format(100 * x).replace(/,?0+$/, "") + "\u00a0%";
const krAxis = v => Math.abs(v) >= 1e6 ? NF1.format(v / 1e6).replace(/,0$/, "") + " mill." : NF0.format(v);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const tom = x => x > 0 ? NF0.format(x) : "";   // tomt felt når ingenting er skrevet inn
// Øre droppes: «123 456,78» er 123 456. Tre siffer etter skilletegnet er tusener: «50.000».
const parseKr = s => { const n = Number(String(s).replace(/[^\d.,]/g, "").replace(/(\d)[.,]\d{0,2}$/, "$1").replace(/[^\d]/g, "")); return isFinite(n) ? Math.min(n, 1e9) : 0; };
const fmtMonths = w => { const m = Math.round(w * 12 / 52); if (m < 1) return "under en måned"; if (m < 24) return m + (m === 1 ? " måned" : " måneder"); return NF1.format(m / 12).replace(/,0$/, "") + " år"; };
const MND = ["januar","februar","mars","april","mai","juni","juli","august","september","oktober","november","desember"];
const dateNo = s => { const [y, m, d] = s.split("-").map(Number); return d + ". " + MND[m - 1] + " " + y; };
const monthNo = s => { const [y, m] = s.split("-").map(Number); return MND[m - 1].replace(/^./, c => c.toUpperCase()) + " " + y; };
const ICON_WARN = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5 1.8 17h16.4L10 2.5Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 8v4.2M10 14.6v.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const note = t => '<div class="note">' + ICON_WARN + "<span>" + t + "</span></div>";

/* ---------- Faste valg ---------- */
const PROFILER = [
  { navn: "Svært forsiktig", L: 0.05, tekst: "Tåler at verdien faller rundt 5 % i en krise." },
  { navn: "Forsiktig", L: 0.10, tekst: "Tåler at verdien faller rundt 10 % i en krise." },
  { navn: "Moderat", L: 0.20, tekst: "Tåler at verdien faller rundt 20 % i en krise." },
  { navn: "Offensiv", L: 0.30, tekst: "Tåler at verdien faller rundt 30 % i en krise." },
  { navn: "Svært offensiv", L: Infinity, tekst: "Alt i fond og aksjer. Kan falle 40–60 % i en krise." }
];
const TEST = [
  { q: "Når kan du komme til å trenge pengene?", a: ["Innen 2 år", "Om 2–5 år", "Om 5–10 år", "Om mer enn 10 år"] },
  { q: "Tenk deg at 100 000 kr har falt til 75 000 kr på noen få måneder. Hva gjør du?", a: ["Selger alt, så jeg ikke taper mer", "Selger en del", "Venter og lar pengene stå", "Kjøper mer mens det er billig"] },
  { q: "Hva er viktigst for deg?", a: ["Å ikke tape penger", "Litt vekst, men lite svingning", "God vekst, og jeg tåler en del svingning", "Høyest mulig vekst over tid"] },
  { q: "Har du en buffer på konto til uforutsette utgifter?", a: ["Nei", "Under én månedslønn", "1–3 månedslønner", "Mer enn 3 månedslønner"] },
  { q: "Hvor mye erfaring har du med fond eller aksjer?", a: ["Ingen", "Litt, med fond", "En del, med fond og aksjer", "Mye, over flere år"] }
];
const METHOD_HINT = {
  erc: "Hver plassering bidrar like mye til svingningene. Trenger ingen spådom om avkastning.",
  mv: "Høyest forventet avkastning per svingning (maks Sharpe), med CAPM og meningene dine.",
  ew: "Like mye penger i hver plassering innenfor fond og aksjer. Brukes som kontroll."
};
// 0 og tomme lister betyr «ikke fylt ut ennå». muSet sier om brukeren har valgt avkastning eller risiko.
const DEFAULTS = { mode: "fast", lump: 0, monthly: 0, goal: 0, goalConf: 0, years: 0, profile: 3,
  funds: [], stocks: [], stockShare: 0.25,
  rf: 0.045, mrp: 0.05, fee: 0.002, histYears: 5, muSet: false, laget: false, own: null,
  adv: false, safe: "spare", method: "erc", riskMode: "mu", targetVol: 0.10, targetMu: 0, cap: 0.35, shrink: true, sim: "boot",
  views: [], tax: false, real: false, infl: 0.025, skj: 0.036, c2: 0.005, c3: 0.015 };
const EMPTY_HOLD = { cash: 0, kont: 0, rows: [{ id: "", kr: 0 }], example: false, mnd: null, risiko: null, kilde: "ny", maalKr: 0, maalAr: 0 };
const LDEF = { mode: "maskin", amount: 0, startSel: "", maskin: null, idag: null };
const KEY_PLAN = "hvor-pengene-plan-v1", KEY_HOLD = "hvor-pengene-eier-v1", KEY_REMEMBER = "hvor-pengene-husk-v1", KEY_LEKE = "hvor-pengene-leke-v1", KEY_MIN = "hvor-pengene-min-v1";
const copy = o => JSON.parse(JSON.stringify(o));
// Plan, beholdning og tidsmaskin lagres bare i denne nettleseren (localStorage), og bare med «Husk».
// «Min portefølje» lagres i Claude-kontoen (db, privat del) eller på enheten, etter brukerens eget valg.
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ingen lagring */ } }
};
// Leser bare kjente felt, så ukjente verdier i lagringen aldri kommer inn i siden.
function load(key, def) {
  const raw = store.get(key); if (!raw) return copy(def);
  try { const o = JSON.parse(raw), out = copy(def); for (const k of Object.keys(def)) if (o && k in o) out[k] = o[k];
    if (key === KEY_PLAN && o && !("laget" in o)) out.laget = "gml";
    if (key === KEY_PLAN && o && !("muSet" in o)) out.muSet = "gml";   // lagret før avkastningen ble et eget valg
    if (key === KEY_HOLD && o && o.example === true) return copy(def);
    return out; } catch (e) { return copy(def); }
}
let remember = store.get(KEY_REMEMBER) === "1";
let S = remember ? load(KEY_PLAN, DEFAULTS) : copy(DEFAULTS);
let H = remember ? load(KEY_HOLD, EMPTY_HOLD) : copy(EMPTY_HOLD);
let L = remember ? load(KEY_LEKE, LDEF) : copy(LDEF);
let testAns = [];
let D = null;
function save() {
  // En annen fane kan ha slettet alt eller fjernet «Husk». Da skal ikke denne fanen lagre på nytt.
  if (!remember || store.get(KEY_REMEMBER) !== "1") { remember = false; return; }
  store.set(KEY_PLAN, JSON.stringify(S)); store.set(KEY_HOLD, JSON.stringify(H)); store.set(KEY_LEKE, JSON.stringify(L));
}
// Min portefølje har egen lagring og slettes bare med «Slett alt fra denne enheten» (min) eller «Slett porteføljen».
function forget(min) { [KEY_REMEMBER, KEY_PLAN, KEY_HOLD, KEY_LEKE].concat(min ? [KEY_MIN] : []).forEach(k => store.del(k)); if (min && mpWhere === "lokal") MP = null; }
const assetsOf = t => D ? [...D.A.values()].filter(a => a.t === t && !a.syntetisk) : [];
const nm = id => D.A.get(id).navn;
const kontoNavn = () => H.kont > 0 ? "Sparekonto og kontanter" : "Sparekonto";

/* ---------- Plan ---------- */
// Enkel visning bruker alltid lik risiko, fallgrense og ekte historiske uker.
function cfgOf() {
  const adv = S.adv;
  return { funds: S.funds, stocks: S.stocks, stockShare: S.stockShare, safe: S.safe,
    method: adv ? S.method : "erc", riskMode: adv ? S.riskMode : "mu", L: PROFILER[S.profile - 1].L,
    targetVol: S.targetVol, targetMu: S.targetMu, cap: adv ? S.cap : 0.35, histYears: S.histYears,
    shrink: adv ? S.shrink : true, rf: S.rf, mrp: S.mrp, fee: S.fee, views: adv ? S.views : [], own: S.own && S.own.key === ownKey() ? S.own.w : null };
}
// Egne vekter gjelder bare så lenge avkastningen og utvalget er det samme som da de ble satt.
function ownKey() {
  const rm = S.adv ? S.riskMode : "mu";
  return JSON.stringify([S.funds, S.stocks, S.stockShare, S.safe, S.adv ? S.method : "erc", rm, rm === "mu" ? S.targetMu : rm === "vol" ? S.targetVol : S.profile]);
}
const up1000 = x => Math.ceil(x * 1000 - 1e-6) / 1000, dn1000 = x => Math.round(x * 1000) / 1000;
// Forventet avkastning som tilsvarer en risikoprofil (brukes av risikotesten og for planer lagret før)
function muForProfile(p) {
  const P = M.computePlan(D, Object.assign(visCfg(), { riskMode: "fall", L: PROFILER[p - 1].L, own: null }));
  return P ? clamp(dn1000(P.mu), dn1000(P.range[0]), up1000(P.range[1])) : S.targetMu;
}
// Risikotallet 1–7 for planen profilen gir, så testen bruker samme skala som resten av siden
function rtForProfile(p) {
  const P = M.computePlan(D, Object.assign(visCfg(), { riskMode: "fall", L: PROFILER[p - 1].L, own: null }));
  return P && P.idx ? M.risikotall(D, P.idx).k : null;
}
// Før brukeren har valgt noe å eie, vises fallet for et globalt og et norsk indeksfond
const harValgt = () => [...S.funds, ...S.stocks].some(id => D.A.has(id));
const visCfg = () => harValgt() ? cfgOf() : Object.assign(cfgOf(), { funds: ["GLOBAL", "NORGE"], stocks: [], safe: "spare", method: "erc", own: null, views: [] });
let visCache = { key: "", P: null };
function visPlan() {
  if (harValgt()) return getPlan();
  const c = visCfg(), key = JSON.stringify(c); if (visCache.key !== key) visCache = { key, P: M.computePlan(D, c) };
  return visCache.P;
}
// Vektene vises når brukeren har trykket «Lag plan». Etterpå følger de med når noe endres.
const vekterKlare = () => S.laget === true && S.muSet === true && harValgt();
const minPlan = () => vekterKlare() ? getPlan() : null;
function mangler() {
  const rm = S.adv ? S.riskMode : "mu", maal = S.mode === "maal";
  const L_ = [[S.muSet === true, rm === "fall" ? "Velg hvor stort fall du tåler" : rm === "vol" ? "Velg hvor mye det kan svinge" : "Skriv hvor mye du vil tjene i året", rm === "fall" ? "prof-1" : rm === "vol" ? "in-tvol" : "in-mu"]];
  if (maal) L_.push([S.goal > 0, "Skriv inn sparemålet", "in-goal"]); else L_.push([S.lump > 0 || S.monthly > 0, "Skriv inn hvor mye du har eller kan spare", "in-lump"]);
  L_.push([S.years > 0, maal ? "Skriv når du vil nå målet" : "Skriv hvor lenge pengene skal stå", "in-years"]);
  if (maal) L_.push([S.goalConf > 0, "Velg hvor sikker du vil være", "conf-50"]);
  L_.push([harValgt(), "Velg fond eller aksjer", "fund-GLOBAL"]);
  return L_;
}
const planKlar = () => mangler().every(x => x[0]);
const planVises = () => S.laget === true && planKlar();
// Ønsket avkastning holdes innenfor det utvalget kan gi
function fixTarget() {
  if ((S.adv ? S.riskMode : "mu") !== "mu") return;
  if (S.muSet !== true) return;
  const P = visPlan(); if (!P || !P.risky.length) return;
  const m = clamp(S.targetMu, dn1000(P.range[0]), up1000(P.range[1]));
  if (Math.abs(m - S.targetMu) > 1e-9) S.targetMu = m;
}
let planCache = { key: "", P: null };
function getPlan() {
  const cfg = cfgOf(), key = JSON.stringify(cfg);
  if (planCache.key !== key) planCache = { key, P: M.computePlan(D, cfg) };
  return planCache.P;
}
const simCache = new Map();
function runSim(mu, vol, hist, months, lump, monthly, tag) {
  const type = S.adv ? S.sim : "boot";
  const key = [type, mu, vol, months, lump, monthly, tag].join("|");
  if (simCache.has(key)) return simCache.get(key);
  const sim = type === "norm" ? M.simNormal(mu, vol, months, lump, monthly) : M.simBoot(hist, 1, mu, months, lump, monthly, 13);
  simCache.set(key, sim); if (simCache.size > 6) simCache.delete(simCache.keys().next().value);
  return sim;
}
// Gjør en verdi om til etter skatt og/eller dagens kroner. like: {a, b, cash}
function adjFor(like, months, lump) {
  if (!S.tax && !S.real) return null;
  const tax = S.tax ? M.taxAdjuster(like, months, lump, { skjerming: S.skj }) : null, rf = S.real ? M.realFactor(S.infl, months) : 1;
  return (v, inv, monthly) => (tax ? tax(v, inv, monthly) : v) * rf;
}
const muNet = (like, mu) => mu - (S.tax ? like.cash * S.rf * M.SKATT_RENTE : 0);
const adjLabel = () => S.tax && S.real ? "etter skatt, i dagens kroner" : S.tax ? "etter skatt" : S.real ? "i dagens kroner" : "";

/* ---------- Tegning: fordeling ---------- */
// Prosenter som summerer til 100. d = antall desimaler.
function round100(v, d = 0) {
  const s = v.reduce((a, b) => a + b, 0), k = Math.pow(10, d); if (!(s > 0)) return v.map(() => 0);
  const x = v.map(a => 100 * k * a / s), f = x.map(Math.floor); let rest = 100 * k - f.reduce((a, b) => a + b, 0);
  x.map((a, i) => [a - f[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rest > 0) { f[i]++; rest--; } });
  return f.map(a => a / k);
}
function segBar(parts) {
  const p100 = round100(parts.map(p => p.v)); parts.forEach((p, i) => { if (!p.h) p.h = p100[i] + "\u00a0%"; });
  const vis = parts.filter(p => p.v > 0.0005);
  const label = vis.map(p => p.navn + " " + p.h).join(", ");
  let h = '<div class="segbar" role="img" aria-label="' + esc(label) + '">';
  for (const p of vis) h += '<div class="seg c-' + p.c + '" style="flex:' + p.v.toFixed(5) + ' 1 0">' + (p.v >= 0.09 ? "<span>" + p.h + "</span>" : "") + "</div>";
  h += '</div><div class="seg-legend">';
  for (const p of vis) h += '<span><i class="sw c-' + p.c + '"></i>' + esc(p.navn) + " <b>" + p.h + "</b>" + (p.kr != null ? ' <span class="hero-sub">' + kr(p.kr) + "</span>" : "") + "</span>";
  return h + "</div>";
}
const calcRow = (a, b, sum) => '<div class="ln' + (sum ? " sum" : "") + '"><span>' + a + "</span><b>" + b + "</b></div>";
function fillRange(el) { const a = +el.min || 0, b = +el.max || 100; el.style.setProperty("--p", (b > a ? 100 * (el.value - a) / (b - a) : 0).toFixed(2) + "%"); }
function fillRanges() { document.querySelectorAll("input[type=range]").forEach(fillRange); }

/* ---------- Avkastning mot fall (forsiden og steg 1) ---------- */
let maalMsg = "";
function renderTarget(p) {
  const P = visPlan(), el = $("#" + p + "-tmu"), inp = $("#" + p + "-mu"), dd = $("#" + p + "-dd"), txt = $("#" + p + "-txt"), mode = S.adv ? S.riskMode : "mu", satt = S.muSet === true;
  if (!P) return;
  const lo = dn1000(P.range[0]), hi = up1000(P.range[1]), v = P.own || mode !== "mu" ? P.mu : S.targetMu;
  el.min = (lo * 100).toFixed(1); el.max = (hi * 100).toFixed(1); el.value = ((satt ? v : lo) * 100).toFixed(1); el.classList.toggle("tom", !satt);
  if (document.activeElement !== inp) inp.value = satt ? nfd(1).format(100 * v) : "";
  dd.textContent = satt ? (P.dd > 0.0005 ? "−" : "") + pct(P.dd) : "–"; dd.classList.toggle("tom", !satt);
  el.setAttribute("aria-valuetext", satt ? pct(P.mu, 1) + " i året, største fall " + pct(P.dd) : "Ikke valgt");
  $("#" + p + "-mu-l").textContent = P.own ? "i snitt med dine vekter" : "i snitt per år";
  $("#" + p + "-lo").textContent = "alt trygt, " + pct(lo, 1) + " før skatt"; $("#" + p + "-hi").textContent = "alt investert, " + pct(hi, 1);
  fillRange(el);
  if (!satt) { txt.textContent = "Skriv et tall mellom " + nfd(1).format(100 * lo) + " og " + nfd(1).format(100 * hi) + ", eller dra i linjen. Da ser du hvor mye du måtte ha tålt."; return; }
  const A = EKS;   // samme faste eksempel som krisene og regnestykket
  txt.innerHTML = (maalMsg ? "<b>" + esc(maalMsg) + "</b> " : "") + (P.dd > 0.0005
    ? "Eksempel: i det verste fallet siden 2008 ville " + kr(A) + " ha blitt til <b>" + kr(A * (1 - P.dd)) + "</b>. Avkastningen er et anslag, ikke et løfte."
    : "Alt står trygt, så verdien svinger ikke. Du tjener bare renten.") + (harValgt() ? (p === "in" ? " Fallet er regnet med fondene du har valgt, så det kan være annerledes enn på Hjem." : "") : " Foreløpig regnet med et globalt og et norsk indeksfond. Tallene endres når du velger fond selv.");
}

/* ---------- Vektene ---------- */
const safeName = () => S.safe === "spare" ? "Sparekonto" : S.safe === "rente" ? "Rentefond" : "Sparekonto og rentefond";
// Hele kroner som summerer nøyaktig til beløpet (største rest får kronen som mangler). Brukes både i vektene og i «Slik gjør du det i praksis».
const fordelKr = (sum, ws) => { const r = ws.map(w => sum * w), b = r.map(Math.floor); let igjen = Math.round(sum) - b.reduce((x, y) => x + y, 0); r.map((x, i) => [x - b[i], i]).sort((x, y) => y[0] - x[0]).forEach(([, i]) => { if (igjen > 0) { b[i]++; igjen--; } }); return b; };
// hele = true: aksjene rundes ned til hele aksjer (siste kurs), og det som blir til overs, legges i fondene (eller på sparekonto uten fond)
function kronerMap(P, sum, hele) {
  const ks = ["_KONTO", ...P.ids], ws = [P.cash, ...P.ids.map((_, i) => P.w[i])], t = ws.reduce((x, y) => x + y, 0) || 1, b = fordelKr(sum, ws.map(w => w / t));
  const m = new Map(ks.map((k, i) => [k, b[i]])), antall = new Map();
  if (hele) {
    let rest = 0;
    for (const id of P.ids) { const a = D.A.get(id); if (a.t !== "aksje") continue; const px = a.last; if (!(px > 0)) continue; const n = Math.floor((m.get(id) || 0) / px), v = Math.round(n * px); rest += (m.get(id) || 0) - v; m.set(id, v); antall.set(id, n); }
    if (rest > 0) {
      const fond = P.ids.filter(id => D.A.get(id).t === "fond" && (m.get(id) || 0) > 0), mot = fond.length ? fond : ["_KONTO"], sw = mot.reduce((x, id) => x + (m.get(id) || 0), 0);
      const til = fordelKr(rest, mot.map(id => sw > 0 ? (m.get(id) || 0) / sw : 1 / mot.length)); mot.forEach((id, i) => m.set(id, (m.get(id) || 0) + til[i]));
    }
  }
  m.set("_TRYGG", (m.get("_KONTO") || 0) + (m.get("RENTE") || 0)); m.antall = antall; return m;
}
const krSum = (m, keys) => keys.reduce((s, k) => s + (m.get(k) || 0), 0);
function weightMap(P) {
  const W = {}; let s = 0; P.risky.forEach((id, i) => { W[id] = P.w[i]; s += P.w[i]; }); W._TRYGG = Math.max(0, 1 - s); return W;
}
function groupsOf(P) {
  const W = weightMap(P), sum = ks => ks.reduce((s, k) => s + W[k], 0), g = [{ navn: S.safe === "rente" && P.cash > 0.0005 ? "Sparekonto og rentefond" : safeName(), c: S.safe === "rente" ? "rente" : "spare", keys: ["_TRYGG"] }];
  if (P.funds.length) g.push({ navn: "Fond", c: "fond", keys: P.funds });
  if (P.stocks.length) g.push({ navn: "Enkeltaksjer", c: "aksje", keys: P.stocks });
  g.forEach(x => { x.v = sum(x.keys); }); const h = round100(g.map(x => x.v)); g.forEach((x, i) => { x.h = h[i] + "\u00a0%"; });
  return g;
}
function setWeight(keys, target) {
  const P = getPlan(); if (!P || !P.risky.length) return;
  const base = M.computePlan(D, Object.assign(cfgOf(), { own: null })), W = M.shiftWeights(weightMap(P), keys, target, weightMap(base));
  delete W._TRYGG; S.own = { key: ownKey(), w: W };
  const N = getPlan(); renderTarget("in"); renderAlloc(N); scheduleSoon();
}
// Radene bygges bare på nytt når utvalget endres, så glidebryteren ikke mister taket mens du drar
function weightRows(el, rows) {
  const sig = JSON.stringify(rows.map(r => [r.k, r.navn]));
  if (el.dataset.sig !== sig) {
    el.dataset.sig = sig;
    el.innerHTML = rows.map((r, i) => '<div class="w-row' + (r.big ? " big" : "") + '"><label class="w-name" for="' + el.id + "-" + i + '"><i class="sw c-' + r.c + '"></i><span>' + esc(r.navn) + "<small></small></span></label>" +
      (r.fast ? "<span></span>" : '<input type="range" id="' + el.id + "-" + i + '" min="0" max="100" step="' + (r.big ? 1 : 0.5) + '" data-w="' + r.k + '" style="--c:var(--' + r.c + ')">') + '<span class="w-pct"></span><span class="w-kr"></span></div>').join("");
  }
  rows.forEach((r, i) => {
    const q = el.children[i], inp = $("input", q);
    if (inp) { if (document.activeElement !== inp || Math.abs(inp.value / 100 - r.v) > 0.006) inp.value = (100 * r.v).toFixed(1); inp.setAttribute("aria-valuetext", r.h); fillRange(inp); }
    $(".w-pct", q).textContent = r.h; $(".w-name small", q).textContent = r.sub || "";
    const kl = r.kl != null ? r.kl : r.v * S.lump, km = r.km != null ? r.km : r.v * r.mnd;
    $(".w-kr", q).innerHTML = S.lump > 0 ? kr(kl) + (r.mnd > 0 ? "<small>" + kr(km) + " i mnd</small>" : "") : r.mnd > 0 ? kr(km) + "<small>i mnd</small>" : "";
  });
}
// Regnestykket for forventet avkastning: andel ganger forventning, lagt sammen
function muCalc(P) {
  const W = weightMap(P), g = groupsOf(P); let h = "<h3>Slik blir det " + pct(P.mu, 1) + " i året</h3>";
  for (const x of g) {
    if (x.v < 0.0005) continue;
    const mu = x.keys[0] === "_TRYGG" ? P.muS : x.keys.reduce((s, id) => s + W[id] * P.st.mu[P.ids.indexOf(id)], 0) / x.v;
    h += calcRow(esc(x.navn) + ": " + pct(x.v, 1) + " av pengene × " + pct(mu, 2), pct(x.v * mu, 2));
  }
  h += calcRow("Ventet i snitt per år", pct(P.mu, 2), true) + "<p>Fond og aksjer regnes som sparerenten pluss et påslag for risiko. Det er et anslag fra finansfaget, ikke fjorårets vekst.</p>";
  if (P.dd > 0.0005) {
    const d = M.maxDD(P.idx, 0, D.N - 1), A = EKS;   // eksempel, ikke beløpet ditt
    h += '<h3 style="margin-top:16px">Slik blir fallet ' + pct(P.dd) + "</h3>" + calcRow("På toppen, " + dateNo(D.uker[d.peakT]), kr(A)) + calcRow("På bunnen, " + dateNo(D.uker[d.troughT]), kr(A * (1 - P.dd))) + calcRow("Fall", "−" + kr(A * P.dd), true) +
      "<p>Dette er det verste fallet siden 2008 hvis du hadde hatt akkurat disse vektene. Et nytt krakk kan bli verre.</p>";
  }
  return h;
}
function renderAlloc(P) {
  const ok = !!P, title = $("#r-title"), pill = $("#r-profile");
  $("#r-alloc").hidden = !ok; $("#r-empty").hidden = ok; $("#r-praksis-k").hidden = !ok;
  if (!ok) {
    pill.hidden = true;
    if (planKlar()) { title.textContent = "Alt er klart"; $("#r-empty").innerHTML = '<p>Trykk på knappen, så regner siden ut vektene og viser hva pengene kan bli til fra i dag.</p><button type="button" class="btn" data-lag style="margin-top:16px">Lag plan</button>'; return false; }
    title.textContent = "Fyll inn dette først";
    const hake = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2 5 8.6l4.6-5" fill="none" stroke="var(--on-accent)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    $("#r-empty").innerHTML = '<ul class="mangler">' + mangler().map(x => '<li class="' + (x[0] ? "ok" : "") + '"><button type="button" data-felt="' + x[2] + '"><span class="ring">' + (x[0] ? hake : "") + "</span>" + x[1] + (x[0] ? '<span class="vh"> (ferdig)</span>' : "") + "</button></li>").join("") + "</ul>";
    return false;
  }
  const cfg = cfgOf(), mnd = S.mode === "maal" ? lastMonthly || 0 : S.monthly, g = groupsOf(P), idx = id => P.ids.indexOf(id);
  title.textContent = P.own ? "Dine vekter" : "Foreslåtte vekter";
  pill.hidden = false; pill.textContent = "Ventet " + pct(P.mu, 1) + " i året · verste fall " + pct(P.dd);
  const parts = [{ navn: "Sparekonto", c: "spare", v: P.cash }]; if (P.b > 0) parts.push({ navn: "Rentefond", c: "rente", v: P.w[idx("RENTE")] });
  // Stolpen bruker samme avrunding som radene under
  // Like beløp på sparekonto og i rentefond får lik prosent (den ekstra prosenten går til rentefondet bare når de er ulike)
  const trygg = parseInt(g[0].h), rv = P.b > 0 ? 1 - P.cash - P.risky.reduce((x, id, i) => x + P.w[i], 0) : 0, lik = P.b > 0 && Math.abs(P.cash - rv) < 0.0005;
  const ch = P.b > 0 ? (lik ? Math.floor(trygg / 2) : Math.min(trygg, Math.round(100 * P.cash))) : trygg; const halv = (trygg % 2 ? nfd(1).format(trygg / 2) : trygg / 2) + "\u00a0%"; parts[0].h = lik ? halv : ch + "\u00a0%"; if (parts[1]) parts[1].h = lik ? halv : trygg - ch + "\u00a0%";
  for (const x of g.slice(1)) parts.push({ navn: x.navn, c: x.c, v: x.v, h: x.h });
  $("#r-bar").innerHTML = segBar(parts.filter(p => p.v > 0.0005 || p.c !== "spare"));
  const mL = kronerMap(P, S.lump), mM = kronerMap(P, mnd || 0);
  weightRows($("#w-grp"), g.map(x => ({ k: x.keys.join(" "), navn: x.navn, c: x.c, v: x.v, h: x.h, big: true, mnd, fast: !P.risky.length, kl: krSum(mL, x.keys), km: krSum(mM, x.keys) })));
  $("#w-more").hidden = !P.risky.length;
  weightRows($("#w-each"), P.risky.map((id, i) => {
    const a = D.A.get(id), w = P.w[i], rc = Math.max(0, P.rc[i]);
    let sub = "Står for " + pct(rc) + " av svingningene";
    if (a.t === "aksje" && a.last > 0 && (mL.get(id) || 0) >= a.last) sub += ", rundt " + NF1.format((mL.get(id) || 0) / a.last).replace(/,0$/, "") + " aksjer à ca. " + kr(a.last);
    if (S.adv) sub += ". Svinger " + pct(P.st.vol[i]) + " i året, forventet " + pct(P.st.mu[i], 1);
    return { k: id, navn: a.navn, c: a.t === "fond" ? "fond" : "aksje", v: w, h: pct(w, 1), sub, mnd, kl: mL.get(id) || 0, km: mM.get(id) || 0 };
  }));
  const own = $("#r-own"); own.hidden = !P.own;
  if (P.own) {
    const B = M.computePlan(D, Object.assign({}, cfg, { own: null })), gb = groupsOf(B);
    own.innerHTML = "<span>Du har endret vektene. Siden foreslo " + gb.map(x => esc(x.navn.toLowerCase()) + " " + x.h).join(", ") + ": ventet " + pct(B.mu, 1) + " og fall " + pct(B.dd) + '.</span><button type="button" class="btn-2" data-own-reset>Tilbake til forslaget</button>';
  }
  $("#r-calc").innerHTML = muCalc(P);
  // Merknader
  const sShare = P.stocks.reduce((s, id) => s + P.w[idx(id)], 0); let n = "";
  if (S.years < 3 && P.a > 0.3) n += note("Penger du trenger innen tre år, bør stort sett stå trygt. Vurder lavere avkastning og mindre risiko.");
  const stor = P.stocks.map(id => [id, P.w[idx(id)]]).sort((a, b) => b[1] - a[1])[0];
  if (stor && stor[1] > 0.15) n += note(esc(nm(stor[0])) + " er " + pct(stor[1]) + " av pengene. Går det dårlig med det ene selskapet, merkes det godt. Et fond sprer risikoen.");
  if (P.note === "maks" && cfg.riskMode === "vol") n += note("Målet er høyere enn det investeringene dine svinger. Alt er investert.");
  if (P.note === "lav") n += '<p class="plain-note">Selv den trygge delen alene svinger mer enn målet ditt. Derfor står alt trygt.</p>';
  if (cfg.method === "mv" && P.stocks.length && sShare < 0.02 && !P.own) n += '<p class="plain-note">Markowitz gir enkeltaksjene nesten ingenting. Med CAPM får du ikke betalt for risiko du kan spre bort. Legg inn en mening under «Modellen» hvis du tror noe annet.</p>';
  if (P.b > 0 && P.st.mu[idx("RENTE")] < S.rf) n += '<p class="plain-note">Rentefondet ventes nå å gi ' + pct(P.st.mu[idx("RENTE")], 1) + ", litt mindre enn sparekontoen, fordi treårsrenten er lavere enn styringsrenten. Det svinger også litt.</p>";
  if (P.risky.length) n += '<p class="plain-note">Endrer du én vekt, tilpasser de andre seg så summen blir 100 %. <button type="button" class="link-btn" data-scroll="m-w">Hvordan foreslår siden vektene?</button></p>';
  $("#r-note").innerHTML = n;
  return true;
}

/* ---------- En portefølje med lekepenger: verdi, diagram og nøkkeltall (forsiden og Min portefølje) ---------- */
const pfUi = { hj: { per: "alt", key: "" }, mp: { per: "alt", key: "" } };
const PERIODER = [["5", "1 uke", "siste uke"], ["21", "1 md.", "siste måned"], ["63", "3 md.", "siste tre måneder"], ["alt", "Fra start", ""]];
function pfStats(game) {
  const tNow = D.Nd - 1, run = M.paperRun(D, game, "dag", tNow), flows = game.trades.filter(t => t.id === "_INN").map(t => ({ dato: t.dato, kr: t.kr }));
  const obx = M.benchRun(D, ["NORGE"], [1], game.start, tNow, game.cash0, "dag", flows, 0), t0 = run.series[0].t, add = new Map();
  for (const f of flows) { const t = Math.max(t0, M.dayIndex(D, f.dato)); add.set(t, (add.get(t) || 0) + f.kr); }
  // Indeks uten innskudd, så nye lekepenger ikke ser ut som gevinst
  const ix = s => { const o = new Float64Array(s.length); o[0] = 100; for (let i = 1; i < s.length; i++) o[i] = o[i - 1] * (s[i - 1].v > 0 ? (s[i].v - (add.get(s[i].t) || 0)) / s[i - 1].v : 1); return o; };
  const i1 = ix(run.series), i2 = ix(obx), n = run.series.length;
  return { run, obx, flows, add, n, dates: run.series.map(p => D.dager[p.t]), i1, i2, dd: M.maxDD(i1, 0, n - 1), dd2: M.maxDD(i2, 0, n - 1).dd, obxV: obx[obx.length - 1].v, ch: run.value - run.inn };
}
function pfClear(pre) { for (const x of ["per", "legend", "chart", "keys"]) $("#" + pre + "-" + x).innerHTML = ""; $("#" + pre + "-calc").hidden = true; }
const gc = x => x >= 0 ? "gain-pos" : "gain-neg";
function renderPf(pre, game) {
  const q = pfStats(game), ui = pfUi[pre], run = q.run, v = run.value, n = q.n, id = x => $("#" + pre + "-" + x);
  const pers = PERIODER.filter(p => p[0] === "alt" ? n > 6 : n - 1 > +p[0]); if (!pers.some(p => p[0] === ui.per)) ui.per = "alt";
  const i0 = ui.per === "alt" ? 0 : n - 1 - +ui.per, navn = (PERIODER.find(p => p[0] === ui.per) || [])[2];
  let kr_ = q.ch, pr = q.ch / run.inn;
  if (i0 > 0) { let inn = 0; for (let i = i0 + 1; i < n; i++) inn += q.add.get(run.series[i].t) || 0; kr_ = v - run.series[i0].v - inn; pr = q.i1[n - 1] / q.i1[i0] - 1; }
  id("head").innerHTML = '<div class="hero-val">' + kr(v) + '</div><p class="pf-ch"><span class="' + gc(kr_) + '" style="color:' + (kr_ >= 0 ? "var(--accent)" : "var(--neg)") + ';font-weight:600">' + skr(kr_) + " (" + spct(pr) + ")</span> <span>" + (i0 > 0 ? navn : "siden " + esc(dateNo(game.start))) + "</span></p>";
  id("per").innerHTML = pers.length > 1 ? pers.map(p => '<button type="button" data-per="' + p[0] + '" aria-pressed="' + (p[0] === ui.per) + '">' + p[1] + "</button>").join("") : "";
  if (n > 1) {
    const jevn = !q.flows.length && i0 > 0 ? run.series[i0].v / q.obx[i0].v : 1;
    const lines = [{ navn: "Porteføljen", color: "var(--accent)", v: run.series.slice(i0).map(p => p.v), strong: true }, { navn: "Samme beløp i Oslo Børs", color: "var(--ref)", v: q.obx.slice(i0).map(p => p.v * jevn) }];
    const P = minPlan();
    if (P && P.risky.length) { const pv = M.benchRun(D, P.ids, P.w.map(x => x / Math.max(1e-9, 1 - P.cash)), game.start, D.Nd - 1, game.cash0, "dag", q.flows, P.cash), f = jevn === 1 ? 1 : run.series[i0].v / pv[i0].v; lines.push({ navn: "Planen din", color: "var(--fond)", v: pv.slice(i0).map(p => p.v * f), dash: true }); }
    id("legend").innerHTML = lines.map(l => '<span><i class="k-lineb" style="background:' + l.color + '"></i>' + esc(l.navn) + "</span>").join("");
    drawLines(id("chart"), q.dates.slice(i0), lines, { label: "Verdien av porteføljen over tid", bands: [] }); resizeObs.observe(id("chart"));
  } else { id("legend").innerHTML = ""; id("chart").innerHTML = '<p class="hint">Kursene er fra ' + esc(dateNo(D.dager[D.Nd - 1])) + ". Diagrammet kommer når siden får nyere kurser. Kom tilbake om noen dager.</p>"; }
  const inv = v > 0 ? 1 - run.cash / v : 0;
  const keys = [["gevinst", "Gevinst", spct(q.ch / run.inn), gc(q.ch)], ["fall", "Største fall", (q.dd.dd > 0.0005 ? "−" : "") + pct(q.dd.dd, 1), ""], ["bors", "Oslo Børs", spct(q.obxV / run.inn - 1), ""], ["inv", "Investert", pct(inv), ""]];
  id("keys").innerHTML = keys.map(k => '<button type="button" class="key" data-key="' + k[0] + '" aria-pressed="' + (ui.key === k[0]) + '" aria-controls="' + pre + '-calc"><span>' + k[1] + '</span><b class="' + k[3] + '">' + k[2] + "</b><i>" + (ui.key === k[0] ? "Skjul regnestykket" : "Se regnestykket") + "</i></button>").join("");
  let h = "";
  if (ui.key === "gevinst") h = "<h3>Gevinst</h3>" + calcRow("Verdi nå", kr(v)) + calcRow("Minus det som er satt inn", "−" + kr(run.inn)) + calcRow("Gevinst", skr(q.ch), true) + calcRow("Delt på det som er satt inn", spct(q.ch / run.inn)) + "<p>Utbytte er med. Kurtasje og skatt er ikke trukket fra.</p>";
  else if (ui.key === "fall") h = q.dd.dd > 0.0005 ? "<h3>Største fall</h3>" + (q.flows.length
      ? calcRow("100 kr satt inn ved start var på toppen " + dateNo(q.dates[q.dd.peakT]), nfd(2).format(q.i1[q.dd.peakT]) + " kr") + calcRow("På bunnen " + dateNo(q.dates[q.dd.troughT]), nfd(2).format(q.i1[q.dd.troughT]) + " kr")
      : calcRow("På toppen, " + dateNo(q.dates[q.dd.peakT]), kr(run.series[q.dd.peakT].v)) + calcRow("På bunnen, " + dateNo(q.dates[q.dd.troughT]), kr(run.series[q.dd.troughT].v))) + calcRow("Fall fra topp til bunn", "−" + pct(q.dd.dd, 1), true) + "<p>Dette er det mest verdien har falt underveis. Oslo Børs falt " + pct(q.dd2, 1) + " på det meste i samme tid. Perioden er kort, så et større fall kan komme.</p>" : "<h3>Største fall</h3><p>Verdien har ikke falt ennå.</p>";
  else if (ui.key === "bors") h = "<h3>Samme beløp i Oslo Børs</h3>" + calcRow("Verdi nå hvis alt stod i norsk indeksfond", kr(q.obxV)) + calcRow("Verdien av porteføljen", kr(v)) + calcRow("Forskjell", skr(v - q.obxV), true) + "<p>" + (inv < 0.95 ? "Porteføljen har " + pct(1 - inv) + " på konto. Da stiger den mindre når børsen går opp, og faller mindre når den går ned." : "Nesten alt er investert, så forskjellen kommer av hva du har valgt å eie.") + "</p>";
  else if (ui.key === "inv") h = "<h3>Investert</h3>" + calcRow("I fond og aksjer", kr(v - run.cash)) + calcRow("På konto", kr(run.cash)) + calcRow("Verdi nå", kr(v), true) + calcRow("Andel i fond og aksjer", pct(inv)) + "<p>Bare den investerte delen svinger. Pengene på konto får sparerenten.</p>";
  id("calc").hidden = !h; id("calc").innerHTML = h;
  id("hold").innerHTML = holdTable(run, n);
}
function spark(id, n) {
  const N = D.Nd, k = Math.max(n, 22), v = []; for (let t = Math.max(0, N - k); t < N; t++) { const p = M.priceDay(D, id, t); if (p > 0) v.push(p); }
  if (v.length < 2) return "";
  const lo = Math.min(...v), hi = Math.max(...v), opp = v[v.length - 1] >= v[0];
  return '<svg class="spark" viewBox="0 0 92 28" aria-hidden="true"><path stroke="var(--' + (opp ? "accent" : "neg") + ')" d="' + v.map((p, i) => (i ? "L" : "M") + (i / (v.length - 1) * 92).toFixed(1) + "," + (26 - 24 * (p - lo) / (hi - lo || 1)).toFixed(1)).join("") + '"/></svg>';
}
function holdTable(run, n) {
  const hold = run.hold.filter(x => x.v > 0.5 && D.A.has(x.id)).sort((a, b) => b.v - a.v), v = run.value, N = D.Nd;
  if (!hold.length) return '<p class="empty">Alt står på konto (' + kr(run.cash) + "). Kjøp et fond eller en aksje for å komme i gang.</p>";
  let h = '<div class="tbl-wrap"><table class="hold-t"><thead><tr><th>Navn</th><th>Utvikling</th><th>Siste dag</th><th>Verdi</th><th>Gevinst</th><th>Andel</th></tr></thead><tbody>';
  for (const x of hold) {
    const g = x.v - x.inn, d = N > 1 ? M.priceDay(D, x.id, N - 1) / M.priceDay(D, x.id, N - 2) - 1 : NaN;
    h += "<tr><td>" + esc(nm(x.id)) + "</td><td>" + spark(x.id, n) + '</td><td class="' + (Math.abs(d) < 0.0005 ? "" : gc(d)) + '">' + (isFinite(d) ? (Math.abs(d) < 0.0005 ? pct(0, 1) : spct(d)) : "–") + "</td><td>" + kr(x.v) + '</td><td class="' + gc(g) + '">' + skr(g) + "</td><td>" + pct(x.v / v) + "</td></tr>";
  }
  h += "<tr><td>På konto</td><td></td><td>–</td><td>" + kr(run.cash) + "</td><td>–</td><td>" + pct(run.cash / v) + "</td></tr></tbody></table></div>";
  return h + '<p class="hint" style="margin-top:10px">Siste dag er ' + esc(dateNo(D.dager[N - 1])) + ". Gevinst er verdien nå minus det som er kjøpt for, etter salg.</p>";
}

/* ---------- Årene som går: samme film på forsiden og når planen lages ---------- */
// Ekte ukekurser fra 2008. Utsnittet vokser med tiden, så et krakk først fyller hele bildet og siden blir et hakk i kurven.
let film = null, pfilm = null;
const mndNo = s => { const [y, m] = s.split("-").map(Number); return MND[m - 1] + " " + y; };
const KRISENAVN = [["2008-09", "2009-12", "Finanskrisen"], ["2011-05", "2012-01", "Gjeldskrisen"], ["2014-09", "2016-06", "Oljeprisfallet"], ["2018-10", "2019-01", "Høsten 2018"], ["2020-02", "2020-06", "Korona"], ["2022-05", "2022-12", "Rentesjokket"], ["2025-02", "2025-06", "Våren 2025"]];
// Fall på mer enn 10 % fra topp til bunn. Et fall er over når minst halvparten er hentet inn igjen.
function finnFall(v) {
  const ut = []; let a = 0, b = 0;
  for (let t = 1; t <= v.length; t++) {
    const slutt = t === v.length, dd = v[a] > 0 ? 1 - v[b] / v[a] : 0;
    if (dd > 0.1 && (slutt || v[t] >= v[b] + 0.5 * (v[a] - v[b]))) {
      const m = D.uker[b].slice(0, 7), n = KRISENAVN.find(x => m >= x[0] && m <= x[1]);
      ut.push({ navn: n ? n[2] : mndNo(D.uker[b]).replace(/^./, c => c.toUpperCase()), kjent: !!n, dd, a, b }); a = b = t; continue;
    }
    if (slutt) break;
    if (v[t] >= v[a]) a = b = t; else if (v[t] < v[b]) b = t;
  }
  return ut;
}
// Verdien uke for uke: et beløp i januar 2008, og eventuelt sparing i starten av hver måned
function verdier(idx, start, mnd) {
  const v = new Float64Array(D.N); v[0] = start || mnd;
  for (let t = 1; t < D.N; t++) v[t] = v[t - 1] * idx[t] / idx[t - 1] + (mnd && D.uker[t].slice(0, 7) !== D.uker[t - 1].slice(0, 7) ? mnd : 0);
  return v;
}
function lagFilm(id, v, sek, slutt) {
  const N = D.N, fall = finnFall(v), tid = new Float64Array(N), topp = new Float64Array(N); let m = 0, verst = 0;
  // Fallene spilles saktere, så man rekker å kjenne på dem
  for (let i = 0; i < N; i++) { if (i) tid[i] = tid[i - 1] + (fall.some(f => i > f.a && i <= f.b) ? 3 : 1); m = Math.max(m, v[i]); topp[i] = m; if (m > 0) verst = Math.max(verst, 1 - v[i] / m); }
  return { id, N, v, fall, tid, topp, verst, lengde: sek, slutt, pos: 0, sek: 0, gar: false, ferdig: false, raf: 0, sist: 0 };
}
function filmPos(F) {
  const T = F.tid, mål = T[F.N - 1] * Math.max(0, Math.min(1, F.sek / F.lengde)); let lo = 0, hi = F.N - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= mål) lo = m; else hi = m; }
  return lo + (mål - T[lo]) / (T[hi] - T[lo]);
}
function filmTegn(F) {
  if (!F) return; const el = $("#" + F.id), W = el.clientWidth, H = el.clientHeight; if (!W) return;
  const p = F.pos, i = Math.min(F.N - 1, Math.floor(p)), fr = p - i, nå = i + 1 < F.N ? F.v[i] + fr * (F.v[i + 1] - F.v[i]) : F.v[i];
  const xm = Math.max(130, Math.min(F.N - 1, p * 1.04)), ym = Math.max(F.v[0] * 1.5, Math.max(F.topp[i], nå) * 1.1);
  const L = 8, R = 22 + 7 * NF0.format(ym).length, B = 26, T = 14;
  const X = t => L + (W - L - R) * t / xm, Y = v => T + (H - T - B) * (1 - v / ym), c = (x, y) => x.toFixed(1) + " " + y.toFixed(1);
  let g = "";
  for (const v of niceTicks(0, ym, 4)) if (v <= ym) g += '<path d="M' + L + " " + Y(v).toFixed(1) + "H" + (W - R) + '" stroke="var(--' + (v ? "line" : "axis") + ')"/><text x="' + (W - R + 8) + '" y="' + (Y(v) + 4).toFixed(1) + '">' + NF0.format(v) + " kr</text>";
  const år0 = +D.uker[0].slice(0, 4), span = xm / 52, steg = span < 5 ? 1 : span < 11 ? 2 : W < 520 ? 5 : 3;
  for (let y = år0 + steg; (y - år0) * 52.18 < xm - 12; y += steg) g += '<text x="' + X((y - år0) * 52.18).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + y + "</text>";
  let d = "M" + c(X(0), Y(F.v[0])); for (let t = 1; t <= i; t++) d += "L" + c(X(t), Y(F.v[t])); d += "L" + c(X(p), Y(nå));
  let r = "", lab = "", na = null; const merk = [];
  for (const f of F.fall) {
    if (p <= f.a) continue; const e = Math.min(p, f.b), n = Math.floor(e);
    // Mens fallet pågår, blir linjen rød først når verdien er mer enn 10 % under toppen (som teksten under grafen sier)
    if (p < f.b) { let lav = nå; for (let t = f.a; t <= n; t++) lav = Math.min(lav, F.v[t]); if (lav > F.v[f.a] * 0.9) continue; } let q = "M" + c(X(f.a), Y(F.v[f.a])); for (let t = f.a + 1; t <= n; t++) q += "L" + c(X(t), Y(F.v[t])); if (p < f.b) q += "L" + c(X(p), Y(nå));
    r += '<path d="' + q + '" fill="none" stroke="var(--neg)" stroke-width="2.6" stroke-linejoin="round"/>';
    if (p < f.b) na = f;
    else merk.push(f);
  }
  // De største fallene får navn først, hver krise én gang. Resten står bare i rødt.
  const satt = [], smal = W < 520, bred = smal ? 40 : 125;
  for (const f of merk.filter(f => f.kjent).sort((a, b) => b.dd - a.dd)) {
    if (satt.some(s => s[2] === f.navn)) continue;
    const x = Math.max(L + bred / 2, X(f.b)), y = Math.min(H - B - 5, Y(F.v[f.b]) + 20); if (satt.some(s => Math.abs(s[0] - x) < bred && Math.abs(s[1] - y) < 18)) continue;
    satt.push([x, y, f.navn]); lab += '<text class="fall-t" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="middle">' + (smal ? "" : esc(f.navn) + " ") + "−" + fallPct(f.dd) + "</text>";
  }
  el.innerHTML = '<svg viewBox="0 0 ' + W + " " + H + '" aria-hidden="true">' + g + '<path d="' + d + "L" + c(X(p), Y(0)) + "L" + c(X(0), Y(0)) + 'Z" fill="var(--accent-wash)"/><path d="' + d + '" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linejoin="round"/>' + r + lab + '<circle cx="' + X(p).toFixed(1) + '" cy="' + Y(nå).toFixed(1) + '" r="6" fill="var(--' + (na ? "neg" : "accent") + ')" stroke="var(--' + (F.id === "film" ? "bg" : "surface") + ')" stroke-width="2.5"/></svg>';
  $("#" + F.id + "-kr").textContent = kr(nå); $("#" + F.id + "-dato").textContent = mndNo(F.ferdig ? D.meta.oppdatert : D.uker[i]);
  const h = F.ferdig ? F.slutt : na ? '<span class="fallt">' + esc(na.navn) + ": ned " + fallPct(Math.max(0, 1 - nå / F.v[na.a])) + " fra toppen.</span> Ville du ha solgt nå?" : "Følg linjen. Den blir rød når verdien faller mer enn 10 %.";
  if (F.tekst !== h) { F.tekst = h; $("#" + F.id + "-txt").innerHTML = h; }
}
function filmKnappTekst(F) { const b = $("#" + F.id + "-btn"); b.disabled = false; b.textContent = F.gar ? "Pause" : F.ferdig ? "Spill av igjen" : "Spill av"; }
function filmSlutt(F) { cancelAnimationFrame(F.raf); F.pos = F.N - 1; F.sek = F.lengde; F.ferdig = true; F.gar = false; filmKnappTekst(F); filmTegn(F); }
function filmSpill(F) {
  if (F.ferdig) { F.sek = 0; F.pos = 0; F.ferdig = false; }
  F.gar = true; F.sist = performance.now(); filmKnappTekst(F); cancelAnimationFrame(F.raf);
  const steg = nå => {
    if (!F.gar) return;
    F.sek += Math.max(0, Math.min(0.1, (nå - F.sist) / 1000)); F.sist = nå;
    if (F.sek >= F.lengde) { filmSlutt(F); return; }
    F.pos = filmPos(F); filmTegn(F); F.raf = requestAnimationFrame(steg);
  };
  F.raf = requestAnimationFrame(steg);
}
function filmStopp(F) { if (F && F.gar) { F.gar = false; F.auto = true; filmKnappTekst(F); } }
function filmKnapp(F) { if (!F) return; if (F.gar) { filmStopp(F); F.auto = false; } else filmSpill(F); }
const lite = () => matchMedia("(prefers-reduced-motion: reduce)").matches;   // den som vil ha lite bevegelse, får hele kurven med en gang
const fallTekst = F => F.fall.filter(f => f.kjent && !F.fall.some(g => g.navn === f.navn && g.dd > f.dd)).map(f => f.navn + " " + fallPct(f.dd)).join(", ");
function renderFilm() {
  if (film) { if (film.auto) { film.auto = false; filmSpill(film); } else filmTegn(film); return; }
  const start = 100000, v = verdier(M.planIndex(D, M.mixReturns(D, ["NORGE"], [1]), 1, D.cashW), start, 0);
  film = lagFilm("film", v, 22, ""); const siste = v[D.N - 1];
  film.slutt = kr(start) + " ble til <b>" + kr(siste) + '</b>. Men på det verste var <span class="fallt">' + pct(film.verst) + "</span> borte. Utbytte er med. Før kostnader og skatt, og ingen garanti for årene som kommer.";
  $("#film").setAttribute("aria-label", kr(start) + " i en norsk indeks fra januar 2008 ble til " + kr(siste) + " i " + mndNo(D.meta.oppdatert) + ". Store fall underveis: " + fallTekst(film) + ".");
  new ResizeObserver(() => { if (!film.gar) filmTegn(film); }).observe($("#film"));
  if (lite()) filmSlutt(film); else filmSpill(film);
}

/* ---------- Lag plan: filmen viser brukerens fordeling siden 2008, med et fast eksempelbeløp ---------- */
const PLAN_SEK = 8;
let pfilmKey = "", pfilmObs = null;
const EKS = 100000;   // fast eksempelbeløp for alt som ser bakover til 2008
function planFilm(P, mnd) {
  const key = planCache.key;   // fast eksempel: beløpene brukeren skriver inn, er ikke med
  if (pfilm && pfilmKey === key) { if (!pfilm.gar) filmTegn(pfilm); return; }
  if (pfilm) { pfilm.gar = false; cancelAnimationFrame(pfilm.raf); }
  pfilmKey = key; const v = verdier(P.idx, EKS, 0), siste = v[D.N - 1]; pfilm = lagFilm("pfilm", v, PLAN_SEK, "");
  $("#pfilm-sub").textContent = kr(EKS) + " i januar 2008, fordelt slik planen din er. Bare et eksempel: du starter i dag.";
  pfilm.slutt = "Beløpet hadde blitt til <b>" + kr(siste) + '</b>. På det verste falt verdien <span class="fallt">' + pct(pfilm.verst) + "</span>. Før kostnader og skatt. Det sier ikke hva som skjer videre.";
  $("#pfilm").setAttribute("aria-label", "Planen din fra januar 2008 til " + mndNo(D.meta.oppdatert) + ": " + kr(siste) + " til slutt, og største fall " + pct(pfilm.verst) + "." + (pfilm.fall.length ? " Store fall underveis: " + fallTekst(pfilm) + "." : ""));
  if (!pfilmObs) { pfilmObs = new ResizeObserver(() => { if (pfilm && !pfilm.gar) filmTegn(pfilm); }); pfilmObs.observe($("#pfilm")); }
  filmSlutt(pfilm);
}
function lagPlan() {
  const m = mangler().find(x => !x[0]), err = $("#lag-err");
  err.hidden = !m;
  if (m) { err.textContent = "Mangler: " + m[1].replace(/^./, c => c.toLowerCase()) + "."; const f = document.getElementById(m[2]); if (f) { f.scrollIntoView({ block: "center" }); f.focus({ preventScroll: true }); } return; }
  S.laget = true; renderPlan(); saveSoon();
  $("#r-title").focus({ preventScroll: true }); $("#resultater").scrollIntoView({ block: "start" });
  if (!pfilm || lite()) return;
  filmVedSyn(pfilm, "plan");   // Planen er klar med en gang, og ingen må vente på filmen
}
// Spoler til start og spiller når kortet kommer til syne
function filmVedSyn(F, side) {
  if (!F || lite()) return; F.sek = 0; F.pos = 0; F.ferdig = false; filmTegn(F); filmKnappTekst(F);
  const io = new IntersectionObserver(e => { if (!e.some(x => x.isIntersecting)) return; io.disconnect(); if ((F === pfilm || F === hfilm) && !F.gar && !F.ferdig && currentView() === side) filmSpill(F); }, { threshold: 0.15 });
  io.observe($("#" + F.id));
}

/* ---------- Forsiden ---------- */
function renderHomePlan() {
  const P = minPlan(); $("#hp-plan").hidden = !P; $("#hp-go").textContent = P ? "Juster vektene" : "Lag din egen plan"; if (!P) return;
  const g = groupsOf(P);
  $("#hp-bar").innerHTML = '<div class="segbar" aria-hidden="true">' + g.filter(x => x.v > 0.0005).map(x => '<div class="seg c-' + x.c + '" style="flex:' + x.v.toFixed(5) + ' 1 0"></div>').join("") + "</div>";
  $("#hp-rows").innerHTML = g.map(x => '<div class="w-row" style="grid-template-columns:minmax(0,1fr) 60px 100px"><span class="w-name"><i class="sw c-' + x.c + '"></i>' + esc(x.navn) + '</span><span class="w-pct">' + x.h + '</span><span class="w-kr">' + (S.lump > 0 ? kr(x.v * S.lump) : "") + "</span></div>").join("");
  $("#hp-calc").innerHTML = muCalc(P);
}
const LAER = { funds: ["GLOBAL", "NORGE"], stocks: ["EQNR", "DNB", "TEL", "MOWI", "KOG"], stockShare: 0.25 };   // bare til forklaringene
let learnDone = false;
function renderHome() {
  fixTarget(); renderFilm();
  const eget = !!MP && !!D.Nd; $("#hj-kort").hidden = !eget; $("#home").classList.toggle("eget", eget);
  if (eget) renderPf("hj", MP);
  renderTarget("hp"); renderHomePlan();
  if (learnDone) return; learnDone = true;
  const cfg = Object.assign(cfgOf(), LAER, { method: "erc", safe: "spare", riskMode: "mu", own: null, views: [] });
  const E = M.computePlan(D, cfg), sv = id => pct(E.st.vol[E.ids.indexOf(id)]);
  if (E.ids.includes("EQNR") && E.ids.includes("GLOBAL")) $("#lr-svinger").innerHTML = "Equinor-aksjen har svingt rundt <b>" + sv("EQNR") + "</b> i året de siste " + S.histYears + " årene. Det globale indeksfondet har svingt rundt <b>" + sv("GLOBAL") + "</b>.";
  $("#lr-regel").innerHTML = "Siden regner med " + pctTrim(S.rf) + " på sparekonto og rundt " + pct(S.rf + S.mrp - S.fee, 1) + " i brede indeksfond.";
  const lo = E.range[0], hi = E.range[1], mål = [lo, lo + (hi - lo) * 0.25, lo + (hi - lo) * 0.5, lo + (hi - lo) * 0.75, hi];
  $("#lr-tabell").innerHTML = "<table><thead><tr><th>Ventet per år</th><th>I fond og aksjer</th><th>Største fall</th></tr></thead><tbody>" + mål.map(m => { const Q = M.computePlan(D, Object.assign({}, cfg, { targetMu: m })); return "<tr><td>" + pct(Q.mu, 1) + "</td><td>" + pct(Q.a) + "</td><td>" + (Q.dd > 0.0005 ? "−" : "") + pct(Q.dd) + "</td></tr>"; }).join("") + "</tbody></table>";
}

/* ---------- Tegning: diagrammer ---------- */
function niceStep(raw) { const p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; }
function niceTicks(lo, hi, n) {
  const st = niceStep(Math.max(hi - lo, 1e-9) / n), a = Math.floor(lo / st + 1e-9) * st, out = [];
  for (let i = 0; i < 60; i++) { const v = +(a + i * st).toFixed(10); out.push(v); if (v >= hi - 1e-12) break; }
  return out;
}
const charts = {};
function placeTip(el, tip, x, y, W) {
  const cw = el.clientWidth, scale = cw / W, tw = tip.offsetWidth;
  let left = x * scale + 14; if (left + tw > cw) left = x * scale - tw - 14; left = Math.max(0, left);
  tip.style.left = left + "px"; tip.style.top = Math.max(0, y * scale - 10) + "px";
}
function drawFan(el, pts, M_, goal) {
  charts.fan = { el, fn: drawFan, args: [pts, M_, goal], w: Math.round(el.clientWidth) };
  const W = Math.max(300, el.clientWidth), H = W < 560 ? 230 : 280, ml = 70, mr = 16, mt = 12, mb = 28;
  const top = Math.max(...pts.map(p => Math.max(p.p90, p.inv)), goal || 0);
  const ticks = niceTicks(0, top, 4), yMax = ticks[ticks.length - 1];
  const X = m => ml + (m / M_) * (W - ml - mr), Y = v => mt + (1 - v / yMax) * (H - mt - mb);
  const yrs = M_ / 12, ys = yrs <= 6 ? 1 : yrs <= 12 ? 2 : yrs <= 25 ? 5 : 10;
  const e = pts[pts.length - 1];
  let s = '<svg viewBox="0 0 ' + W + " " + H + '" tabindex="0" role="img" aria-label="Mulig verdi de neste ' + yrs + ' årene. Middels ' + esc(kr(e.p50)) + ", dårlig utfall " + esc(kr(e.p10)) + ", godt utfall " + esc(kr(e.p90)) + '.">';
  for (const t of ticks) s += '<line class="grid" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + Y(t) + '" y2="' + Y(t) + '"/><text class="tick" x="' + (ml - 8) + '" y="' + (Y(t) + 4) + '" text-anchor="end">' + krAxis(t) + "</text>";
  for (let y = 0; y <= yrs + 1e-9; y += ys) s += '<text class="tick" x="' + X(y * 12) + '" y="' + (H - 8) + '" text-anchor="middle">' + y + " år</text>";
  s += '<polygon class="band" points="' + pts.map(p => X(p.m) + "," + Y(p.p90)).join(" ") + " " + pts.slice().reverse().map(p => X(p.m) + "," + Y(p.p10)).join(" ") + '"/>';
  s += '<polyline class="inv" points="' + pts.map(p => X(p.m) + "," + Y(p.inv)).join(" ") + '"/>';
  if (goal) s += '<line class="goal" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + Y(goal) + '" y2="' + Y(goal) + '"/><text class="goal-t" x="' + (ml + 6) + '" y="' + (Y(goal) - 6) + '">Mål ' + esc(kr(goal)) + "</text>";
  s += '<polyline class="med" points="' + pts.map(p => X(p.m) + "," + Y(p.p50)).join(" ") + '"/>';
  s += '<line class="axis" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + Y(0) + '" y2="' + Y(0) + '"/>';
  s += '<circle class="dot-acc" cx="' + X(e.m) + '" cy="' + Y(e.p50) + '" r="4.5"/>';
  s += '<line class="xhair" x1="0" x2="0" y1="' + mt + '" y2="' + (H - mb) + '" visibility="hidden"/><circle class="dot-acc xdot" r="4.5" cx="0" cy="0" visibility="hidden"/>';
  s += '<rect x="' + ml + '" y="' + mt + '" width="' + (W - ml - mr) + '" height="' + (H - mt - mb) + '" fill="transparent"/></svg><div class="tip" hidden></div>';
  el.innerHTML = s;
  const svg = el.querySelector("svg"), tip = el.querySelector(".tip"), xh = svg.querySelector(".xhair"), xd = svg.querySelector(".xdot");
  let cur = pts.length - 1;
  const show = i => {
    cur = clamp(i, 0, pts.length - 1); const p = pts[cur], x = X(p.m);
    xh.setAttribute("x1", x); xh.setAttribute("x2", x); xh.setAttribute("visibility", "visible");
    xd.setAttribute("cx", x); xd.setAttribute("cy", Y(p.p50)); xd.setAttribute("visibility", "visible");
    const yy = Math.floor(p.m / 12), mm = p.m % 12;
    tip.innerHTML = '<div class="tip-h">Etter ' + (yy ? yy + " år" : "") + (yy && mm ? " og " : "") + (mm ? mm + " mnd" : "") + (p.m === 0 ? "start" : "") + "</div>" +
      '<div class="tip-row"><i style="background:var(--accent);opacity:.35;height:8px"></i><b>' + kr(p.p90) + "</b> godt utfall</div>" +
      '<div class="tip-row"><i style="background:var(--accent)"></i><b>' + kr(p.p50) + "</b> middels</div>" +
      '<div class="tip-row"><i style="background:var(--accent);opacity:.35;height:8px"></i><b>' + kr(p.p10) + "</b> dårlig utfall</div>" +
      '<div class="tip-row"><i style="background:var(--ref)"></i><b>' + kr(p.inv) + "</b> satt inn</div>";
    tip.hidden = false; placeTip(el, tip, x, Y(p.p90), W);
  };
  const hide = () => { tip.hidden = true; xh.setAttribute("visibility", "hidden"); xd.setAttribute("visibility", "hidden"); };
  svg.addEventListener("pointermove", ev => {
    const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) * (W / r.width), m = clamp((x - ml) / (W - ml - mr), 0, 1) * M_;
    let bi = 0, bd = Infinity; pts.forEach((p, i) => { const d = Math.abs(p.m - m); if (d < bd) { bd = d; bi = i; } }); show(bi);
  });
  svg.addEventListener("pointerleave", hide);
  svg.addEventListener("focus", () => show(cur)); svg.addEventListener("blur", hide);
  svg.addEventListener("keydown", ev => {
    const per = Math.max(1, Math.round(12 / Math.max(1, pts[1] ? pts[1].m : 1)));
    if (ev.key === "ArrowRight") { show(cur + per); ev.preventDefault(); } else if (ev.key === "ArrowLeft") { show(cur - per); ev.preventDefault(); }
  });
}
// Linjediagram over tid. lines: [{navn, color, v: [...], strong}], dates: [...] (ISO), fmt: verdi -> tekst
function drawLines(el, dates, lines, opts) {
  charts[el.id] = { el, fn: drawLines, args: [dates, lines, opts], w: Math.round(el.clientWidth) };
  const W = Math.max(300, el.clientWidth), H = W < 560 ? 240 : 300, ml = 64, mr = 16, mt = 12, mb = 28, n = dates.length;
  if (n < 2) { el.innerHTML = ""; return; }
  let lo = Infinity, hi = -Infinity;
  for (const l of lines) for (const v of l.v) if (isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (opts.zero != null) { lo = Math.min(lo, opts.zero); hi = Math.max(hi, opts.zero); }
  const pad = (hi - lo) * 0.06 || hi * 0.05 || 1;
  const ticks = niceTicks(Math.max(0, lo - pad), hi + pad, 4), yMin = ticks[0], yMax = ticks[ticks.length - 1];
  const X = i => ml + (i / (n - 1)) * (W - ml - mr), Y = v => mt + (1 - (v - yMin) / (yMax - yMin)) * (H - mt - mb);
  let s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(opts.label || "Utvikling over tid") + '">';
  for (const b of opts.bands || []) { const x0 = X(b.i0), x1 = X(b.i1); if (x1 > x0) s += '<rect class="crisis-band" x="' + x0 + '" y="' + mt + '" width="' + (x1 - x0) + '" height="' + (H - mt - mb) + '"/>'; }
  for (const t of ticks) s += '<line class="grid" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + Y(t) + '" y2="' + Y(t) + '"/><text class="tick" x="' + (ml - 8) + '" y="' + (Y(t) + 4) + '" text-anchor="end">' + esc(opts.fmtAxis ? opts.fmtAxis(t) : krAxis(t)) + "</text>";
  if (opts.zero != null) s += '<line class="zero" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + Y(opts.zero) + '" y2="' + Y(opts.zero) + '"/>';
  // årstall på x-aksen
  const y0 = +dates[0].slice(0, 4), y1 = +dates[n - 1].slice(0, 4), span = y1 - y0, ystep = span <= 2 ? 0 : span <= 6 ? 1 : span <= 12 ? 2 : 4;
  if (ystep) { for (let i = 1; i < n; i++) { const y = +dates[i].slice(0, 4); if (y !== +dates[i - 1].slice(0, 4) && (y - y0) % ystep === 0) s += '<text class="tick" x="' + X(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + y + "</text>"; } }
  else { s += '<text class="tick" x="' + X(0) + '" y="' + (H - 8) + '" text-anchor="start">' + esc(dateNo(dates[0])) + '</text><text class="tick" x="' + X(n - 1) + '" y="' + (H - 8) + '" text-anchor="end">' + esc(dateNo(dates[n - 1])) + "</text>"; }
  const order = lines.slice().sort((a, b) => (a.strong ? 1 : 0) - (b.strong ? 1 : 0));
  for (const l of order) {
    let d = "", pen = false;
    l.v.forEach((v, i) => { if (!isFinite(v)) { pen = false; return; } d += (pen ? "L" : "M") + X(i).toFixed(1) + "," + Y(v).toFixed(1); pen = true; });
    s += '<path class="ln' + (l.strong ? "" : " thin") + '" d="' + d + '" stroke="' + l.color + '"' + (l.dash ? ' stroke-dasharray="5 4"' : "") + "/>";
  }
  s += '<line class="xhair" x1="0" x2="0" y1="' + mt + '" y2="' + (H - mb) + '" visibility="hidden"/>';
  s += '<line class="axis" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + (H - mb) + '" y2="' + (H - mb) + '"/>';
  s += '<rect x="' + ml + '" y="' + mt + '" width="' + (W - ml - mr) + '" height="' + (H - mt - mb) + '" fill="transparent"/></svg><div class="tip" hidden></div>';
  el.innerHTML = s;
  const svg = el.querySelector("svg"), tip = el.querySelector(".tip"), xh = svg.querySelector(".xhair");
  svg.addEventListener("pointermove", ev => {
    const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) * (W / r.width), i = Math.round(clamp((x - ml) / (W - ml - mr), 0, 1) * (n - 1));
    xh.setAttribute("x1", X(i)); xh.setAttribute("x2", X(i)); xh.setAttribute("visibility", "visible");
    tip.innerHTML = '<div class="tip-h">' + esc(dateNo(dates[i])) + "</div>" + lines.filter(l => !l.bareFinite || isFinite(l.v[i])).map(l => '<div class="tip-row"><i style="background:' + l.color + '"></i><b>' + esc(isFinite(l.v[i]) ? (opts.fmt ? opts.fmt(l.v[i]) : kr(l.v[i])) : "–") + "</b> " + esc(l.navn) + "</div>").join("");
    tip.hidden = false; placeTip(el, tip, X(i), mt + 10, W);
  });
  svg.addEventListener("pointerleave", () => { tip.hidden = true; xh.setAttribute("visibility", "hidden"); });
}
function drawFront(el, F) {
  charts.front = { el, fn: drawFront, args: [F], w: Math.round(el.clientWidth) };
  const W = Math.max(300, el.clientWidth), H = W < 560 ? 300 : 360, ml = 48, mr = 18, mt = 14, mb = 40;
  const vols = [...F.assets.map(a => a.vol), ...F.front.map(p => p.vol), F.mix ? F.mix.vol : 0, F.plan.vol];
  const mus = [...F.assets.map(a => a.mu), ...F.front.map(p => p.mu), F.safe.mu, F.plan.mu];
  const xt = niceTicks(0, Math.max(...vols) * 1.04, 5), xMax = xt[xt.length - 1];
  const yt = niceTicks(Math.min(...mus) - 0.003, Math.max(...mus) + 0.003, 5), yMin = yt[0], yMax = yt[yt.length - 1];
  const X = v => ml + (v / xMax) * (W - ml - mr), Y = m => mt + (1 - (m - yMin) / (yMax - yMin)) * (H - mt - mb);
  let s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Risiko og forventet avkastning for fondene og aksjene du har valgt">';
  const yd = (yt[1] - yt[0]) * 100 < 0.999 ? 1 : 0;
  for (const t of yt) s += '<line class="grid" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + Y(t) + '" y2="' + Y(t) + '"/><text class="tick" x="' + (ml - 8) + '" y="' + (Y(t) + 4) + '" text-anchor="end">' + nfd(yd).format(t * 100) + " %</text>";
  for (const t of xt) s += '<text class="tick" x="' + X(t) + '" y="' + (H - mb + 16) + '" text-anchor="middle">' + NF0.format(t * 100) + " %</text>";
  s += '<text class="tick" x="' + (ml + (W - ml - mr) / 2) + '" y="' + (H - 4) + '" text-anchor="middle">Svingning per år (standardavvik)</text>';
  s += '<line class="axis" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + (H - mb) + '" y2="' + (H - mb) + '"/>';
  if (F.mix) s += '<line class="cal" x1="' + X(F.safe.vol) + '" y1="' + Y(F.safe.mu) + '" x2="' + X(F.mix.vol) + '" y2="' + Y(F.mix.mu) + '"/>';
  if (F.front.length > 1) s += '<polyline class="front" points="' + F.front.map(p => X(p.vol) + "," + Y(p.mu)).join(" ") + '"/>';
  const pts = [];
  for (const a of F.assets) pts.push({ x: X(a.vol), y: Y(a.mu), html: "<b>" + esc(a.navn) + "</b>", sub: "Svingning " + pct(a.vol, 1) + " · forventet " + pct(a.mu, 1), fill: "var(--" + (a.t === "fond" ? "fond" : a.t === "rente" ? "rente" : "aksje") + ")", lab: a.kort });
  pts.push({ x: X(0), y: Y(S.rf), html: "<b>Sparekonto</b>", sub: "Ingen svingning · " + pct(S.rf, 1) + " rente", fill: "var(--spare)", lab: "Sparekonto" });
  for (const p of pts) s += '<circle cx="' + p.x + '" cy="' + p.y + '" r="4.5" fill="' + p.fill + '" stroke="var(--surface)" stroke-width="2"/>';
  if (F.mix) { s += '<circle cx="' + X(F.mix.vol) + '" cy="' + Y(F.mix.mu) + '" r="6.5" fill="var(--surface)" stroke="var(--accent)" stroke-width="2.5"/>'; pts.push({ x: X(F.mix.vol), y: Y(F.mix.mu), html: "<b>Investeringene dine</b>", sub: "Fond og aksjer i planen · svingning " + pct(F.mix.vol, 1) + " · forventet " + pct(F.mix.mu, 1), lab: "Investeringene", strong: true }); }
  s += '<circle cx="' + X(F.plan.vol) + '" cy="' + Y(F.plan.mu) + '" r="7" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/>';
  pts.push({ x: X(F.plan.vol), y: Y(F.plan.mu), html: "<b>Planen din</b>", sub: "Med den trygge delen · svingning " + pct(F.plan.vol, 1) + " · forventet " + pct(F.plan.mu, 1), lab: "Planen din", strong: true });
  const order = [...pts].sort((a, b) => (b.strong ? 1 : 0) - (a.strong ? 1 : 0)), boxes = [];
  const fits = b => b.x0 >= ml - 4 && b.x1 <= W - 2 && b.y0 >= 0 && b.y1 <= H - mb - 2 && !boxes.some(o => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
  for (const p of order) {
    const w = p.lab.length * (p.strong ? 6.6 : 6.1) + 4, h = 13;
    const cand = [{ x: p.x + 9, y: p.y - 6, a: "start" }, { x: p.x - 9, y: p.y - 6, a: "end" }, { x: p.x + 9, y: p.y + 14, a: "start" }, { x: p.x - 9, y: p.y + 14, a: "end" }, { x: p.x, y: p.y - 12, a: "middle" }];
    for (const c of cand) {
      const x0 = c.a === "start" ? c.x : c.a === "end" ? c.x - w : c.x - w / 2, b = { x0, x1: x0 + w, y0: c.y - h + 3, y1: c.y + 3 };
      if (fits(b)) { boxes.push(b); s += '<text class="' + (p.strong ? "lab" : "lab-m") + '" x="' + c.x + '" y="' + c.y + '" text-anchor="' + c.a + '">' + esc(p.lab) + "</text>"; break; }
    }
  }
  s += '<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="transparent"/></svg><div class="tip" hidden></div>';
  el.innerHTML = s;
  const svg = el.querySelector("svg"), tip = el.querySelector(".tip");
  svg.addEventListener("pointermove", ev => {
    const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) * (W / r.width), y = (ev.clientY - r.top) * (H / r.height);
    let best = null, bd = 30;
    for (const p of pts) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } }
    if (!best && F.front.length > 1) for (const p of F.front) { const d = Math.hypot(X(p.vol) - x, Y(p.mu) - y); if (d < 16 && d < bd) { bd = d; best = { x: X(p.vol), y: Y(p.mu), html: "<b>Effisient front</b>", sub: "Forventet " + pct(p.mu, 1) + " krever minst " + pct(p.vol, 1) + " svingning" }; } }
    if (!best) { tip.hidden = true; return; }
    tip.innerHTML = "<div>" + best.html + '</div><div class="tip-h" style="margin:3px 0 0">' + best.sub + "</div>";
    tip.hidden = false; placeTip(el, tip, best.x, best.y, W);
  });
  svg.addEventListener("pointerleave", () => { tip.hidden = true; });
}
const resizeObs = new ResizeObserver(entries => {
  for (const e of entries) for (const k of Object.keys(charts)) {
    const c = charts[k], cw = Math.round(e.contentRect.width);
    if (c.el === e.target && cw > 0 && c.w !== cw) c.fn(c.el, ...c.args);
  }
});

/* ---------- Krisetest (felles) ---------- */
function crisisHTML(rows, amount, who) {
  const max = Math.max(...rows.map(r => Math.max(r.plan, r.ref)), 0.01);
  let h = "";
  for (const r of rows) {
    const rec = r.plan < 0.005 ? "Ingen fall av betydning" : r.rec == null ? "Ikke tilbake på toppen ennå" : "Tilbake på toppen " + fmtMonths(r.rec) + " etter bunnen";
    h += '<div class="cr"><div class="cr-head"><b>' + esc(r.navn) + " " + esc(r.tid) + "</b><span>" + rec + "</span></div>" +
      '<div class="cr-line"><span class="who">' + esc(who) + '</span><div><div class="cr-bar" style="width:' + (100 * r.plan / max).toFixed(1) + '%"></div></div><span class="cr-val"><b>' + minFall(r.plan) + '</b><span class="kr-loss"> · tap ' + kr(r.plan * amount) + "</span></span></div>" +
      '<div class="cr-line"><span class="who">Oslo Børs</span><div><div class="cr-bar ref" style="width:' + (100 * r.ref / max).toFixed(1) + '%"></div></div><span class="cr-val">−' + pct(r.ref) + "</span></div></div>";
  }
  return h;
}

/* ---------- Rendering: plan ---------- */
let lastPlan = null, lastSim = null, lastAdjPts = null, lastMonthly = null;
// Månedssparingen: det brukeren har skrevet, eller det som trengs for å nå sparemålet
function sparingFor(P) {
  if (S.mode !== "maal") return S.monthly;
  const months = S.years * 12, s0 = runSim(muNet(P, P.mu), P.vol, P.hist, months, S.lump, 0, planCache.key);
  return M.solveGoal(s0, S.goal, S.goalConf, adjFor(P, months, S.lump));
}
function renderPlan() {
  fixTarget();
  // Kom avkastningen fra risikotesten og er ikke endret siden, regnes den ut på nytt for fondene som er valgt nå, så fallet holder seg likt
  if (S.testP && S.muSet && !S.adv && S.testMu != null && Math.abs(S.targetMu - S.testMu) < 1e-9) { const m = muForProfile(S.testP); if (Math.abs(m - S.targetMu) > 1e-9) { S.targetMu = m; S.testMu = m; }
    muEndret = S.testMu0 != null && Math.abs(S.targetMu - S.testMu0) > 0.0005 ? { fra: S.testMu0, til: S.targetMu, fall: PROFILER[S.testP - 1].L } : null; }
  else if (!S.testP || Math.abs(S.targetMu - (S.testMu ?? NaN)) > 1e-9) muEndret = null;
  { const me = $("#mu-endret"); me.hidden = !muEndret; if (muEndret) me.textContent = "Endret fra " + pct(muEndret.fra, 1) + " til " + pct(muEndret.til, 1) + " fordi du har valgt andre fond enn testen regnet med." + (isFinite(muEndret.fall) ? " Fallet du tåler fra risikotesten, rundt " + pct(muEndret.fall) + ", er det samme." : ""); }
  const klar = planVises(), P = klar ? getPlan() : null; lastPlan = P; $("#resultater").classList.toggle("tom", !klar);
  $("#btn-lag").textContent = klar ? "Lag planen på nytt" : "Lag plan"; if (planKlar()) $("#lag-err").hidden = true;
  if (!klar) lastSim = lastMonthly = lastAdjPts = null;
  const months = S.years * 12;
  renderTarget("in");
  if (!renderAlloc(P)) { $("#bottombar").hidden = true; $("#r-risk").innerHTML = ""; return; }
  renderRisiko($("#r-risk"), P.idx, P.risky, "Planen din", { kontant: P.cash > 0.005 || P.b > 0 });
  const mu = muNet(P, P.mu), adjEnd = adjFor(P, months, S.lump);
  const monthly = sparingFor(P);
  const sim = runSim(mu, P.vol, P.hist, months, S.lump, monthly, planCache.key); lastSim = sim;
  // juster forløpene for skatt og prisstigning
  // «I dagens kroner»: også det du setter inn, regnes om, så begge sider er i samme slags kroner
  const invI = m => { if (!S.real) return S.lump + monthly * m; let x = S.lump; for (let k = 0; k < m; k++) x += monthly * M.realFactor(S.infl, k); return x; };
  const pts = sim.pts.map(p => {
    if (!S.tax && !S.real) return p;
    const f = adjFor(P, p.m, S.lump), mn = monthly;
    return { m: p.m, inv: invI(p.m), p10: f(p.p10, p.inv, mn), p50: f(p.p50, p.inv, mn), p90: f(p.p90, p.inv, mn) };
  });
  lastAdjPts = pts;
  const end = pts[pts.length - 1];
  let below = 0; for (let i = 0; i < M.NSIM; i++) { const v = adjEnd ? adjEnd(sim.V[i], sim.inv, monthly) : sim.V[i]; if (v < invI(months)) below++; }
  const pBelow = below / M.NSIM, pGoal = S.mode === "maal" ? M.probGoal(sim, S.goal, adjEnd) : 0;

  // Fremtid
  const lab = adjLabel();
  $("#r-sim-title").textContent = "Regneeksempel over " + S.years + " år" + (lab ? " (" + lab + ")" : "");
  $("#r-median").textContent = kr(end.p50);
  const gain = end.p50 - end.inv;
  let begge = "";
  if (!(S.tax && S.real)) { const tx = M.taxAdjuster(P, months, S.lump, { skjerming: S.skj }), muT = P.mu - P.cash * S.rf * M.SKATT_RENTE, raw = (muT === mu ? sim : runSim(muT, P.vol, P.hist, months, S.lump, monthly, planCache.key)).pts[sim.pts.length - 1]; begge = " Etter skatt og i dagens kroner er midten omtrent <b>" + kr(tx(raw.p50, raw.inv, monthly) * M.realFactor(S.infl, months)) + "</b>. Kryss av over for å se alt slik."; }
  $("#r-median-sub").innerHTML = "er midten av " + NF0.format(M.NSIM) + " utregnede forløp" + (lab ? "" : ", før skatt og prisstigning") + ". Du setter inn <b>" + kr(end.inv) + "</b>" + (S.real ? " i dagens kroner" : "") + "." + begge;
  $("#fan-legend").innerHTML = '<span><i class="k-band"></i>8 av 10 forløp</span><span><i class="k-line"></i>Middels</span><span><i class="k-inv"></i>Satt inn</span>' + (S.mode === "maal" ? '<span><i class="k-goal"></i>Sparemål</span>' : "");
  drawFan($("#fan"), pts, months, S.mode === "maal" ? S.goal : 0);
  $("#r-stats").innerHTML =
    '<div class="stat"><div class="s-l">' + (S.mode === "maal" ? "Forløp som når målet" : "Forløp som ender under det du satte inn") + '</div><div class="s-v">' + probText(S.mode === "maal" ? pGoal : pBelow) + '</div><div class="s-s">etter ' + S.years + " år</div></div>" +
    '<div class="stat"><div class="s-l">Et dårlig forløp</div><div class="s-v">' + kr(end.p10) + '</div><div class="s-s">1 av 10 forløp ender lavere</div></div>' +
    '<div class="stat"><div class="s-l">Et godt forløp</div><div class="s-v">' + kr(end.p90) + '</div><div class="s-s">1 av 10 forløp ender høyere</div></div>';
  const simType = S.adv ? S.sim : "boot";
  $("#r-sim-note").innerHTML = (P.risky.length ? "Underveis falt verdien på det meste mer enn <b>" + pct(sim.dd50) + "</b> i halvparten av forløpene, og mer enn <b>" + pct(sim.dd90) + "</b> i 1 av 10. " : "") +
    (simType === "boot" ? "Forløpene er satt sammen av ekte uker fra 2008 til i dag." : "Forløpene bruker normalfordelt avkastning.") +
    (S.tax ? " Skatt: aksjesparekonto, alt tas ut ved slutten." : "") + (S.real ? " Prisstigning " + pctTrim(S.infl) + " i året." : "");
  if (!$("#fan-table").hidden) renderFanTable();

  if (S.mode === "maal") {
    $("#goal-answer").innerHTML = monthly <= 0
      ? "<strong>Du trenger ikke spare mer</strong>Det du har nå, når målet i " + pct(S.goalConf) + " av forløpene."
      : "Du må spare omtrent<strong>" + kr(monthly) + " i måneden</strong>for å nå " + kr(S.goal) + (lab ? " " + lab : "") + " om " + S.years + " år i " + pct(S.goalConf) + " av forløpene.";
  }

  // Krisetest
  const cr = M.crisisTable(D, P.idx), amount = EKS;
  const worst = cr.reduce((a, b) => (b.plan > a.plan ? b : a), cr[0]);
  $("#r-crisis-lede").innerHTML = "Fordelingen holdt fast gjennom fire ekte kriser, med ukekurser og " + kr(EKS) + " som eksempel. Verst var " + esc(worst.navn.toLowerCase()) + ": da kunne " + kr(amount) + " ha falt til rundt <b>" + kr(amount * (1 - worst.plan)) + "</b> før det snudde.";
  $("#r-crisis").innerHTML = crisisHTML(cr, amount, "Planen din");
  lastMonthly = monthly; renderAlloc(P); renderPraksis(P, monthly); planFilm(P, monthly);
  renderCost(P, monthly, months, end.p50);

  if (S.adv) {
    renderCompare(P, end, monthly, months);
    if ($("#detaljer").open) renderDetails(P);
    if ($("#wf-card").open) renderWF();
    if ($("#fx-card").open) renderFX();
  }
  $("#bb-text").innerHTML = "<b>" + pct(1 - P.cash) + "</b> investert · middels om " + S.years + " år: <b>" + kr(end.p50) + "</b>";
  updateBottomBar();
}

function renderFanTable() {
  const pts = lastAdjPts, sim = lastSim; if (!pts || !sim) return;
  const yrs = sim.months / 12, step = yrs > 20 ? 5 : yrs > 10 ? 2 : 1;
  let h = "<table><thead><tr><th>År</th><th>Satt inn</th><th>Dårlig utfall</th><th>Middels</th><th>Godt utfall</th></tr></thead><tbody>";
  for (const p of pts) if (p.m > 0 && p.m % 12 === 0 && ((p.m / 12) % step === 0 || p.m === sim.months)) h += "<tr><td>" + p.m / 12 + "</td><td>" + kr(p.inv) + "</td><td>" + kr(p.p10) + "</td><td>" + kr(p.p50) + "</td><td>" + kr(p.p90) + "</td></tr>";
  $("#fan-table").innerHTML = h + "</tbody></table>";
}

function altOutcome(like, mu, vol, hist, months, monthly) {
  const sim = (S.adv ? S.sim : "boot") === "norm" ? M.simNormal(muNet(like, mu), vol, months, S.lump, monthly) : M.simBoot(hist, 1, muNet(like, mu), months, S.lump, monthly, 13);
  const f = adjFor(like, months, S.lump), e = sim.end;
  return f ? { p50: f(e.p50, e.inv, monthly), p10: f(e.p10, e.inv, monthly) } : e;
}
function renderCompare(P, end, monthly, months) {
  const rowsH = [];
  const rfn = S.rf * (S.tax ? 1 - M.SKATT_RENTE : 1), rm = Math.pow(1 + rfn, 1 / 12) - 1;
  let so = S.lump; for (let t = 0; t < months; t++) so = (so + monthly) * (1 + rm);
  if (S.real) so *= M.realFactor(S.infl, months);
  rowsH.push("<tr><td>Bare sparekonto<br><small>" + pct(S.rf, 1) + " rente</small></td><td>" + kr(so) + "</td><td>" + kr(so) + "</td><td>0 %</td></tr>");
  rowsH.push('<tr class="hl"><td>Planen din<br><small>' + pct(1 - P.cash) + " investert</small></td><td>" + kr(end.p50) + "</td><td>" + kr(end.p10) + "</td><td>−" + pct(P.dd) + "</td></tr>");
  let verdict = "";
  if (D.A.has("GLOBAL") && P.risky.length) {
    const g = M.buildStats(D, ["GLOBAL"], cfgOf()), volG = g.vol[0], muG = g.mu[0], aG = Math.min(1, P.vol / volG);
    const like = { a: aG, b: 0, cash: 1 - aG };
    const idxG = M.planIndex(D, D.A.get("GLOBAL").rx, aG, D.cashW), histG = new Float64Array(D.N);
    for (let t = 1; t < D.N; t++) histG[t] = idxG[t] / idxG[t - 1] - 1;
    const o = altOutcome(like, S.rf + aG * (muG - S.rf), aG * volG, histG, months, monthly);
    const ddA = M.maxDD(idxG, 0, D.N - 1).dd;
    rowsH.push("<tr><td>Globalt fond + sparekonto<br><small>Samme svingning, " + pct(aG) + " i fond</small></td><td>" + kr(o.p50) + "</td><td>" + kr(o.p10) + "</td><td>−" + pct(ddA) + "</td></tr>");
    const diff = o.p50 - end.p50, rel = diff / end.p50, ddDiff = ddA - P.dd, fall = " (−" + pct(ddA) + " mot −" + pct(P.dd) + " for planen din)";
    if (rel > 0.01) verdict = "Et globalt indeksfond med like mye svingning gir <b>" + kr(diff) + " mer</b> i middels utfall" + (ddDiff < -0.02 ? " og falt mindre i krisene siden 2008" + fall + "." : ".") + " Enkeltaksjer gir ekstra svingning som du ikke får betalt for.";
    else if (rel < -0.01) verdict = "Planen din gir <b>" + kr(-diff) + " mer</b> i middels utfall enn et globalt fond med like mye svingning, fordi den sprer pengene på flere markeder." + (ddDiff < -0.02 ? " Men det globale fondet falt mindre i krisene siden 2008" + fall + ", blant annet fordi kronen svekker seg når børsene faller." : "");
    else verdict = "Planen din gir omtrent det samme som et globalt indeksfond med like mye svingning." + (ddDiff < -0.02 ? " Det globale fondet falt mindre i krisene siden 2008" + fall + "." : "");
    if (ddDiff > 0.02) verdict += " Til gjengjeld har planen din falt mindre i krisene siden 2008.";
  }
  const lab = adjLabel();
  $("#r-compare").innerHTML = '<div class="tbl-wrap"><table><thead><tr><th>Alternativ</th><th>Middels om ' + S.years + " år" + '</th><th>Dårlig utfall</th><th>Største fall siden 2008</th></tr></thead><tbody>' + rowsH.join("") + "</tbody></table></div>" + (lab ? '<p class="hint">Beløpene er ' + lab + ".</p>" : "") + (verdict ? '<p class="verdict">' + verdict + "</p>" : "");
}

function renderDetails(P) {
  if (!P) return;
  const st = P.st, ri = P.risky.map(id => P.ids.indexOf(id));
  const front = P.risky.length > 1 ? M.frontier(M.sub(st.C, ri), ri.map(i => st.mu[i]), cfgOf().cap) : [];
  const iR = P.ids.indexOf("RENTE");
  const F = { assets: [], front, mix: P.mix, plan: { vol: P.vol, mu: P.mu }, safe: { vol: iR >= 0 ? P.b * st.vol[iR] : 0, mu: P.muS } };
  P.ids.forEach((id, i) => { const a = D.A.get(id); F.assets.push({ navn: a.navn, kort: a.t === "fond" ? a.navn.replace(/indeksfond,?\s*/i, "").replace(/^\s+|\s+$/g, "") || a.navn : a.t === "rente" ? "Rentefond" : id, t: a.t, vol: st.vol[i], mu: st.mu[i] }); });
  $("#front-legend").innerHTML = '<span><i class="k-dot" style="background:var(--fond)"></i>Fond</span><span><i class="k-dot" style="background:var(--aksje)"></i>Aksjer</span>' + (iR >= 0 ? '<span><i class="k-dot" style="background:var(--rente)"></i>Rentefond</span>' : "") + '<span><i class="k-dot" style="background:var(--spare)"></i>Sparekonto</span>' + (front.length > 2 && Math.max(...front.map(p => p.vol)) - Math.min(...front.map(p => p.vol)) > 0.005 ? '<span><i class="k-line" style="background:var(--ink)"></i>Effisient front</span>' : "") + '<span><i class="k-ring"></i>Investeringene</span><span><i class="k-dot" style="background:var(--accent)"></i>Planen din</span>';
  drawFront($("#front"), F);
  const hasViews = st.viewsUsed.length > 0;
  let h = "<table><thead><tr><th>Navn</th><th>Siste " + S.histYears + " år, per år</th><th>Svingning</th><th>Beta (justert)</th><th>CAPM</th>" + (hasViews ? "<th>Med meninger</th>" : "") + "<th>Andel av pengene</th><th>Andel av svingningene</th></tr></thead><tbody>";
  h += "<tr><td>Sparekonto</td><td>–</td><td>0 %</td><td>0</td><td>" + pct(S.rf, 1) + "</td>" + (hasViews ? "<td>–</td>" : "") + "<td>" + pct(P.cash, 1) + "</td><td>0 %</td></tr>";
  P.ids.forEach((id, i) => { const a = D.A.get(id); h += "<tr><td>" + esc(a.navn) + " <small>" + (a.t === "aksje" ? esc(id) : a.t) + "</small></td><td>" + (isFinite(st.cagr[i]) ? pct(st.cagr[i], 1) : "–") + "</td><td>" + pct(st.vol[i], 1) + "</td><td>" + nfd(2).format(st.beta[i]) + " (" + nfd(2).format(st.bAdj[i]) + ")</td><td>" + pct(st.muCapm[i], 1) + "</td>" + (hasViews ? "<td>" + pct(st.mu[i], 1) + "</td>" : "") + "<td>" + pct(P.w[i], 1) + "</td><td>" + pct(Math.max(0, P.rc[i]), 1) + "</td></tr>"; });
  h += '<tr class="hl"><td>Planen din</td><td>–</td><td>' + pct(P.vol, 1) + "</td><td>–</td><td>" + pct(P.mu, 1) + "</td>" + (hasViews ? "<td></td>" : "") + "<td>100 %</td><td>100 %</td></tr>";
  $("#r-table").innerHTML = h + "</tbody></table>";
  $("#r-table-note").textContent = (cfgOf().shrink ? "Samvariasjonen er krympet med δ = " + nfd(2).format(st.delta) + " mot snittkorrelasjonen " + nfd(2).format(st.rbar || 0) + ". " : "Samvariasjonen er målt uten krymping. ") + "Beta er målt mot OBX. Fond får beta 1 i CAPM fordi de er brede markeder.";
}

let wfCache = { key: "", res: null };
const WF_NAMES = { erc: "Lik risiko", mv: "Markowitz (maks Sharpe)", minvar: "Lavest risiko", ew: "Lik vekt (1/N)", obx: "Bare Oslo Børs (OBX)" };
const WF_COLORS = { erc: "var(--accent)", mv: "var(--fond)", minvar: "var(--rente)", ew: "var(--aksje)", obx: "var(--ref)" };
function renderWF() {
  const cfg = cfgOf(), key = JSON.stringify([cfg.funds, cfg.stocks, cfg.stockShare, cfg.histYears, cfg.shrink, cfg.cap, cfg.mrp, cfg.fee]);
  if (wfCache.key !== key) wfCache = { key, res: M.walkForward(D, cfg) };
  const R = wfCache.res, body = $("#wf-body");
  if (!R) { body.innerHTML = '<p class="empty">Velg fond eller aksjer for å teste.</p>'; return; }
  const ms = ["erc", "mv", "minvar", "ew", "obx"], t0 = R.t0, dates = D.uker.slice(t0), mine = cfg.method === "mv" ? "mv" : cfg.method === "ew" ? "ew" : "erc";
  const best = ms.reduce((a, b) => R.res[b].sharpe > R.res[a].sharpe ? b : a, ms[0]);
  let h = '<p class="hero-sub">100 kr satt inn i januar ' + R.start.slice(0, 4) + ". Hvert nyttår er fordelingen regnet ut på nytt med bare kurser fra før datoen (" + R.rebal + " ganger). Ingen sparekonto, bare fond og aksjer du har valgt.</p>";
  h += '<div class="legend">' + ms.map(m => '<span><i class="k-lineb" style="background:' + WF_COLORS[m] + '"></i>' + WF_NAMES[m] + "</span>").join("") + "</div><div class=\"chart\" id=\"wf-chart\"></div>";
  h += '<div class="tbl-wrap"><table class="wf-table"><thead><tr><th>Metode</th><th>Per år</th><th>Svingning</th><th>Største fall</th><th>Sharpe</th></tr></thead><tbody>' +
    ms.map(m => { const r = R.res[m]; return "<tr" + (m === mine ? ' class="hl"' : "") + "><td>" + WF_NAMES[m] + (m === mine ? " <small>planen din</small>" : "") + "</td><td>" + pct(r.cagr, 1) + "</td><td>" + pct(r.vol, 1) + "</td><td>−" + pct(r.dd) + "</td><td>" + nfd(2).format(r.sharpe) + "</td></tr>"; }).join("") + "</tbody></table></div>";
  h += '<p class="verdict">Best avkastning per svingning (Sharpe) siden ' + R.start.slice(0, 4) + ": <b>" + WF_NAMES[best] + "</b>. Sharpe = avkastning over sparerenten delt på svingningen.</p>";
  h += '<p class="hint">Forsiktig med konklusjoner: aksjene i listen er de som finnes i dag (overlevelsesskjevhet), og 15 år er kort tid. Lik vekt gjør det ofte bra fordi den ikke prøver å anslå noe.</p>';
  body.innerHTML = h;
  const el = $("#wf-chart");
  drawLines(el, dates, ms.map(m => ({ navn: WF_NAMES[m], color: WF_COLORS[m], v: Array.from(R.res[m].idx.slice(t0), x => 100 * x), strong: m === mine })), { label: "Testen på historiske data", fmt: v => NF0.format(v) + " kr", fmtAxis: v => NF0.format(v) });
  resizeObs.observe(el);
}
function renderFX() {
  const ids = ["GLOBAL", "GLOBAL_H", "USA", "NORGE"].filter(id => D.A.has(id)); if (!ids.length) return;
  const st = M.buildStats(D, ids, cfgOf()), iN = ids.indexOf("NORGE");
  const fin = M.KRISER[0], i0 = M.weekIndex(D, fin.fra), i1 = M.weekIndex(D, fin.til);
  let h = '<div class="tbl-wrap"><table><thead><tr><th>Fond</th><th>Svingning</th><th>Korrelasjon med Oslo Børs</th><th>Fall i finanskrisen</th><th>Største fall siden 2008</th></tr></thead><tbody>';
  ids.forEach((id, i) => {
    const v = M.planIndex(D, D.A.get(id).rx, 1, D.cashW);
    h += "<tr><td>" + esc(nm(id)) + "</td><td>" + pct(st.vol[i], 1) + "</td><td>" + nfd(2).format(st.C[i][iN] / (st.vol[i] * st.vol[iN])) + "</td><td>−" + pct(M.maxDD(v, i0, i1).dd) + "</td><td>−" + pct(M.maxDD(v, 0, D.N - 1).dd) + "</td></tr>";
  });
  h += "</tbody></table></div>";
  h += '<p class="verdict">Kronen svekker seg ofte når børsene faller. Da stiger dollaren, og et globalt fond i kroner faller mindre enn det samme fondet sikret mot valuta. Valutasikring gir mindre svingning i rolige tider, men fjerner denne støtdemperen i krisene.</p>';
  h += '<p class="hint">Det valutasikrede fondet er anslått fra kursen i dollar uten renteforskjellen mellom kroner og dollar.</p>';
  $("#fx-body").innerHTML = h;
}

/* ---------- Rendering: sjekk det du eier ---------- */
function holdOptions(sel) {
  let h = '<option value="">Velg fond eller aksje …</option><optgroup label="Indeksfond">';
  for (const a of assetsOf("fond")) h += '<option value="' + a.id + '"' + (a.id === sel ? " selected" : "") + ">" + esc(a.navn) + "</option>";
  h += '</optgroup><optgroup label="Rentefond">';
  for (const a of assetsOf("rente")) h += '<option value="' + a.id + '"' + (a.id === sel ? " selected" : "") + ">" + esc(a.navn) + "</option>";
  h += "</optgroup>";
  const bySec = {};
  for (const a of assetsOf("aksje")) (bySec[a.sektor] = bySec[a.sektor] || []).push(a);
  for (const sec of Object.keys(bySec).sort((x, y) => x.localeCompare(y, "nb"))) {
    h += '<optgroup label="' + esc(sec) + '">';
    for (const a of bySec[sec].sort((x, y) => x.navn.localeCompare(y.navn, "nb"))) h += '<option value="' + a.id + '"' + (a.id === sel ? " selected" : "") + ">" + esc(a.navn) + " (" + a.id + ")</option>";
    h += "</optgroup>";
  }
  return h + '<optgroup label="Annet"><option value="ANNEN"' + (sel === "ANNEN" ? " selected" : "") + ">Annen aksje på Oslo Børs</option></optgroup>";
}
function renderHoldInputs() {
  if (!$("#hold-velg").hidden) velgerApne(false);
  $("#hold-cash").value = tom(H.cash);
  const hk = $("#hold-kont"); hk.hidden = !(H.kont > 0); hk.innerHTML = H.kont > 0 ? "Pluss <b>" + kr(H.kont) + "</b> i kontanter på investeringskontoen, fra filen. De regnes som trygge penger, sammen med sparekontoen. " + '<button type="button" class="link-btn" id="hold-kont-x">Ta bort</button>' : "";
  $("#hold-rows").innerHTML = H.rows.map((r, i) =>
    '<div class="hold-row"><label class="vh" for="hold-id-' + i + '">Fond eller aksje ' + (i + 1) + '</label><select id="hold-id-' + i + '" data-i="' + i + '">' + holdOptions(r.id) + "</select>" +
    '<label class="vh" for="hold-kr-' + i + '">Beløp</label><div class="money"><input id="hold-kr-' + i + '" data-i="' + i + '" inputmode="numeric" autocomplete="off" value="' + tom(r.kr) + '"><span>kr</span></div>' +
    '<button type="button" class="x-btn" data-del="' + i + '" aria-label="Fjern rad ' + (i + 1) + '">×</button>' +
    (r.fond && r.fond.length ? '<small class="hold-fond-navn">' + esc(r.fond.join(", ").replace(/, ([^,]*)$/, " og $1")) + (r.fond.length > 1 ? ". Skriv summen av dem." : ".") + "</small>" : "") + "</div>").join("");
}
// Velgeren: huk av flere på én gang, og skriv beløpene etterpå
const velg = new Set();
function renderVelger() {
  const har = new Set(H.rows.map(x => x.id)), grupper = [["Indeksfond", assetsOf("fond")], ["Rentefond", assetsOf("rente")]], sek = {};
  for (const a of assetsOf("aksje")) (sek[a.sektor] = sek[a.sektor] || []).push(a);
  for (const s of Object.keys(sek).sort((x, y) => x.localeCompare(y, "nb"))) grupper.push([s, sek[s].sort((x, y) => x.navn.localeCompare(y.navn, "nb"))]);
  grupper.push(["Annet", [D.A.get("ANNEN")]]);
  const harNavn = new Set(H.rows.flatMap(x => x.fond || []));
  const fondGr = '<section class="fond-gr"><h3>Fond fra banker og fondshus</h3>' + FOND_LISTE.map((f, i) => '<label data-sok="' + esc((f.navn + " fond").toLowerCase()) + '"><input type="checkbox" value="F:' + i + '"' + (harNavn.has(f.navn) ? " checked disabled" : velg.has("F:" + i) ? " checked" : "") + "><span>" + esc(f.navn) + "</span><small>" + (harNavn.has(f.navn) ? "Lagt inn" : (f.omtr ? "omtrent som " : "regnes som ") + esc(nm(f.id))) + "</small></label>").join("") + "</section>";
  $("#hold-liste").innerHTML = grupper.filter(g => g[1].length).map(g => "<section><h3>" + esc(g[0]) + "</h3>" + g[1].map(a => '<label data-sok="' + esc((a.navn + " " + a.id + " " + g[0]).toLowerCase()) + '"><input type="checkbox" value="' + a.id + '"' + (har.has(a.id) ? " checked disabled" : velg.has(a.id) ? " checked" : "") + "><span>" + esc(a.navn) + "</span>" + (har.has(a.id) ? "<small>Lagt inn</small>" : a.t === "aksje" && !a.syntetisk ? "<small>" + a.id + "</small>" : "") + "</label>").join("") + "</section>").join("");
  const s2 = $("#hold-liste").children[1]; (s2 || $("#hold-liste")).insertAdjacentHTML(s2 ? "afterend" : "beforeend", fondGr); velgerSok();   // rett etter indeks- og rentefondene velgerKnapp();
}
function velgerSok() {
  const s = $("#hold-sok").value.trim().toLowerCase(), ord = s.split(/\s+/).filter(Boolean).map(w => w === "index" ? "indeks" : w === "fund" || w === "fondet" ? "fond" : w); let n = 0, nf = 0;
  document.querySelectorAll("#hold-liste section").forEach(g => { let m = 0; g.querySelectorAll("label").forEach(l => { l.hidden = !!s && !ord.every(w => l.dataset.sok.includes(w)); if (!l.hidden) m++; }); g.hidden = !m; n += m; if (g.classList.contains("fond-gr") && s) nf = m; });
  const f = nf ? "" : fondForslag($("#hold-sok").value); $("#hold-fond").innerHTML = f; $("#hold-fond").hidden = !f;
  $("#hold-ingen").hidden = n > 0 || !!f;
}
// Vanlige fond i Norge, med typen siden regner dem som. «~» betyr at fondet bare ligner (for eksempel Europa, Norden, bransjer). Siden har bare kurser for typene.
const FOND_LISTE = "Nordea Avkastning|N;Nordea Kapital|N;Nordea Vekst|N;Nordea Norge Verdi|N;Nordea Norwegian Stars|N;Nordea Stabile Aksjer Global|G;Nordea Global Climate|G~;Nordea Likviditet|R;Nordea Obligasjon|R;DNB Global Indeks|G;DNB Norge Indeks|N;DNB USA Indeks|U;DNB Norge|N;DNB Navigator|N;DNB Global|G;DNB Teknologi|G~;DNB Global Emerging Markets|G~;DNB Health Care|G~;DNB Miljøinvest|G~;DNB Grønt Norden|G~;DNB Likviditet|R;DNB Obligasjon|R;KLP AksjeGlobal Indeks|G;KLP AksjeVerden Indeks|G;KLP AksjeGlobal Flerfaktor|G;KLP AksjeUSA Indeks|U;KLP AksjeNorge Indeks|N;KLP AksjeNorge|N;KLP AksjeEuropa Indeks|G~;KLP AksjeNorden Indeks|G~;KLP AksjeFremvoksende Markeder Indeks|G~;KLP Pengemarked|R;KLP Obligasjon 1 år|R;Storebrand Global Indeks|G;Storebrand Indeks - Alle Markeder|G;Storebrand Global Multifactor|G;Storebrand Global Solutions|G~;Storebrand Indeks - Norge|N;Storebrand Norge|N;Storebrand Vekst|N;Storebrand Verdi|N;Storebrand Fornybar Energi|G~;Storebrand Likviditet|R;Storebrand Obligasjon|R;Nordnet Indeksfond Global|G;Nordnet Indeksfond Norge|N;Nordnet Indeksfond USA|U;Nordnet Indeksfond Emerging Markets|G~;Nordnet Indeksfond Teknologi|G~;ODIN Global|G;ODIN Bærekraft|G;ODIN Norge|N;ODIN Norden|G~;ODIN Europa|G~;ODIN Eiendom|G~;ODIN Rente|R;ODIN Kreditt|R;Holberg Global|G;Holberg Norge|N;Holberg Norden|G~;Holberg Rurik|G~;Holberg Likviditet|R;Holberg Kreditt|R;Skagen Global|G;Skagen Focus|G;Skagen Kon-Tiki|G~;Skagen Vekst|G~;Skagen m2|G~;Skagen Tellus|R;Skagen Avkastning|R;Skagen Høyrente|R;Alfred Berg Gambak|N;Alfred Berg Aktiv|N;Alfred Berg Indeks|N;Delphi Global|G;Delphi Norge|N;Delphi Nordic|G~;Delphi Europe|G~;Eika Global|G;Eika Norge|N;Eika Spar|N;Eika Egenkapitalbevis|N;Eika Norden|G~;Eika Likviditet|R;Eika Kreditt|R;Eika Obligasjon|R;SpareBank 1 Indeks Global|G;SpareBank 1 Norge Verdi|N;SpareBank 1 Utbytte|N;SpareBank 1 Likviditet|R;SpareBank 1 Obligasjon|R;Danske Invest Norge Vekst|N;Danske Invest Global Indeks|G;Danske Invest Norsk Likviditet|R;Danske Invest Norsk Obligasjon|R;Handelsbanken Global Indeks Criteria|G;Handelsbanken USA Indeks Criteria|U;Handelsbanken Norden Indeks Criteria|G~;Handelsbanken Norge|N;Pareto Aksje Norge|N;Pareto Investment Fund|N;Pareto Global|G;Pareto Nordic Corporate Bond|R;Pareto Høyrente|R;First Generator|N;Fondsfinans Norge|N;Fondsfinans Global Helse|G~;Fondsfinans Kreditt|R;Landkreditt Utbytte|N;Landkreditt Extra|R;Landkreditt Høyrente|R;C WorldWide Globale Aksjer|G;Vanguard FTSE All-World (ETF)|G;iShares Core MSCI World (ETF)|G;Xtrackers MSCI World (ETF)|G;iShares Core S&P 500 (ETF)|U;SPDR S&P 500 (ETF)|U;Vanguard S&P 500 (ETF)|U".split(";").map(x => { const [navn, t] = x.split("|"); return { navn, id: { G: "GLOBAL", N: "NORGE", U: "USA", R: "RENTE" }[t[0]], omtr: t[1] === "~" }; }), FOND_SETT = new Set(FOND_LISTE.map(f => f.navn));
// Fond fra banker (Nordea, DNB, KLP …) som ikke står i listen. Ser søket ut som et fond, foreslår siden typen det ligner mest på.
const FOND_TYPER = [["GLOBAL", "Globale aksjer (hele verden)"], ["NORGE", "Norske aksjer"], ["USA", "Amerikanske aksjer"], ["RENTE", "Renter, obligasjoner, pengemarked eller likviditet"]];
function fondForslag(sok) {
  const t = String(sok).trim(); if (t.length < 3) return "";
  const f = finnPapir(t, "", ""); if (!f.fond) return "";
  const knapp = (id, tekst) => '<button type="button" class="btn-2 fond-velg" data-fond="' + id + '">' + esc(tekst || nm(id)) + "</button>";
  const forklar = "Siden har ikke hvert enkelt fond med navn. Den regner fond etter hva de eier, med et bredt indeksfond som ligner.";
  if (f.id && D.A.has(f.id)) return "<p>" + forklar + " «" + esc(t) + "» ligner mest på <b>" + esc(nm(f.id)) + "</b>.</p>" + knapp(f.id, "Velg " + nm(f.id)) + '<p class="hint">Stemmer ikke typen? Velg en annen under.</p>' + '<div class="fond-typer">' + FOND_TYPER.filter(x => x[0] !== f.id).map(x => knapp(x[0], x[1])).join("") + "</div>";
  return "<p>" + forklar + (f.kombi ? " «" + esc(t) + "» ser ut som et kombinasjonsfond med både aksjer og renter. Del beløpet: aksjedelen på <b>Globalt indeksfond</b> og resten på <b>Rentefond</b>. Hvor mye som er aksjer, står i nettbanken." : " Se i nettbanken hva fondet ditt eier, og trykk på den typen som passer:") + '</p><div class="fond-typer">' + FOND_TYPER.map(x => knapp(x[0], x[1])).join("") + "</div>";
}
function fondNavn(ny, r) { const l = Array.isArray(r.fond) ? [...new Set(r.fond.filter(n => typeof n === "string" && FOND_SETT.has(n)))].slice(0, 30) : []; if (l.length) ny.fond = l; return ny; }
function fondVelg(id) {
  if (!D.A.has(id)) return; if (H.rows.some(x => x.id === id)) { velgerApne(false); const i = H.rows.findIndex(x => x.id === id), e = $("#hold-kr-" + i); if (e) e.focus(); return; }
  velg.clear(); velg.add(id); const e = document.querySelector('#hold-liste input[value="' + id + '"]'); if (e) e.checked = true; velgerLeggTil();
}
function velgerKnapp() { const b = $("#hold-velg-ok"); b.disabled = !velg.size; b.textContent = velg.size ? "Legg til " + velg.size + (velg.size === 1 ? " valgt" : " valgte") : "Legg til"; }
function velgerApne(apen) {
  velg.clear(); $("#hold-velg").hidden = !apen; $("#hold-add").setAttribute("aria-expanded", String(apen)); $("#hold-sok").value = "";
  if (apen) { renderVelger(); $("#hold-liste").scrollTop = 0; $("#hold-sok").focus(); }
}
function velgerLeggTil() {
  if (!velg.size) return; const valgt = [...document.querySelectorAll("#hold-liste input:checked:not(:disabled)")].map(e => e.value);
  const nye = valgt.filter(v => !v.startsWith("F:")).filter(id => !H.rows.some(x => x.id === id));
  H.rows = H.rows.filter(x => x.id || x.kr > 0); const i = H.rows.length; for (const id of nye) H.rows.push({ id, kr: 0 });
  let forst = nye.length ? i : -1;
  for (const v of valgt.filter(v => v.startsWith("F:"))) {
    const f = FOND_LISTE[+v.slice(2)]; if (!f) continue; let j = H.rows.findIndex(x => x.id === f.id); if (j < 0) { H.rows.push({ id: f.id, kr: 0 }); j = H.rows.length - 1; }
    const r = H.rows[j]; r.fond = (r.fond || []).filter(n => n !== f.navn).concat(f.navn); if (forst < 0) forst = j;
  }
  velgerApne(false); renderHoldInputs(); schedule(); const f = $("#hold-kr-" + Math.max(0, forst)); if (f) f.focus();
}
// Sier fra der tallene ikke kommer fra egne kurser. Se «rx» i motor.js.
function kursNote(ids, f) {
  const nye = ids.filter(id => { const x = D.A.get(id); return x.t === "aksje" && !x.syntetisk && x.first > (f || 0); }), ut = [];
  if (nye.length) ut.push((nye.length > 3 ? nye.length + " av aksjene" : nye.map(nm).join(", ").replace(/, ([^,]*)$/, " og $1")) + " har ikke kurser helt fra " + (f ? D.uker[f].slice(0, 4) : "2008") + ". Før " + (nye.length > 1 ? "de" : "aksjen") + " kom på børs, er tallene regnet ut fra hvor tett " + (nye.length > 1 ? "de" : "den") + " har fulgt det norske markedet senere.");
  if (ids.includes("ANNEN")) ut.push("«Annen aksje» har ingen egne kurser. Den regnes som det norske markedet, men én enkelt aksje svinger vanligvis mer.");
  if (ids.includes("RENTE")) ut.push("Rentefondet er regnet ut fra renter, ikke fra kurser.");
  return ut.join(" ");
}
// Alle tallene her er regnet ut fra ukekurser og renter. Ingen antakelser om framtiden.
function renderTall(ids, amounts, per, f0, din) {
  $("#h-tall").hidden = !ids.length; if (!ids.length) return;
  const N = D.N, ar = per.uker >= 52, mnd3 = d => mndNo(d).replace(/^(\S{3})\S*/, "$1");
  const rad = id => { const a = D.A.get(id); if (!a || !a.p) return null; const t0 = Math.max(f0, a.first); if (N - 1 - t0 < 13) return null; const x = M.serieTall(D, a.p, t0), tot = a.p[N - 1] / a.p[t0] - 1; return { avk: ar ? (N - 1 - t0 >= 52 ? x.avk : null) : tot, vol: x.vol, fall: x.fall, fra: D.uker[t0], utbytte: a.u }; };
  const rekke = ids.map((id, i) => i).sort((x, y) => amounts[y] - amounts[x]), f = mpct, h = ids.map(rad);
  let T = '<p class="hint" style="margin-top:0">Hvordan hvert fond og hver aksje har gått siden ' + mndNo(D.uker[f0]) + ", også i tiden før du kjøpte den.</p>" + '<div class="tbl-wrap"><table><thead><tr><th>Fond eller aksje</th><th>Avkastning' + (ar ? "<br>per år" : "<br>totalt") + '</th><th>Utbytte<br>per år</th><th>Svingning</th><th>Største<br>fall</th><th>Fra</th></tr></thead><tbody>';
  for (const i of rekke) { const x = h[i]; T += "<tr><td>" + esc(nm(ids[i])) + "</td>" + (x ? "<td>" + (x.avk == null ? "–" : f(x.avk, 1)) + "</td><td>" + (x.utbytte ? pct(x.utbytte[0], 1) : "med") + "</td><td>" + pct(x.vol, 1) + "</td><td>" + minFall(x.fall) + "</td><td>" + mnd3(x.fra) + "</td>" : "<td>–</td><td>–</td><td>–</td><td>–</td><td>–</td>") + "</tr>"; }
  T += "</tbody></table></div>";
  const a = ids.map((id, i) => i).filter(i => D.A.get(ids[i]).t === "aksje" && D.A.get(ids[i]).u), sum = a.reduce((s, i) => s + amounts[i], 0), utb = a.reduce((s, i) => s + amounts[i] * D.A.get(ids[i]).u[1], 0);
  if (sum > 0 && utb / sum >= 0.0005) T += '<p class="verdict">' + (a.length > 1 ? "De siste tolv månedene betalte aksjene dine til sammen <b>" : "De siste tolv månedene betalte aksjen din <b>") + pct(utb / sum, 1) + "</b> i utbytte" + (a.length > 1 ? ", vektet etter hvor mye du har i hver" : "") + ". Tabellen viser snittet per år for hele perioden, så tallene kan være forskjellige." + (ids.includes("ANNEN") ? " «Annen aksje» er ikke med i det tallet." : "") + "</p>";
  T += '<p class="plain-note">' + (ids.some(id => id !== "RENTE") ? "Regnet ut fra ekte ukekurser, med utbytte. " : "") + esc(kursNote(ids, f0)) + ' Tabellen viser hvert fond og hver aksje for seg.' + (din != null && h.some(x => x && x.avk != null && x.avk > din + 0.005) ? " «Din avkastning» øverst kan være lavere enn hver linje her, fordi en del av pengene sto på konto, og fordi mye ble satt inn senere i perioden." : "") + ' Svingning er hvor mye verdien vanligvis går opp og ned i løpet av et år. Tallene for alt du eier samlet står øverst og i risikokortet. ' + (ids.some(id => !D.A.get(id).u && D.A.get(id).t !== "aksje") ? "«Med» betyr at utbytte eller renter er regnet inn, men ikke kan vises for seg. " : "") + "Historien sier ikke hva som skjer videre.</p>";
  $("#h-tall-ut").innerHTML = T;
}
/* ---------- Risikotall 1–7, samme skala som faktaarket til fond (KID) ---------- */
const RT_ORD = ["svært lav", "lav", "lav til middels", "middels", "middels til høy", "høy", "svært høy"];
function rtRef() {
  if (D.rtRef) return D.rtRef;
  const en = id => M.risikotall(D, M.planIndex(D, D.A.get(id).rx, 1, D.cashW)), ut = [["Sparekonto", M.risikotall(D, M.planIndex(D, D.cashW, 0, D.cashW))]];
  for (const [id, navn] of [["RENTE", "Rentefond"], ["GLOBAL", "Globalt indeksfond"], ["NORGE", "Norsk indeksfond"]]) if (D.A.has(id)) ut.push([navn, en(id)]);
  const v = []; for (const a of D.A.values()) if (a.t === "aksje" && !a.syntetisk) v.push(en(a.id));
  v.sort((x, y) => x.vol - y.vol); if (v.length) ut.push(["Den midterste aksjen på Oslo Børs", v[v.length >> 1]]);
  return D.rtRef = ut;
}
// el: der kortet tegnes, v: verdiutviklingen (med sparekonto), ids: fond og aksjer, hvem: «Planen din» / «Det du eier»
function renderRisiko(el, v, ids, hvem, ekstra) {
  const r = M.risikotall(D, v), G = M.RISIKO_GRENSER, ord = RT_ORD[r.k - 1], fra = r.fra.slice(0, 4);
  let h = '<div role="img" aria-label="Risiko ' + r.k + " av 7, " + ord + '"><div class="rt-ender" aria-hidden="true"><span>Lavere risiko</span><span>Høyere risiko</span></div><ol class="rt-bokser" aria-hidden="true">';
  for (let k = 1; k <= 7; k++) h += "<li" + (k === r.k ? ' class="pa"' : "") + ">" + k + "</li>";
  h += "</ol></div>";
  h += '<p class="rt-svar"><b>' + hvem + " får " + r.k + " av 7: " + ord + " risiko.</b> " + (hvem === "Det du eier" ? "Fordelingen du har i dag, ville ha svingt" : "Verdien har svingt") + " <b>" + pct(r.vol, 1) + "</b> i året de siste fem årene" + (hvem === "Planen din" ? " (som på faktaarkene til fond; krisene og eksempelet lenger ned går tilbake til 2008)" : "") + ". Jo høyere tall, jo mer går verdien opp og ned underveis. Tallet sier ingenting om hva du kommer til å tjene.</p>";
  // Hver for seg
  const hver = ids.map(id => [id, M.risikotall(D, M.planIndex(D, D.A.get(id).rx, 1, D.cashW))]).sort((x, y) => y[1].vol - x[1].vol);
  if (hver.length > 1) {
    const maks = hver[0][1].k;
    h += '<p class="rt-h">Hver for seg</p><ul class="rt-ref">' + hver.map(x => "<li><b>" + x[1].k + "</b>" + esc(nm(x[0])) + "</li>").join("") + "</ul>";
    if (r.k < maks) h += '<p class="verdict">Sammen får de lavere tall enn den mest risikable alene, fordi de ikke går opp og ned samtidig' + (ekstra && ekstra.kontant ? ", og fordi en del står trygt" : "") + ".</p>";
  }
  // Til sammenligning
  h += '<p class="rt-h">Til sammenligning, regnet på samme måte</p><ul class="rt-ref">' + rtRef().map(x => '<li' + (x[1].k === r.k ? ' class="pa"' : "") + "><b>" + x[1].k + "</b>" + x[0] + "</li>").join("") + "</ul>";
  // Merknader
  const nye = ids.filter(id => { const a = D.A.get(id); return a.t === "aksje" && !a.syntetisk && a.first > D.N - 1 - 260; }), m = [];
  if (nye.length) m.push(nye.map(nm).join(", ").replace(/, ([^,]*)$/, " og $1") + " har vært på børs i mindre enn fem år. Ukene før er regnet ut fra hvor tett aksjen har fulgt det norske markedet.");
  if (ids.includes("ANNEN")) m.push("«Annen aksje» har ingen egne kurser og regnes som det norske markedet. Én enkelt aksje får vanligvis et høyere tall.");
  if (m.length) h += '<p class="plain-note">' + m.map(esc).join(" ") + "</p>";
  // Regnestykket
  const rad = (k, a, b) => "<tr" + (k === r.k ? ' class="hl"' : "") + "><td>" + k + " " + RT_ORD[k - 1] + "</td><td>" + a + "</td></tr>";
  let tb = "<table><thead><tr><th>Risikotall</th><th>Svingning per år</th></tr></thead><tbody>" + rad(1, "under " + pctTrim(G[0]));
  for (let k = 2; k <= 6; k++) tb += rad(k, pctTrim(G[k - 2]) + " – " + pctTrim(G[k - 1]));
  tb += rad(7, "over " + pctTrim(G[5])) + "</tbody></table>";
  h += '<details class="more" style="margin-top:16px"><summary>Se regnestykket</summary><div class="calc">' +
    calcRow("Svingning per uke (standardavvik), fra " + fra, pct(r.vol / Math.sqrt(52), 2)) + calcRow("Ganger kvadratroten av 52 uker", "× " + NF1.format(Math.sqrt(52))) + calcRow("Svingning per år", pct(r.vol, 1), true) +
    tb + "<p>Grensene er de samme som fond må bruke på faktaarket (KID), etter EU-forordning 2017/653. Fondene regner med dagskurser og en formel som også tar med sjeldne store fall. Derfor kan fondets eget tall være ett trinn annerledes. Sparekontoen er med i utregningen.</p></div></details>";
  el.innerHTML = h; return r;
}

/* ---------- Sjekk det du eier: periode, mål og neste steg ---------- */
// Fra første innskudd i filen (minst ett kvartal siden), ellers de siste 260 ukene
function holdFra() {
  if (res && !res.grunn && res.flyt && res.flyt.length) { const f = M.weekIndex(D, res.flyt[0][0]); if (f < D.N - 1 - 13) return { f, fil: true }; }
  return { f: Math.max(0, D.N - 1 - 260), fil: false };
}
// Avkastning, svingning og fall fra uke f, og den dårligste 12-månedersperioden
function periodeTall(v, f) {
  const N = D.N, st = M.serieTall(D, v, f), uker = N - 1 - f; let verst = null;
  for (let t = f + 52; t < N; t++) { const r = v[t] / v[t - 52] - 1; if (!verst || r < verst.r) verst = { r, d: D.uker[t] }; }
  return Object.assign(st, { total: v[N - 1] / v[f] - 1, uker, verst });
}
// Målet når brukeren har valgt et risikotall: det du eier i samme forhold, enkeltaksjer høyst 15 % av alt (resten til globalt fond),
// og så mye på sparekonto at risikotallet blir det valgte. Endringen er så liten som mulig: kanten av klassen, ikke midten.
const AKSJE_MAKS = 0.15;
// Minst 10 % av pengene skal stå på sparekonto som buffer. Har du mindre i dag, går nye penger dit først.
const BUFFER = 0.10;
const holdAmax = () => 1 - BUFFER;
// Høyeste risikotall du kan nå med det du eier: taket på enkeltaksjer og bufferen på sparekonto
function holdMaks(ids, amounts, cash, total) {
  if (total <= 0) return 7;
  const aM = holdAmax(cash, total), base = new Map(); ids.forEach((id, i) => base.set(id, (base.get(id) || 0) + amounts[i])); if (!ids.length) base.set("GLOBAL", 1);
  const sb = [...base.values()].reduce((x, y) => x + y, 0), m = new Map(); let over = 0;
  for (const [id, v0] of base) { const v = v0 / sb; if (D.A.get(id).t === "aksje" && aM * v > AKSJE_MAKS) { m.set(id, AKSJE_MAKS / aM); over += v - AKSJE_MAKS / aM; } else m.set(id, v); }
  if (over > 0) m.set("GLOBAL", (m.get("GLOBAL") || 0) + over);
  const I = [...m.keys()]; return M.risikotall(D, M.planIndex(D, M.mixReturns(D, I, I.map(i => m.get(i))), aM, D.cashW)).k;
}
// Høyeste tall der målet faktisk lander på tallet du velger. Samme regel gjør knappene grå og regner ut målet.
let maksMemo = { key: "", k: 7 };
function holdMaksEkte(ids, amounts, cash, total, naa) {
  if (total <= 0) return 7;
  const key = [ids.join(","), amounts.map(Math.round).join(","), Math.round(cash), naa.k].join("|");
  if (maksMemo.key === key) return maksMemo.k;
  let svar = 0;
  for (let k = Math.min(6, holdMaks(ids, amounts, cash, total)); k >= 1; k--) { const r = malFor(k, ids, amounts, cash, total, naa); if (r.tgt && r.ny === k) { svar = k; break; } }
  const gammel = Math.max(1, svar);
  // Høyere tall kan nås ved å kjøpe et bredt indeksfond (uten å selge noe)
  const topp = oppPort(60 * total, oppFond(ids, amounts), ids, amounts, cash, total).k;
  for (let k = Math.min(6, topp); k > svar; k--) if (malOpp(k, ids, amounts, cash, total, naa)) { svar = k; break; }
  maksMemo = { key, k: Math.max(1, svar), gammel, mal: new Map() }; return maksMemo.k;
}
// Målet for ett risikotall (samme regel som knappene). Huskes til det du eier endres.
function malK(k, ids, amounts, cash, total, naa) {
  const maksK = holdMaksEkte(ids, amounts, cash, total, naa); if (k > maksK) return null;
  if (total <= 0 || !maksMemo.mal) { const r = malFor(k, ids, amounts, cash, total, naa); if (r.maks == null) r.maksK = maksK; return r; }
  if (maksMemo.mal.has(k)) return maksMemo.mal.get(k);
  let r = k > maksMemo.gammel ? malOpp(k, ids, amounts, cash, total, naa) : null;
  if (!r) { r = malFor(k, ids, amounts, cash, total, naa); if (r.maks != null) r.maks = Math.min(r.maks, maksK); else r.maksK = maksK; }
  maksMemo.mal.set(k, r); return r;
}
// Høyere risiko enn blandingen din gir: alt du eier står, og nye penger går til et bredt indeksfond
// (det du har mest av, ellers globalt) og til bufferen på sparekonto, til risikotallet er det du valgte. Siden selger ingenting.
const OPP_FOND = ["GLOBAL", "USA", "NORGE", "GLOBAL_H"];
function oppFond(ids, amounts) { let best = "GLOBAL", bv = 0; ids.forEach((id, i) => { if (OPP_FOND.includes(id) && amounts[i] > bv) { best = id; bv = amounts[i]; } }); return best; }
function oppPort(X, fid, ids, amounts, cash, total) {
  const m = new Map(); ids.forEach((id, i) => m.set(id, (m.get(id) || 0) + amounts[i])); m.set(fid, (m.get(fid) || 0) + X);
  // Fondet betales først med det som står på sparekonto over bufferen, så med nye penger
  const inv = total - cash + X, c = Math.max(cash - X, inv * BUFFER / (1 - BUFFER)), T = inv + c, I = [...m.keys()];
  const r = M.risikotall(D, M.planIndex(D, M.mixReturns(D, I, I.map(i => m.get(i) / inv)), inv / T, D.cashW));
  return { X, Xc: Math.max(0, c - cash), F: Math.max(0, cash - c), N: Math.max(0, T - total), m, c, T, inv, k: r.k, vol: r.vol };
}
function malOpp(k, ids, amounts, cash, total, naa) {
  if (k > 6 || total <= 0) return null;
  const G = M.RISIKO_GRENSER, fid = oppFond(ids, amounts), P = X => oppPort(X, fid, ids, amounts, cash, total), lo = G[k - 2], tv = Math.min(lo * 1.01, (lo + G[k - 1]) / 2);
  const p0 = P(0); if (p0.vol >= lo) return null;   // allerede høyt nok: den vanlige veien gjelder
  // Svingningen kan først gå ned (fondet sprer risikoen) og så opp. Siden leter derfor trinn for trinn etter første punkt over målet.
  let forrige = p0, hit = null, mal = tv;
  for (let x = 0.02; x <= 60; x *= 1.4) { const p = P(x * total); if (p.vol >= tv && p.k === k) { hit = p; break; } forrige = p; }
  if (!hit) { mal = lo * 1.002; forrige = p0; for (let x = 0.02; x <= 60; x *= 1.4) { const p = P(x * total); if (p.vol >= mal && p.k === k) { hit = p; break; } forrige = p; } }
  if (!hit) return null;
  let a = forrige.X, b = hit.X; for (let i = 0; i < 30; i++) { const mid = (a + b) / 2, p = P(mid); if (p.vol >= mal && p.k === k) { b = mid; hit = p; } else a = mid; }
  const tgt = new Map([["_KONTO", hit.c / hit.T]]); for (const [id, v] of hit.m) if (v / hit.T > 1e-6) tgt.set(id, v / hit.T);
  return { k, naa, opp: true, fid, X: hit.X, Xc: hit.Xc, F: hit.F, N: hit.N, a: hit.inv / hit.T, a0: (total - cash) / total, aMax: holdAmax(), tgt, kapp: [], ny: hit.k, vol: hit.vol, Tmal: hit.T };
}
// Avkastning i snitt per år for et mål, med samme tall som «Lag en plan» (regneeksempel, før skatt)
function malAvk(mal) {
  if (!mal || !mal.tgt) return null; const I = [...mal.tgt.keys()].filter(id => id !== "_KONTO"), cfg = cfgOf();
  if (!I.length) return cfg.rf; const st = M.buildStats(D, I, cfg);
  return I.reduce((s, id, i) => s + mal.tgt.get(id) * st.mu[i], 0) + (mal.tgt.get("_KONTO") || 0) * cfg.rf;
}
function holdMaal(ids, amounts, cash, total, naa) {
  const k = H.risiko; if (!k || total <= 0) return null;
  const maksK = holdMaksEkte(ids, amounts, cash, total, naa);
  if (k === 7 && maksK < 7) return { k, naa, sju: true, maks: maksK };
  if (k > maksK) return { k, naa, maks: maksK, aMax: holdAmax(), kapp: [] };
  return malK(k, ids, amounts, cash, total, naa);
}
function malFor(k, ids, amounts, cash, total, naa) {
  const G = M.RISIKO_GRENSER, a0 = (total - cash) / total, aMax = holdAmax(cash, total);
  const base = new Map(); ids.forEach((id, i) => base.set(id, (base.get(id) || 0) + amounts[i])); if (!ids.length) base.set("GLOBAL", 1);
  const sb = [...base.values()].reduce((x, y) => x + y, 0); for (const [id, v] of base) base.set(id, v / sb);
  const rt = (m, a) => { const I = [...m.keys()]; return M.risikotall(D, M.planIndex(D, M.mixReturns(D, I, I.map(i => m.get(i))), a, D.cashW)); };
  const losA = (m, tv) => { if (rt(m, aMax).vol < tv) return null; let lo = 0, hi = aMax; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (rt(m, mid).vol < tv) lo = mid; else hi = mid; } return (lo + hi) / 2; };
  const tvOf = (midt, ned) => midt ? (k === 1 ? G[0] / 2 : (G[k - 2] + G[k - 1]) / 2) : ned ? G[k - 1] * 0.92 : G[k - 2] * 1.08;
  // Start med taket på enkeltaksjer brukt slik holdMaks gjør, så en altfor stor aksje ikke gir en falsk mellomfordeling
  let m = new Map(base), a = a0, kapp = [];
  { let over = 0; for (const [id, v] of base) if (D.A.get(id).t === "aksje" && aMax * v > AKSJE_MAKS) { over += v - AKSJE_MAKS / aMax; m.set(id, AKSJE_MAKS / aMax); } if (over > 0) m.set("GLOBAL", (m.get("GLOBAL") || 0) + over); }
  for (let runde = 0; runde < 6; runde++) {
    const c0 = rt(m, a0).k;   // risikoen med dagens andel på sparekonto, etter taket på enkeltaksjer
    if (c0 === k) a = Math.min(a0, aMax);   // samme risiko som nå: andelen på sparekonto blir som i dag (men minst bufferen)
    else { const topp = rt(m, aMax); a = topp.k < k ? null : losA(m, Math.min(tvOf(false, c0 > k), topp.vol)); if (a != null && rt(m, a).k !== k) a = losA(m, Math.min(tvOf(true), topp.vol)); }
    // Ønsker du mindre risiko, skal siden aldri be deg investere mer, og omvendt
    const kappet = [...base].some(([id, v]) => Math.abs((m.get(id) || 0) - v) > 1e-9);
    if (a != null && !kappet && ((k < naa.k && a > a0) || (k > naa.k && a < a0))) a = Math.min(a0, aMax);
    if (a == null) return { k, naa, maks: rt(m, aMax).k, aMax, kapp: [...m.keys()].filter(id => D.A.get(id).t === "aksje" && (base.get(id) || 0) > (m.get(id) || 0) + 1e-9) };
    const ny = new Map(base); let over = 0; kapp = [];
    if (a > 0) for (const [id, v] of base) if (D.A.get(id).t === "aksje" && a * v > AKSJE_MAKS) { over += v - AKSJE_MAKS / a; ny.set(id, AKSJE_MAKS / a); kapp.push(id); }
    if (over > 0) ny.set("GLOBAL", (ny.get("GLOBAL") || 0) + over);
    const lik = [...ny].every(([id, v]) => Math.abs((m.get(id) || 0) - v) < 1e-9) && ny.size === m.size; m = ny; if (lik) break;
  }
  const tgt = new Map([["_KONTO", 1 - a]]); for (const [id, v] of m) if (a * v > 1e-6) tgt.set(id, a * v);
  const sl = rt(m, a); return { k, naa, a, a0, aMax, tgt, kapp, ny: sl.k, vol: sl.vol, iBuffer: a >= aMax - 1e-6 && aMax < 1 && a > a0 + 1e-6 };
}
const stor0 = (ids, amounts, total) => ids.some((id, i) => D.A.get(id).t === "aksje" && amounts[i] / total > AKSJE_MAKS);
function renderNeste(mal, naa, ids, amounts, total, fSum, sSum, maksK, kj) {
  const valgt = H.risiko;
  let v = ""; for (let k = 1; k <= 7; k++) { const nei = k > maksK; v += '<button type="button" data-risiko="' + k + '" aria-pressed="' + (valgt === k) + '"' + (k === naa.k && !nei ? ' class="na"' : "") + (nei ? ' aria-disabled="true" class="' + (k === naa.k ? "na " : "") + 'nei"' : "") + ' aria-label="Risiko ' + k + (k === naa.k ? ", der du er nå" : "") + (nei && k !== naa.k ? ", kan ikke nås med det du eier" : "") + '">' + k + "</button>"; }
  $("#h-velg").innerHTML = v;
  // Under hvert tall som kan nås: avkastningen målet gir i snitt per år (regneeksempel). Brukes også av feltet for ønsket avkastning.
  const cash_ = total - amounts.reduce((x, y) => x + y, 0), avk = new Map();
  for (let k = 1; k <= maksK; k++) { const m = malK(k, ids, amounts, cash_, total, naa); if (m && m.tgt && m.avk === undefined) m.avk = malAvk(m); if (m && m.avk != null) avk.set(k, m.avk); }
  document.querySelectorAll("#h-velg [data-risiko]").forEach(b => { const r = avk.get(+b.dataset.risiko); if (r != null) b.insertAdjacentHTML("beforeend", '<small class="rt-avk">' + pct(r, 1) + "</small>"); });
  $("#h-velg").dataset.avk = JSON.stringify([...avk]); $("#h-avk-rad").hidden = !avk.size;
  const hvorfor = !ids.length
    ? "Du eier ingen fond ennå, så siden regner med et globalt indeksfond. Med minst " + pct(BUFFER) + " på sparekonto blir risikoen da høyst " + maksK + ". Høyere tall krever noe som svinger mer enn et bredt indeksfond, og det foreslår ikke siden."
    : "Selv om nye penger går til et bredt indeksfond, blir risikoen høyst " + maksK + " med minst " + pct(BUFFER) + " på sparekonto. Høyere tall krever mer i aksjene som svinger mest, og siden foreslår ikke å kjøpe mer enkeltaksjer.";
  document.querySelectorAll("#h-velg .nei").forEach(b => { b.dataset.hvorfor = hvorfor; });
  const steg = [], li = t => steg.push("<li>" + t + "</li>");
  if (!valgt) li("Velg et tall over. Streken under " + naa.k + " viser hvor du er nå." + (naa.k > maksK ? " Du er på " + naa.k + " i dag fordi " + (stor0(ids, amounts, total) ? "én aksje er mer enn " + pct(AKSJE_MAKS) + " av pengene" : "det står lite på sparekonto") + ". Med høyst " + pct(AKSJE_MAKS) + " i én aksje og minst " + pct(BUFFER) + " på sparekonto blir risikoen høyst " + maksK + ", så siden lager ikke et mål over det. Tallene over " + maksK + " er grå."
    : maksK < 7 ? "<span class=\"gra-tips\"> Tall over " + maksK + " er grå, fordi de krever mer i aksjene som svinger mest. Trykk på et grått tall for å se hvorfor.</span>" : ""));
  else if (mal.sju) li("Risiko 7 betyr at verdien svinger mer enn 80 % i året. Det får man nesten bare med noen få svært risikable aksjer, så siden lager ikke et mål for det. Velg 6 eller lavere.");
  else if (mal.opp) {
    const kjop = Math.round(mal.X / 100) * 100, buf = Math.round(mal.Xc / 100) * 100, fra = Math.round(mal.F / 100) * 100, nye = Math.round(mal.N / 100) * 100, andel = mal.tgt.get(mal.fid) || 0, c = H.kilde === "konto" ? 0 : (H.mnd != null ? H.mnd : Math.round(lastMonthly != null ? lastMonthly : S.monthly)) || 0;
    let t = "Du har risiko <b>" + naa.k + "</b> og ønsker <b>" + valgt + "</b>. Blandingen din svinger mindre enn det. Uten å selge noe kommer du dit ved å kjøpe omtrent <b>" + kr(kjop) + "</b> i " + esc(nm(mal.fid)) + (buf >= 100 ? " og sette <b>" + kr(buf) + "</b> på sparekonto som buffer" : "") + "." + (fra >= 100 ? " <b>" + kr(fra) + "</b> av det kan du ta fra sparekontoen" + (nye >= 100 ? ", resten er nye penger" : "") + ", og du har fortsatt minst " + pct(BUFFER) + " der." : "") + " Da står rundt <b>" + pct(andel) + "</b> av pengene i fondet" + (ids.includes(mal.fid) ? "" : ", og du får spredning på mange flere selskaper") + ".";
    if (nye < 100) t += " Det kan du gjøre med en gang.";
    else if (c > 0) { const mnd = Math.ceil(nye / c - 1e-9); t += " Med " + kr(c) + " i måneden tar det omtrent <b>" + (mnd <= 1 ? "én måned" : mnd < 24 ? mnd + " måneder" : NF1.format(mnd / 12).replace(/,0$/, "") + " år") + "</b>."; }
    else t += " Skriv inn hvor mye du setter inn i måneden under, så ser du hvor lang tid det tar.";
    if (nye > total) t += " Det er mye i forhold til det du har. Svingningen din er " + pct(naa.vol, 1) + ", og " + valgt + " begynner på " + pctTrim(M.RISIKO_GRENSER[valgt - 2]) + ". Et bredt fond sprer pengene på mange selskaper, så det trekker svingningen litt ned før den går opp. Derfor trengs mye. " + (valgt - naa.k === 1 && M.RISIKO_GRENSER[valgt - 2] - naa.vol < 0.015 ? "Du ligger nær grensen, så forskjellen mellom " + naa.k + " og " + valgt + " er liten for deg i praksis." : "Raskere går det bare ved å selge noe av det som svinger minst, og det foreslår ikke siden.");
    if (1 - mal.a0 < BUFFER - 0.005) t += " Du har under " + pct(BUFFER) + " på sparekonto i dag, så de første pengene går dit, før du kjøper fondet.";
    li(t);
  }
  else if (mal.maks != null) li("Med " + (mal.aMax < 1 ? "minst " + pct(1 - mal.aMax) + " på sparekonto" : "alt investert") + " og ingen enkeltaksje over " + pct(AKSJE_MAKS) + " av pengene blir risikoen høyst <b>" + mal.maks + "</b>. For å komme til " + valgt + " må du eie noe som svinger mer enn det du har. Siden lager ikke et slikt mål, fordi det ofte betyr å satse mye på få selskaper.");
  else {
    const trygt = 1 - mal.a, trygt0 = 1 - mal.a0, diff = Math.round((trygt - trygt0) * total / 100) * 100, kapp = mal.kapp.map(nm).join(", ").replace(/, ([^,]*)$/, " og $1");
    let t = "Du har risiko <b>" + naa.k + "</b>" + (valgt === naa.k ? ", som du ønsker." : " og ønsker <b>" + valgt + "</b>.");
    if (kapp) t += " I målet er " + esc(kapp) + " høyst " + pct(AKSJE_MAKS) + " av pengene, og resten ligger i globalt indeksfond." + (valgt > naa.k ? " Det gjør blandingen roligere, så mer må stå i fond og aksjer for å nå " + valgt + "." : " Det senker risikoen" + (mal.ny !== valgt ? " til <b>" + mal.ny + "</b>." : "."));
    if (Math.abs(diff) < Math.max(500, 0.01 * total) && !(trygt0 < BUFFER - 0.005 && trygt >= BUFFER - 0.005)) t += " Andelen på sparekonto kan være omtrent som i dag, rundt " + pct(trygt0) + ".";
    else if (diff > 0) t += " Da bør rundt <b>" + pct(trygt) + "</b> stå på sparekonto, mot " + pct(trygt0) + " i dag. Det er omtrent <b>" + kr(diff) + "</b> mer på det trygge." + (kapp ? "" : " Uten å selge kommer du dit bare ved at nye penger går til sparekontoen, og da trengs det mer enn dette." + (kj && kj.anslagVist ? " Se anslaget under kjøpene." : ""));
    else t += " Da kan rundt <b>" + pct(mal.a) + "</b> stå i fond og aksjer, mot " + pct(mal.a0) + " i dag. Det er omtrent <b>" + kr(-diff) + "</b> som kan flyttes fra sparekontoen. <b>Har du fortsatt en buffer på 1–3 månedslønner etterpå?</b> Hvis ikke, flytt mindre, eller la sparekontoen her være bufferen din. " + '<button type="button" class="link-btn" data-flytt="' + (-diff) + '">Vis hva du kan kjøpe for ' + kr(-diff) + "</button>" + (mal.iBuffer ? " Mer enn det foreslår ikke siden: minst " + pct(BUFFER) + " skal stå på sparekonto som buffer." : "");
    const stMax = mal.kapp.map(id => { const i = ids.indexOf(id); return i < 0 ? 0 : amounts[i] / total; }).reduce((x, y) => Math.max(x, y), 0);
    const overEtter = id => !(kj && !kj.fraKonto) || kj.stopp.includes(id);
    if (kapp && stMax > AKSJE_MAKS + 0.005) { const st = stMax;
      t += mal.kapp.some(overEtter) ? " <b>Aksjen er det som tar tid:</b> " + (mal.kapp.length > 1 ? "den største er " : "den er ") + pct(st, st < AKSJE_MAKS + 0.02 ? 1 : 0) + " av pengene i dag, mot høyst " + pct(AKSJE_MAKS) + " i målet. Uten å selge kommer du dit bare ved at nye penger går til andre deler." + (kj && kj.anslagVist ? " Se anslaget under kjøpene." : "")
        : " Aksjen er " + pct(st, 1) + " av pengene i dag, men kommer under " + pct(AKSJE_MAKS) + " med pengene du setter inn nå."; }
    if (trygt0 < BUFFER - 0.005 && diff > 0) t += " Du har under " + pct(BUFFER) + " på sparekonto i dag, så bufferen fylles først.";
    li(t);
  }
  const stor = ids.map((id, i) => [id, amounts[i] / total]).filter(x => D.A.get(x[0]).t === "aksje" && x[1] > AKSJE_MAKS + 0.005).sort((x, y) => y[1] - x[1]);
  for (const [id, x] of stor) li(esc(nm(id)) + " er <b>" + pct(x, x < AKSJE_MAKS + 0.02 ? 1 : 0) + "</b> av pengene. Går det dårlig med det ene selskapet, merkes det godt. " + (kj && !kj.fraKonto && !kj.stopp.includes(id) ? "Med pengene du setter inn nå kommer den under " + pct(AKSJE_MAKS) + ", så den kan få litt av beløpet." : "Siden foreslår ikke å kjøpe mer av den så lenge den er over " + pct(AKSJE_MAKS) + "."));
  if (fSum === 0 && sSum > 0) li("Du har ingen brede indeksfond. Et globalt indeksfond sprer pengene på tusenvis av selskaper i mange land.");
  const no = ids.reduce((s, id, i) => s + (D.A.get(id).t === "aksje" || id === "NORGE" ? amounts[i] : 0), 0), inv = ids.reduce((s, id, i) => s + (D.A.get(id).t === "rente" ? 0 : amounts[i]), 0);
  if (inv > 0 && no / inv > 0.5) li("Omtrent <b>" + pct(no / inv) + "</b> av fond- og aksjepengene er i Norge. Går det dårlig her hjemme, kan det meste falle samtidig.");
  if (valgt && mal && mal.tgt) li(kj && kj.iMal ? "Du er der du vil være. Under står hvordan du kan fordele det du setter inn, så du holder deg der." : "Under står hva du kan kjøpe for å komme nærmere. Siden selger ingenting for deg.");
  $("#h-steg").innerHTML = '<ol class="steg' + (steg.length === 1 ? " en" : "") + '">' + steg.join("") + "</ol>";
  $("#h-steg").dataset.ny = mal && mal.ny ? mal.ny : "";   // risikotallet målet faktisk gir (brukes av testen)
}

// «Se regnestykket» i «Hva bør du gjøre videre?»: de samme tallene som siden bruker, med det du eier
function renderNesteCalc(mal, naa, kj) {
  const box = $("#h-neste-mer"), el = $("#h-neste-calc"); if (!box) return;
  if (!mal || !mal.tgt || !kj) { box.hidden = true; el.innerHTML = ""; return; }
  box.hidden = false;
  const G = M.RISIKO_GRENSER, k = mal.ny, band = k === 1 ? "under " + pctTrim(G[0]) : k === 7 ? "over " + pctTrim(G[5]) : "mellom " + pctTrim(G[k - 2]) + " og " + pctTrim(G[k - 1]);
  const navn = id => id === "_KONTO" ? kontoNavn() : esc(nm(id)), keys = kj.keys.slice().sort((x, y) => (x === "_KONTO" ? -1 : y === "_KONTO" ? 1 : (kj.tgt.get(y) || 0) - (kj.tgt.get(x) || 0)));
  const kapp = mal.kapp.map(id => esc(nm(id))).join(", ").replace(/, ([^,]*)$/, " og $1");
  let h = "<h3>1. Risikoen din nå</h3>" + calcRow("Svingning per år med det du eier", pct(naa.vol, 1)) + calcRow("Det gir risikotall", naa.k + " av 7", true);
  h += "<h3 style=\"margin-top:14px\">2. Målet</h3><p>" + (mal.opp ? "Alt du eier, står som i dag. Siden prøver ulike beløp i " + esc(nm(mal.fid)) + " til svingningen havner " + band + ". Det er grensene for risiko " + k + ". Siden velger det minste beløpet som gir tallet, og legger seg litt innenfor grensen så tallet holder seg. Fondet betales først med det som står på sparekonto over " + pct(BUFFER) + ", så med nye penger. Uten å selge trengs omtrent " + kr(Math.round(mal.X / 100) * 100) + " i fondet" + (mal.Xc >= 100 ? " og " + kr(Math.round(mal.Xc / 100) * 100) + " mer på sparekonto" : "") + (mal.F >= 100 ? ", hvorav " + kr(Math.round(mal.F / 100) * 100) + " flyttes fra sparekontoen" : "") + ". Nye penger til sammen: " + kr(Math.round(mal.N / 100) * 100) + ", og totalen blir " + kr(Math.round(mal.Tmal / 100) * 100) + ".</p>" + '<table class="tb-n"><thead><tr><th>Del</th><th>I dag</th><th>I målet</th></tr></thead><tbody>' +
    keys.map(id => "<tr><td>" + navn(id) + "</td><td>" + pct((kj.have.get(id) || 0) / kj.total, 1) + "</td><td>" + pct(kj.tgt.get(id) || 0, 1) + "</td></tr>").join("") + "</tbody></table>" +
    calcRow("I fond og aksjer: i dag → i målet", pct(mal.a0) + " → " + pct(mal.a)) + calcRow("Svingning per år med målet", pct(mal.vol, 1)) + calcRow("Det gir risikotall", k + " av 7", true) : "") + (mal.opp ? "" : (kapp ? "Fondene og aksjene dine beholdes, men " + kapp + " er satt ned til " + pct(AKSJE_MAKS) + " av pengene, og resten er lagt i globalt indeksfond." : "Fondene og aksjene dine beholdes i samme forhold.") +
    " Så prøver siden ulike andeler på sparekonto til svingningen havner " + band + ". Det er grensene for risiko " + k + ". Siden velger den andelen som gir minst endring fra i dag, og legger seg litt innenfor grensen så tallet holder seg. Den tar aldri sparekontoen under " + pct(BUFFER) + " av pengene.</p>" +
    '<table class="tb-n"><thead><tr><th>Del</th><th>I dag</th><th>I målet</th></tr></thead><tbody>' +
    keys.map(id => "<tr><td>" + navn(id) + "</td><td>" + pct((kj.have.get(id) || 0) / kj.total, 1) + "</td><td>" + pct(kj.tgt.get(id) || 0, 1) + "</td></tr>").join("") + "</tbody></table>" +
    calcRow("I fond og aksjer: i dag → i målet", pct(mal.a0) + " → " + pct(mal.a)) + calcRow("Svingning per år med målet", pct(mal.vol, 1)) + calcRow("Det gir risikotall", k + " av 7", true));
  { const r = malAvk(mal); if (r != null) h += calcRow("Avkastning i snitt per år med målet (regneeksempel, før skatt)", pct(r, 1)); }
  h += "<h3 style=\"margin-top:14px\">3. Denne måneden</h3><p>Du har " + kr(kj.total) + (kj.fraKonto ? " og flytter " + kr(kj.c) + " fra sparekontoen, så totalen er fortsatt " + kr(kj.T) + "." : " og setter inn " + kr(kj.c) + ", til sammen " + kr(kj.T) + ".") + " For hver del regner siden: målet × " + kr(kj.T) + " minus det du har. Blir det mindre enn 0 kr, regnes det som 0 kr, for siden selger ikke.</p>" +
    '<p class="dra-hint">Dra tabellen sidelengs for å se alle kolonnene.</p><div class="tbl-wrap"><table class="tb-n"><thead><tr><th>Del</th><th>Målet × ' + kr(kj.T) + '</th><th>Har</th><th>Mangler</th><th>Kjøp</th></tr></thead><tbody>' +
    keys.map(id => { const i = kj.keys.indexOf(id); return "<tr><td>" + navn(id) + "</td><td>" + kr((kj.tgt.get(id) || 0) * kj.T) + "</td><td>" + kr(kj.have.get(id) || 0) + "</td><td>" + (kj.fraKonto && id === "_KONTO" ? "–" : kr(kj.def[i])) + "</td><td>" + (kj.fraKonto && id === "_KONTO" ? "−" + kr(Math.round(kj.c / 10) * 10) : kr(kj.rund[i])) + "</td></tr>"; }).join("") + "</tbody></table></div>" +
    calcRow("Mangler til sammen", kr(kj.sd)) + calcRow(kj.fraKonto ? "Du flytter fra sparekontoen" : "Du setter inn", kr(kj.c), true) +
    "<p>" + (kj.forst > 0 ? (kj.forst >= kj.c - 0.5 ? "Hele beløpet går til sparekontoen, fordi den er under " + pct(BUFFER) + " av pengene. " : "Først går " + kr(kj.forst) + " til sparekontoen, så den kommer opp til " + pct(BUFFER) + ". Resten fordeles på de andre delene. ") : "") + (kj.fraKonto ? "Pengene tas fra sparekontoen og deles mellom delene som mangler, etter hvor mye hver mangler." : kj.forst >= kj.c - 0.5 ? "" : kj.iMal ? "Du står allerede omtrent som målet, så hver del får sin andel av beløpet." : Math.abs(kj.sd - kj.c) < Math.max(1, 0.02 * kj.c) ? "Beløpet dekker omtrent akkurat det som mangler."
      : kj.sd > kj.c ? (kj.def.filter(d => d > 0.5).length > 1 ? "Det mangler mer enn du setter inn, så beløpet deles etter hvor mye hver del mangler. Den som mangler dobbelt så mye, får dobbelt så mye." : "Det mangler mer enn du setter inn, så hele beløpet går til den ene delen som mangler.")
      : "Du setter inn mer enn det som mangler. Hver del får det den mangler, og resten deles slik målet er fordelt.") +
    (kj.fraKonto ? "" : " Kortet over regner uten beløpet du setter inn nå. Derfor kan tallet der være litt annerledes enn «Mangler til sammen».") +
    (kj.stopp.length ? " " + kj.stopp.map(id => esc(nm(id))).join(" og ") + " er allerede over " + pct(AKSJE_MAKS) + " av pengene og får ingenting." : "") +
    (kj.pool > 0 ? " Beløp som er for lite til én hel aksje, er flyttet til et fond." : "") + " Tallene er rundet av.</p>";
  el.innerHTML = h;
}
let sisteIds = null, muEndret = null;   // fondene og aksjene ved forrige tegning: endres de, må risikoen velges på nytt
function renderHold() {
  const rowsIn = new Map();
  for (const r of H.rows) if (r.kr > 0 && D.A.has(r.id)) rowsIn.set(r.id, (rowsIn.get(r.id) || 0) + r.kr);
  const cash = Math.max(0, H.cash || 0) + Math.max(0, H.kont || 0), ids = [...rowsIn.keys()], amounts = ids.map(id => rowsIn.get(id));
  { const key = ids.slice().sort().join(","); if (sisteIds != null && key !== sisteIds) { H.risiko = null; H.flytt = null; H.kilde = "ny"; $("#h-velg-msg").hidden = true; } sisteIds = key; }
  const risky = amounts.reduce((a, b) => a + b, 0), total = cash + risky;
  const title = $("#h-title"), sum = $("#h-summary"), pill = $("#h-profile"); $("#hold-results").classList.toggle("tom", total <= 0);
  if (total <= 0) {
    if (!H.rows.length) res = null;   // alle radene er slettet: resultatet hører til filene, ikke til det du skriver inn nå
    title.textContent = "Legg inn det du eier"; pill.hidden = true; $("#hold-kort").hidden = true; renderBuy(0, new Map(), 0, null); $("#h-velg").innerHTML = $("#h-steg").innerHTML = ""; renderNesteCalc(null);
    sum.innerHTML = '<p class="empty">Skriv inn beløpet på sparekonto og fondene eller aksjene du eier, så ser du risikoen og hvordan den kan bli bedre.</p>';
    $("#h-rc").innerHTML = $("#h-risk").innerHTML = ""; $("#h-crisis").innerHTML = ""; $("#h-crisis-lede").textContent = ""; $("#h-land").hidden = $("#h-tall").hidden = true; $("#h-tall-ut").innerHTML = $("#h-land-ut").innerHTML = ""; holdFilm([]); renderRes(); return;
  }
  renderRes();
  const a = risky / total, cfg = cfgOf();
  let st = null, w = [], rr = new Float64Array(D.N), rc = [];
  if (ids.length) {
    st = M.buildStats(D, ids, cfg); w = amounts.map(x => x / risky);
    rr = M.mixReturns(D, ids, w);
    rc = M.riskContrib(w, st.C);
  }
  const idx = M.planIndex(D, rr, a, D.cashW), samlet = M.serieTall(D, idx, 0), tegn = x => mpct(x);
  holdFilm(ids, w, a, idx, total); renderLand(ids, amounts);
  // Perioden: fra første innskudd i filen, ellers de siste fem årene (samme som risikotallet)
  const fra = holdFra(), f = fra.f, per = periodeTall(idx, f), obs = kursNote(ids, f), ar = per.uker >= 52;
  let din = null; if (fra.fil) { const V = res.egen > 0 ? res.egen : res.V; din = internrente(res.flyt, V, D.meta.oppdatert); }
  renderTall(ids, amounts, per, f, din);
  // Har filen gitt et ekte forløp, viser oversikten det du faktisk eide. Ellers dagens fordeling over samme periode.
  const fo = fra.fil && res.forlop && !res.forlop.feil ? res.forlop : null, vis = fo ? periodeTall(fo.idx, fo.f0) : per, ddE = fo ? M.maxDD(fo.idx, fo.f0, D.N - 1) : null;
  const falKr = fo ? fo.V[ddE.peakT] * ddE.dd : per.fall * total;
  title.textContent = "Du har " + kr(total) + " fordelt slik"; pill.hidden = true;
  if (fra.fil && res.egen > 0) { pill.hidden = false; pill.textContent = "Avkastningen er regnet med totalen banken viser: " + kr(res.egen); }
  const naa = renderRisiko($("#h-risk"), idx, ids, "Det du eier", { kontant: cash > 0 });
  const sumT = t => ids.reduce((s, id, i) => s + (D.A.get(id).t === t ? amounts[i] : 0), 0);
  const fSum = sumT("fond"), bSum = sumT("rente"), sSum = risky - fSum - bSum;
  const mal = holdMaal(ids, amounts, cash, total, naa);
  const maksK = holdMaksEkte(ids, amounts, cash, total, naa);
  { const hk = $("#hold-kort"); hk.hidden = false; hk.innerHTML = "Risiko <b>" + naa.k + " av 7</b> (" + RT_ORD[naa.k - 1] + "), svinger " + pct(naa.vol, 1) + " i året · " + '<button type="button" class="btn" id="hold-kort-go" style="margin-top:10px">Se hva du bør gjøre videre ↓</button>'; }
  const kjop = renderBuy(cash, rowsIn, total, mal); renderNeste(mal, naa, ids, amounts, total, fSum, sSum, maksK, kjop); renderNesteCalc(mal, naa, kjop);
  renderMaal(ids, amounts, cash, total, naa, maksK);
  const ekte = ids.some(id => id !== "RENTE");
  sum.innerHTML = segBar([{ navn: kontoNavn(), c: "spare", v: cash / total, kr: cash }, { navn: "Rentefond", c: "rente", v: bSum / total, kr: bSum }, { navn: "Fond", c: "fond", v: fSum / total, kr: fSum }, { navn: "Enkeltaksjer", c: "aksje", v: sSum / total, kr: sSum }].filter(p => p.v > 0 || p.c !== "rente")) +
    '<p class="rt-h" id="h-periode">' + (fo ? "Fra du startet i " + mndNo(D.uker[f]) + ", det du faktisk har eid" : (fra.fil ? "Fra du startet i " + mndNo(D.uker[f]) : "De siste fem årene") + ", med fordelingen du har i dag") + "</p>" +
    '<div class="stats3' + (vis.verst ? " stats4" : "") + '" style="margin-top:6px">' +
    (din != null ? '<div class="stat"><div class="s-l">Din avkastning</div><div class="s-v">' + tegn(din) + '</div><div class="s-s">per år, ' + (res && res.egen > 0 ? "med totalen du skrev inn" : "fra filen") + '</div></div>'
      : '<div class="stat"><div class="s-l">Avkastning</div><div class="s-v">' + tegn(vis.uker >= 52 ? vis.avk : vis.total) + '</div><div class="s-s">' + (vis.uker >= 52 ? "per år" : "totalt") + (ekte ? ", med utbytte" : "") + "</div></div>") +
    '<div class="stat"><div class="s-l">Største fall</div><div class="s-v">' + minFall(vis.fall) + '</div><div class="s-s">' + (vis.fall > 0.0005 ? "rundt " + kr(falKr) + (fo ? ", fra " + mndNo(D.uker[ddE.peakT]) + " til " + mndNo(D.uker[ddE.troughT]) : " med det du har nå") : "ingen fall av betydning") + "</div></div>" +
    (vis.verst ? '<div class="stat"><div class="s-l">Dårligste 12 måneder</div><div class="s-v">' + tegn(vis.verst.r) + '</div><div class="s-s">fram til ' + mndNo(vis.verst.d) + "</div></div>" : "") + "</div>" +
    '<p class="plain-note">' + (fo ? "Regnet uke for uke fra handlene og saldoen i filen, også det du har solgt underveis. Innskudd og uttak er holdt utenfor svingningen og fallet." + forlopMerk(fo) + " Før skatt."
      : (din != null ? "«Din avkastning» er regnet ut fra innskuddene og verdien i filen. De andre tallene viser hvordan fordelingen du har i dag hadde gått i samme periode, " : "Tallene viser hvordan fordelingen du har i dag hadde gått, ") + "regnet ut fra " + (ekte ? "ekte ukekurser" : "renten i samme periode") + ". Før kostnader og skatt." + (fra.fil ? " Har du byttet fond eller aksjer underveis, gikk det du faktisk eide annerledes." + (res.forlop && res.forlop.feil ? " Det ekte forløpet kunne ikke regnes ut: " + esc(res.forlop.feil) : "") : "")) + (obs && !fo ? " " + esc(obs) : "") + "</p>";
  if (ids.length) {
    const order = ids.map((id, i) => i).sort((x, y) => rc[y] - rc[x]);
    const max = Math.max(...rc, ...w, 0.01);
    let h = '<div class="legend" style="margin-top:0"><span><i class="k-dot" style="background:var(--ref);border-radius:3px"></i>Andel av fond- og aksjepengene</span><span><i class="k-dot" style="background:var(--accent);border-radius:3px"></i>Andel av svingningene</span></div><div class="rc">';
    for (const i of order) {
      const as = D.A.get(ids[i]);
      h += '<div class="rc-row"><div class="rc-name">' + esc(as.navn) + "<small>" + (as.t === "fond" ? "Indeksfond" : as.t === "rente" ? "Rentefond" : esc(as.sektor)) + (cash > 0 ? " · " + pct(w[i] * risky / total) + " av alt du eier" : "") + '</small></div><div class="rc-bars">' +
        '<div class="rc-bar"><div><div class="fill" style="width:' + (100 * w[i] / max).toFixed(1) + '%;background:var(--ref)"></div></div><span class="r">' + pct(w[i]) + "</span></div>" +
        '<div class="rc-bar"><div><div class="fill" style="width:' + (100 * Math.max(0, rc[i]) / max).toFixed(1) + '%;background:var(--accent)"></div></div><span class="r">' + pct(Math.max(0, rc[i])) + "</span></div></div></div>";
    }
    h += "</div>";
    const warn = [], top = order[0];
    if (ids.length > 1 && rc[top] > 0.4 && rc[top] > w[top] + 0.1) warn.push(esc(nm(ids[top])) + " står for " + pct(rc[top]) + " av svingningene, men bare " + pct(w[top]) + " av pengene.");
    const sec = {}; ids.forEach((id, i) => { const as = D.A.get(id); if (as.t === "aksje") sec[as.sektor] = (sec[as.sektor] || 0) + w[i]; });
    const bigSec = Object.entries(sec).sort((x, y) => y[1] - x[1])[0];
    if (bigSec && bigSec[1] > 0.4 && bigSec[0] !== "Annet") warn.push(pct(bigSec[1]) + " av fond- og aksjepengene er i én bransje: " + esc(bigSec[0].toLowerCase()) + ".");
    if (fSum === 0 && sSum > 0) warn.push("Du har ingen brede fond. Et indeksfond sprer pengene på hundrevis av selskaper.");
    h += warn.map(note).join("");
    const hver = M.dot(w, st.vol), sammen = Math.sqrt(M.quad(w, st.C));
    if (ids.length > 1) h += '<p class="verdict">Hver for seg svinger de ' + pct(hver, 1) + " i året i snitt. Sammen svinger fond og aksjene <b>" + pct(sammen, 1) + "</b>, fordi de ikke går opp og ned samtidig." + (cash > 0 ? " Med sparekontoen blir det " + pct(naa.vol, 1) + " for alt du eier, som i risikokortet." : "") + "</p>";
    h += '<p class="plain-note">Regnet ut fra ukekursene de siste ' + S.histYears + " årene. Her er sparekontoen holdt utenfor, så du ser hva som svinger." + (ids.includes("ANNEN") ? " «Annen aksje» har ingen egne kurser. Her regner siden med svingningen til den midterste av aksjene den kjenner." : "") + "</p>";
    $("#h-rc").innerHTML = h;
  } else $("#h-rc").innerHTML = '<p class="empty">Alt står på sparekonto, så verdien svinger ikke.</p>';
  const cr = M.crisisTable(D, idx), worst = cr.reduce((x, y) => (y.plan > x.plan ? y : x), cr[0]);
  $("#h-crisis-lede").innerHTML = worst.plan < 0.005 ? "Verdien hadde holdt seg i alle krisene." : "Med " + kr(EKS) + " som eksempel: verst var " + esc(worst.navn.toLowerCase()) + ". Da kunne " + kr(EKS) + " ha falt til rundt <b>" + kr(EKS * (1 - worst.plan)) + "</b>.";
  $("#h-crisis").innerHTML = crisisHTML(cr, EKS, "Det du eier");
}

/* ---------- Hent det du eier fra en fil ---------- */
// Filen leses bare her i nettleseren. Den sendes ikke noe sted, og den lagres ikke.
function filTekst(buf) {
  const b = new Uint8Array(buf), d = (e, f) => new TextDecoder(e, { fatal: !!f }).decode(b);
  if (b[0] === 0xFF && b[1] === 0xFE) return d("utf-16le"); if (b[0] === 0xFE && b[1] === 0xFF) return d("utf-16be");
  if (b.length > 3 && b[1] === 0 && b[3] === 0) return d("utf-16le");
  try { return d("utf-8", true); } catch (e) { return d("windows-1252"); }
}
function csvRader(t) {
  t = t.replace(/^\uFEFF/, ""); const l1 = t.split(/\r?\n/).find(x => x.trim()) || "", sep = ["\t", ";", ","].sort((a, b) => l1.split(b).length - l1.split(a).length)[0];
  const ut = []; let rad = [], f = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"' && !f.trim()) { q = true; f = ""; }
    else if (c === sep) { rad.push(f.trim()); f = ""; }
    else if (c === "\n") { rad.push(f.trim()); f = ""; if (rad.some(x => x)) ut.push(rad); rad = []; }
    else if (c !== "\r") f += c;
  }
  rad.push(f.trim()); if (rad.some(x => x)) ut.push(rad);
  return ut;
}
// «1 234,56», «1.234,56», «1,234.56» og «−12» blir tall. Tomt felt blir NaN.
function filTall(s) {
  s = String(s == null ? "" : s).replace(/[\s\u00a0\u202f]/g, "").replace(/[−–]/g, "-").replace(/(NOK|kr)\.?$/i, "");
  if (!s) return NaN; const k = s.lastIndexOf(","), p = s.lastIndexOf(".");
  s = k >= 0 && p >= 0 ? (k > p ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "")) : s.replace(",", ".");
  return s.length <= 50 && /^[-+]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s) ? +s : NaN;
}
const navnNorm = s => String(s).toLowerCase().replace(/å/g, "a").replace(/[æ]/g, "ae").replace(/[øö]/g, "o").replace(/&/g, " ").replace(/[^a-z0-9]+/g, " ")
  .replace(/\b(asa|as|ab|plc|ltd|limited|se|sa|nv|inc|corp|holding|holdings|group|gruppen|ser|class|aksje|aksjer|a|b)\b/g, " ").replace(/\s+/g, " ").trim();
const NAVN_ELLERS = { "sparebank 1 sr bank": "SB1NO", "sr bank": "SB1NO", "sparebank 1 sorost norge": "", "schibsted": "VEND", "norwegian": "NAS", "telenor": "TEL", "dnb": "DNB", "hydro": "NHY", "gjensidige": "GJF", "tomra": "TOM", "yara": "YAR", "salmar": "SALM", "stolt nielsen": "SNI", "leroy seafood": "LSG", "var energi": "VAR" };
// Finner hvilken aksje eller hvilken type fond et navn i filen svarer til
// tegn: "fond" eller "aksje" når handlene i filen viser hva det er, ellers ""
function finnPapir(navn, kode, tegn) {
  const k = String(kode || "").toUpperCase().replace(/\.OL$/, ""); if (k && D.A.has(k) && D.A.get(k).t === "aksje") return { id: k, fond: false };
  const n = navnNorm(navn); for (const a of D.A.values()) if (a.t === "aksje" && !a.syntetisk && navnNorm(a.navn) === n) return { id: a.id, fond: false };
  if (Object.prototype.hasOwnProperty.call(NAVN_ELLERS, n) && NAVN_ELLERS[n]) return { id: NAVN_ELLERS[n], fond: false };
  const s = " " + String(navn).toLowerCase() + " ", ord = /fond|fund\b|indeks|index|\betf\b|ucits|msci|s&p|\bnok\b|\bacc\b/.test(s);
  const firma = /\b(asa|abp|oyj|plc|ltd|corp|inc)\b|\bbank\b/.test(s), hus = !firma && /^ (odin|holberg|alfred berg|klp|skagen|delphi|eika|fondsfinans|arctic|landkreditt|danske invest|handelsbanken|kron|fidelity|blackrock|nordea|dnb|storebrand|sbanken|pareto|first|nordnet|sparebank 1|c worldwide|carnegie|east capital|vanguard|ishares|xtrackers|spdr|amundi) /.test(s);
  if (!(tegn === "fond" || ord || (hus && tegn !== "aksje"))) return { id: "", fond: false };
  if (/kombinasjon|\bkombi\b|balansert|balanced|stable return|stabil avkastning|aksjer og renter|\b(forsiktig|moderat|offensiv)\b/.test(s)) return { id: "", fond: true, kombi: true };   // både aksjer og renter: ingen egen type
  if (/rente|obligasjon|likviditet|pengemarked|\bbond|kreditt|high yield/.test(s.replace(/landkreditt/g, "")) || /landkreditt extra/.test(s)) return { id: "RENTE", fond: true };
  if (/teknologi|technology|helse|health|energi|energy|eiendom|property|småselskap|small cap|fremvoksende|vekstmarked|emerging|europa|europe|norden|nordic|sverige|asia|japan|kina|china|india/.test(s)) return { id: "", fond: true };
  if (/global|world|verden|acwi/.test(s)) return { id: /hedg|valutasikr|sikret/.test(s) ? "GLOBAL_H" : "GLOBAL", fond: true };
  if (/\busa\b|s&p|nordamerika|north america|\bus\b/.test(s)) return { id: "USA", fond: true };
  if (/norge|norway|norsk|norwegian|obx|oslo|gambak/.test(s) || /^ nordea (avkastning|kapital|vekst) /.test(s)) return { id: "NORGE", fond: true };
  return { id: "", fond: true };
}
// Stemmer prisen i filen med kursen siden har for samme dag? Da er det trolig riktig aksje.
// Kursene på siden er justert for utbytte, så gamle kurser ligger lavere enn det man faktisk betalte. Derfor er grensen romsligere jo eldre handelen er.
function prisSjekk(x) {
  const a = D.A.get(x.id); if (!a || a.t !== "aksje" || a.syntetisk || !(x.betalt > 0) || !x.dato) return null;
  let k = [];
  if (D.Nd && x.dato >= D.dager[0]) { let i = D.Nd - 1; while (i > 0 && D.dager[i] > x.dato) i--; k = [i - 1, i, i + 1].filter(j => j >= 0 && j < D.Nd).map(j => M.priceDay(D, x.id, j)); }
  else if (x.dato >= D.uker[0]) { const i = M.weekIndex(D, x.dato); k = [i - 1, i].filter(j => j >= 0).map(j => M.priceWeek(D, x.id, j)); }
  k = k.filter(p => p > 0); if (!k.length) return null;
  const avst = p => Math.abs(Math.log(p / x.betalt)), pris = k.reduce((b, p) => avst(p) < avst(b) ? p : b), q = pris / x.betalt;
  const år = Math.max(0, (Date.parse(D.meta.oppdatert) - Date.parse(x.dato)) / 31557600000);
  return { ok: q <= 1.15 && q >= 0.85 * Math.pow(0.88, år), pris };
}
// Verdien i dag: fra filen, fra siste kurs, eller anslått fra prisen du sist handlet til
function impVerdi(x) {
  const a = D.A.get(x.id); x.pris = null; x.hvordan = "mangler"; x.kr = 0; x.sjekk = prisSjekk(x);
  if (x.filKr != null) { x.kr = Math.round(x.filKr); x.hvordan = "fil"; return x; }
  if (a && a.t === "aksje" && !a.syntetisk) { const p = D.Nd ? M.priceDay(D, x.id, D.Nd - 1) : M.priceWeek(D, x.id, D.N - 1); if (p > 0) { x.pris = p; x.hvordan = "kurs"; } }
  else if (x.handlet > 0) {
    x.pris = x.handlet; x.hvordan = "gammel";
    // Et fond følger utviklingen i det indeksfondet det regnes som, siden siste handel
    if (a && a.t !== "aksje") { const p = M.priceWeek(D, x.id, M.weekIndex(D, x.dato)), q = M.priceWeek(D, x.id, D.N - 1); if (p > 0 && q > 0) { x.pris *= q / p; x.hvordan = "anslag"; } }
  }
  if (x.pris) x.kr = Math.round(x.pris * x.antall);
  return x;
}
// Pengene du selv har satt inn og tatt ut. Går ikke regnskapet i filen opp, eller er noe ukjent, sier siden det i stedet for å gjette.
function lesStrom(T, c, saldo, kort) {
  const nei = grunn => ({ grunn, flyt: [], utbytte: 0 }), perDag = new Map(), flyttet = new Map(), sum = new Map(); let utbytte = 0;
  if (kort) return nei("Det mangler handler. Enten starter filen etter at du begynte å handle, eller så er det et hull mellom filene. Last ned på nytt med hele perioden.");
  if (!saldo.size) return nei("Filen mangler saldo, så siden kan ikke kontrollere at alt er med.");
  for (const r of T) {
    const ty = c(r, "type").toUpperCase(), b = filTall(c(r, "belop")), k = c(r, "konto"), dag = c(r, "dato").slice(0, 10), papir = !!c(r, "navn");
    if (papir && !(Math.abs(b) > 0) && /INNLEGG|UTTAK|OVERF|FLYTT/.test(ty) && !/SPLITT|BYTTE|FISJON|FUSJON/.test(ty)) { const i = c(r, "isin") || c(r, "navn"), n = Math.abs(filTall(c(r, "antall"))) || 0; flyttet.set(i, (flyttet.get(i) || 0) + (/INNLEGG|\bINN\b/.test(ty) ? n : /UTTAK|\bUT\b/.test(ty) ? -n : NaN)); }
    if (!(Math.abs(b) > 0)) continue;
    if (c(r, "valuta") && c(r, "valuta").toUpperCase() !== "NOK") return nei("Filen har beløp i en annen valuta enn kroner.");
    sum.set(k, (sum.get(k) || 0) + b);
    if (papir) { if (/UTBYTTE/.test(ty) && !/REINVEST/.test(ty)) utbytte += b; continue; }
    if (/INNSKUDD|INNBETAL|UTBETAL|UTTAK|OVERF|TRUSTLY|VIPPS/.test(ty)) perDag.set(dag, (perDag.get(dag) || 0) + b);
    else if (!/AVG|GEBYR|RENTE|SKATT|KURTASJE|FORSIKRING|KOSTNAD|HONORAR/.test(ty)) return nei("Filen har en type transaksjon siden ikke kjenner: «" + c(r, "type") + "».");
  }
  for (const [k, s] of saldo) if (Math.abs((sum.get(k) || 0) - s) > 1) return nei("Beløpene i filen blir ikke det samme som saldoen. Noe mangler, så resultatet ville blitt feil.");
  // Flytting mellom egne kontoer går opp i null når begge kontoene er med
  for (const n of flyttet.values()) if (!(Math.abs(n) < 1e-3)) return nei("Filen har aksjer eller fond som er flyttet inn eller ut. Da vet ikke siden hva du betalte for dem. Har du flyttet dem mellom egne kontoer, legg til filen fra den andre kontoen også.");
  const flyt = [...perDag].filter(x => Math.abs(x[1]) > 0.005).sort((a, b) => a[0].localeCompare(b[0]));
  if (!flyt.some(x => x[1] > 0)) return nei("Filen har ingen innskudd.");
  if (flyt[0][0] < D.uker[0]) return nei("Filen starter før 2008, og siden har ikke kurser så langt tilbake.");
  return { grunn: "", flyt, utbytte };
}
// Avkastning per år når pengene kom inn på ulike tidspunkter (internrente). Gir null når perioden er under ett år eller svaret ikke er entydig.
function internrente(flyt, V, dato) {
  const t = d => (Date.parse(dato) - Date.parse(d)) / 31557600000; if (!(V > 0) || t(flyt[0][0]) < 1) return null;
  const f = r => flyt.reduce((s, x) => s + x[1] * Math.pow(1 + r, Math.max(0, t(x[0]))), 0) - V;
  let lo = -0.95, hi = 3; if (!(f(lo) < 0 && f(hi) > 0)) return null;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
// De samme innskuddene og uttakene, samme uke, i et globalt indeksfond
function sammePengerGlobalt(flyt) {
  const g = M.planIndex(D, D.A.get("GLOBAL").rx, 1, D.cashW); let andeler = 0;
  for (const [d, b] of flyt) { andeler += b / g[M.weekIndex(D, d)]; if (andeler < -1e-9) return null; }
  return andeler * g[D.N - 1];
}
let res = null;   // resultatet av filen. Ligger bare i minnet og forsvinner når siden lastes på nytt.
function renderForlop() {
  const fo = res && res.forlop && !res.forlop.feil ? res.forlop : null, w = $("#h-res-forlop"); w.hidden = !fo;
  if (!fo) { $("#h-res-graf").innerHTML = ""; $("#h-res-forlop-t").textContent = res && res.forlop && res.forlop.feil ? "" : ""; return; }
  const f = fo.f0, dates = D.uker.slice(f), dd = M.maxDD(fo.idx, f, D.N - 1);
  const fallV = Array.from(fo.V.slice(f)).map((v, i) => dd.dd > 0.03 && i + f >= dd.peakT && i + f <= dd.troughT ? v : NaN);
  drawLines($("#h-res-graf"), dates, [{ navn: "Verdien", color: "var(--accent)", v: Array.from(fo.V.slice(f)), strong: true }, { navn: "Satt inn", color: "var(--ref)", v: Array.from(fo.inn.slice(f)), dash: true }, { navn: "Største fall (−" + pct(dd.dd) + ")", color: "var(--neg)", v: fallV, strong: true, bareFinite: true }], { label: "Verdien din uke for uke, fra " + mndNo(D.uker[f]) + " til i dag" });
  resizeObs.observe($("#h-res-graf"));
  $("#h-res-forlop-t").textContent = "Regnet uke for uke fra handlene og saldoen i filen." + (dd.dd > 0.0005 ? " Det største fallet, " + pct(dd.dd) + " fra " + mndNo(D.uker[dd.peakT]) + " til " + mndNo(D.uker[dd.troughT]) + ", er rødt. Innskudd og uttak er holdt utenfor fallet, så linjen kan se flatere ut enn tallet." : "") + forlopMerk(fo);
}
const forlopMerk = fo => (fo.brukP ? " Aksjene følger ukekursene, rettet mot kursen du handlet til." : "") + (fo.anslag ? " Fond er anslått fra kursen ved siste handel og hvor mye indeksen har endret seg siden." : "");
function renderRes() {
  $("#h-res").hidden = !res; renderForlop(); if (!res) { for (const x of ["ut", "b", "calc", "hint", "gammel"]) $("#h-res-" + x).textContent = ""; $("#h-res-v").value = ""; $("#h-res-mer").open = false; return; }
  const ut = $("#h-res-ut"), felt = $("#h-res-felt"), hint = $("#h-res-hint"), mer = $("#h-res-mer"), under = $("#h-res-b"), gml = $("#h-res-gammel"), g = res.grunn;
  felt.hidden = mer.hidden = !!g;
  if (g) { ut.innerHTML = '<p class="empty">Dette kan ikke regnes ut fra filen. ' + esc(g) + "</p>"; hint.textContent = under.innerHTML = ""; gml.hidden = true; return; }
  const V = res.egen > 0 ? res.egen : res.V, inn = res.flyt.reduce((s, x) => s + Math.max(0, x[1]), 0), uttak = inn - res.flyt.reduce((s, x) => s + x[1], 0), netto = inn - uttak, G = V - netto, B = res.B;
  const nå = D.meta.oppdatert, rDu = internrente(res.flyt, V, nå), rB = B > 0 ? internrente(res.flyt, B, nå) : null, mx = Math.max(netto, V, B || 0, 1);
  const rad = (navn, v, farge) => '<div class="res-rad"><span>' + navn + '</span><span><i style="width:' + (100 * Math.max(0, v) / mx).toFixed(1) + "%;background:var(--" + farge + ')"></i></span><b>' + kr(v) + "</b></div>";
  const d = B > 0 ? V - B : 0, likt = Math.abs(d) < 0.01 * mx, usikker = !(res.egen > 0) && res.anslag > 0.25;
  ut.innerHTML = '<p class="res-svar">' + (Math.abs(G) < 1 ? "Du er i null" : "Du har " + (G > 0 ? "tjent " : "tapt ") + (usikker ? "rundt " : "") + '<span class="' + gc(G) + '">' + kr(Math.abs(G)) + "</span>") + '</p><p class="hero-sub">Siden ' + esc(dateNo(res.flyt[0][0])) + (rDu != null ? ". Det er " + (usikker ? "omtrent " : "") + mpct(rDu) + " i året" : "") + '. Før skatt.</p><p class="hint" style="margin-top:6px">Gjelder filene du hentet. Endrer du beløpene i listen for hånd, endres ikke dette svaret.</p>';
  under.innerHTML = '<div class="res-rader">' + rad(uttak > 0 ? "Satt inn, minus det du tok ut" : "Det du har satt inn", netto, "ref") + rad("Det du har nå", V, "accent") + (B > 0 ? rad("Samme penger i globalt indeksfond", B, "fond") : "") + "</div>" +
    (B > 0 ? '<p class="verdict">' + (usikker ? "Dette er usikkert til du skriver inn totalen. " : "") + (likt ? (usikker ? "Med anslagene har du" : "Du har") + " gjort det omtrent like bra som et globalt indeksfond." : (usikker ? "Med anslagene ser det ut til at du hadde hatt" : "Med et globalt indeksfond hadde du hatt") + " rundt <b>" + kr(Math.abs(d)) + (d > 0 ? " mindre" : " mer") + "</b>" + (usikker ? " med et globalt indeksfond." : ".")) + (rB != null ? " Fondet ga " + mpct(rB) + " i året for de samme innskuddene. Det er regnet med dine innskudd og datoene deres, så det blir et annet tall enn fondets egen avkastning per år under «Vis flere tall om det du eier». Kom mye inn etter at fondet hadde steget mye, blir tallet lavere." : "") + " Det sier ikke hvem som gjør det best framover.</p>" : '<p class="verdict">Du har tatt ut mer enn et globalt indeksfond hadde hatt igjen, så de to kan ikke sammenlignes.</p>');
  hint.innerHTML = res.egen > 0 ? "Regnet med totalen du skrev inn. Tøm feltet for å bruke anslaget på " + kr(res.V) + "." :
    (res.anslag > 0.005 ? "<b>" + pct(res.anslag) + " av verdien er anslag.</b> " + (res.indeks ? "Fondene følger en indeks fra sist du handlet, så de ser likere ut som indeksen enn de er. " : "") + (res.gammel ? "Papirer siden ikke har kurs for, står med prisen du sist handlet til. " : "") + "Skriv inn totalen fra banken, med penger på kontoen, så blir svaret riktig." : "Stemmer ikke summen med banken? Skriv inn totalen du ser der, med penger på kontoen.");
  gml.hidden = !((Date.parse(nå) - Date.parse(res.siste)) / 864e5 > 7);
  gml.textContent = gml.hidden ? "" : "Filen går bare til " + dateNo(res.siste) + ". Har du satt inn eller tatt ut penger etter det, blir svaret feil. Last ned filen på nytt før du skriver inn totalen.";
  $("#h-res-calc").innerHTML = "<p>Satt inn " + kr(inn) + (uttak > 0 ? ", tatt ut " + kr(uttak) : "") + ". Verdt nå " + kr(V) + ". Forskjellen er " + skr(G) + ".</p>" + (res.utbytte > 0 ? "<p>Utbytte på " + kr(res.utbytte) + " er med i tallet.</p>" : "") +
    "<p>Sammenligningen legger hvert innskudd i et globalt indeksfond samme uke, og tar ut like mye som deg. Utbytte og fondets kostnader er med. Alle fond og aksjer i filen er med, også de du fjernet krysset for.</p><p>Prosenten per år tar hensyn til når pengene kom inn. Handler etter " + esc(dateNo(res.siste)) + " er ikke med. Resultatet lagres ikke. Det forsvinner når siden lastes på nytt.</p>";
}
/* ---------- Det ekte forløpet: det du faktisk eide, uke for uke ---------- */
// Som tellOpp, men gir antallet etter hver dag: [[dag, antall], ...]
function tellSteg(L) {
  let q = null; const ut = [];
  for (let i = 0; i < L.length;) {
    const dag = L[i].dag, x = []; while (i < L.length && L[i].dag === dag) x.push(L[i++]);
    const h = x.filter(e => e.n || e.fri); if (!h.length && q == null) { const e = x.find(e => e.tot > 0); if (e) q = e.tot; }
    while (h.length) { const j = h.findIndex(e => !isFinite(e.tot) || Math.abs((q || 0) + e.n - e.tot) < 1e-3), e = h.splice(Math.max(0, j), 1)[0]; q = isFinite(e.tot) ? e.tot : (q || 0) + e.n; }
    ut.push([dag, q || 0]);
  }
  return ut;
}
// Antallet summert over kontoene, dag for dag
function slaaSteg(lister) {
  const ev = []; lister.forEach((L, k) => L.forEach(([d, q]) => ev.push([d, k, q]))); ev.sort((a, b) => a[0].localeCompare(b[0]));
  const naa = lister.map(() => 0), ut = [];
  for (let i = 0; i < ev.length;) { const d = ev[i][0]; while (i < ev.length && ev[i][0] === d) { naa[ev[i][1]] = ev[i][2]; i++; } ut.push([d, naa.reduce((a, b) => a + b, 0)]); }
  return ut;
}
// Verdien hver uke = saldoen på kontoen + antall × kurs for hvert papir.
// Aksjer med egne kurser følger ukekursene (justert for utbytte). Fond, «Annen aksje» og aksjer med splitt følger kursen fra siste handel,
// ganget med hvor mye indeksen har endret seg siden. Gir null når noe mangler, og sier fra når sluttverdien ikke stemmer med filen.
function byggForlop(x) {
  const F = x.forlop, s = x.strom; if (!F || !s || s.grunn || !s.flyt.length) return null;
  const N = D.N, f0 = M.weekIndex(D, s.flyt[0][0]); if (f0 > N - 14) return null;
  const pap = [];
  for (const p of F.pos) {
    const r = x.rader.find(y => y.key === p.key) || { id: p.id, navn: p.navn }, a = D.A.get(r.id); if (!a) return { feil: "Siden kjenner ikke alle fondene og aksjene i filen." };
    const brukP = a.t === "aksje" && !a.syntetisk && a.p && !p.splitt;
    const anker = p.anker.slice().sort((u, v) => u.g.localeCompare(v.g)); if (!brukP && !anker.length) return { feil: "Siden finner ikke kursen for " + r.navn + "." };
    // Ukekursene er justert for utbytte og er derfor lavere enn det du betalte før et utbytte. Forholdet mellom kursen i filen og
    // den justerte kursen måles ved hver handel, og går jevnt over til 1 i dag (da er de like).
    let kp = null;
    if (brukP) { kp = anker.map(an => { const t = M.weekIndex(D, an.d); return [t, an.k / a.p[t]]; }).filter(x => isFinite(x[1]) && x[1] > 0.5 && x[1] < 2).sort((u, v) => u[0] - v[0]); kp.push([N - 1, 1]); }
    pap.push({ steg: slaaSteg(p.konto.map(tellSteg)), a, brukP, kp, anker, I: brukP ? null : M.planIndex(D, a.rx, 1, D.cashW), si: -1, ai: -1 });
  }
  const kev = F.kont.slice().sort((u, v) => u[0].localeCompare(v[0])), V = new Float64Array(N), Fl = new Float64Array(N);
  let ki = 0, kum = F.start;
  for (let t = f0; t < N; t++) {
    const dag = D.uker[t];
    while (ki < kev.length && kev[ki][0] <= dag) kum += kev[ki++][1];
    let v = kum;
    for (const pp of pap) {
      while (pp.si + 1 < pp.steg.length && pp.steg[pp.si + 1][0] <= dag) pp.si++;
      const q = pp.si >= 0 ? pp.steg[pp.si][1] : 0; if (!(q > 1e-9)) continue;
      let px;
      if (pp.brukP) { const k = pp.kp; let j = 0; while (j + 1 < k.length && k[j + 1][0] <= t) j++; const c = j + 1 < k.length && k[j + 1][0] > k[j][0] && t >= k[j][0] ? k[j][1] + (k[j + 1][1] - k[j][1]) * (t - k[j][0]) / (k[j + 1][0] - k[j][0]) : k[Math.min(j, k.length - 1)][1]; px = pp.a.p[t] * c; }
      else { while (pp.ai + 1 < pp.anker.length && pp.anker[pp.ai + 1].g <= dag) pp.ai++; const an = pp.anker[Math.max(0, pp.ai)]; px = an.k * pp.I[t] / pp.I[M.weekIndex(D, an.d)]; }
      if (!(px > 0)) return { feil: "Det mangler kurser for en del av perioden." };
      v += q * px;
    }
    V[t] = v;
  }
  for (const [d, b] of s.flyt) Fl[Math.max(f0, M.weekIndex(D, d))] += b;
  const idx = new Float64Array(N), inn = new Float64Array(N); idx[f0] = 1; inn[f0] = Fl[f0];
  for (let t = f0 + 1; t < N; t++) { idx[t] = V[t - 1] > 0 ? idx[t - 1] * (V[t] - Fl[t]) / V[t - 1] : idx[t - 1]; inn[t] = inn[t - 1] + Fl[t]; }
  // Endrer verdien seg mer enn halvparten på én uke etter at innskudd og uttak er trukket fra, mangler det noe i regnestykket
  for (let t = f0 + 1; t < N; t++) if (!(idx[t] > 0) || V[t - 1] > 1000 && Math.abs(idx[t] / idx[t - 1] - 1) > 0.5) return { feil: "Verdien hopper for mye i uken som slutter " + dateNo(D.uker[t]) + ". Da mangler det noe i filen eller i kursene." };
  const fil = x.rader.reduce((a, y) => a + y.kr, 0) + x.kontRa, avvik = fil > 0 ? Math.abs(V[N - 1] - fil) / fil : 1;
  if (!(avvik < 0.1)) return { feil: "Verdien siden regner seg fram til (" + kr(V[N - 1]) + "), er for langt unna verdien fra filen (" + kr(fil) + ")." };
  return { f0, V, idx, inn, avvik, brukP: pap.some(p => p.brukP), anslag: pap.some(p => !p.brukP) };
}

function lagRes(x) {
  if (!x.strom) return null; const mangler = x.rader.some(y => !(y.kr > 0)), V = x.rader.reduce((s, y) => s + y.kr, 0) + x.kontRa, s = x.strom;
  const finnes = h => x.rader.some(y => !y.egen && y.hvordan === h), usikre = x.rader.reduce((a, y) => a + (!y.egen && (y.hvordan === "anslag" || y.hvordan === "gammel") ? y.kr : 0), 0);
  return { grunn: s.grunn || (mangler ? "Et fond eller en aksje mangler beløp." : ""), flyt: s.flyt, utbytte: s.utbytte, V, anslag: V > 0 ? usikre / V : 0, indeks: finnes("anslag"), gammel: finnes("gammel"), B: s.grunn ? null : sammePengerGlobalt(s.flyt), siste: x.siste, egen: 0, forlop: s.grunn ? null : byggForlop(x) };
}
/* ---------- Filmen med det du eier ---------- */
let hfilm = null, hfilmKey = "", hfilmObs = null, hfilmStart = false;
function holdFilm(ids, w, a, idx, total) {
  $("#h-film").hidden = !ids.length; if (!ids.length) { for (const x of ["", "-kr", "-dato", "-txt", "-sub", "-note"]) $("#hfilm" + x).textContent = ""; if (hfilm) { hfilm.gar = false; cancelAnimationFrame(hfilm.raf); } hfilm = null; hfilmKey = ""; hfilmStart = false; return; }
  const key = [ids.join(), w.map(x => x.toFixed(6)).join(), a.toFixed(6), D.meta.oppdatert].join("|");
  if (hfilm && hfilmKey === key) { if (!hfilm.gar) filmTegn(hfilm); }
  else {
    if (hfilm) { hfilm.gar = false; cancelAnimationFrame(hfilm.raf); }
    hfilmKey = key; hfilm = lagFilm("hfilm", verdier(idx, EKS, 0), PLAN_SEK, ""); const siste = hfilm.v[D.N - 1];
    $("#hfilm-sub").textContent = kr(EKS) + " i januar 2008, fordelt slik du har det i dag. Bare et eksempel: beløpet ditt er ikke med.";
    hfilm.slutt = "Beløpet hadde blitt til <b>" + kr(siste) + '</b>. På det verste falt verdien <span class="fallt">' + fallPct(hfilm.verst) + "</span>. Før kostnader og skatt. Det sier ikke hva som skjer videre.";
    $("#hfilm").setAttribute("aria-label", "Det du eier, fra januar 2008 til " + mndNo(D.meta.oppdatert) + ": " + kr(siste) + " til slutt, og største fall " + fallPct(hfilm.verst) + "." + (hfilm.fall.length ? " Store fall underveis: " + fallTekst(hfilm) + "." : ""));
    const n = $("#hfilm-note"), aksjer = ids.some(id => D.A.get(id).t === "aksje" && id !== "ANNEN");
    n.textContent = (aksjer ? "Aksjene er valgt i dag, og da vet man hvem som klarte seg. Derfor ser tallet bedre ut enn det trolig hadde blitt. " : "") + kursNote(ids) + (hfilm.fall.some(f => f.kjent) ? " Fallene i grafen regnes fra toppen rett før hvert fall. Krisene i listen over har faste datoer, så tallene kan være litt ulike." : ""); n.hidden = !n.textContent;
    if (!hfilmObs) { hfilmObs = new ResizeObserver(() => { if (hfilm && !hfilm.gar) filmTegn(hfilm); }); hfilmObs.observe($("#hfilm")); }
    filmSlutt(hfilm);
  }
  if (hfilmStart) { hfilmStart = false; filmVedSyn(hfilm, "sjekk"); }
}
/* ---------- Hvor i verden pengene er ---------- */
function renderLand(ids, amounts) {
  const s = { NORGE: 0, USA: 0, VERDEN: 0 }; ids.forEach((id, i) => { const x = D.A.get(id); if (x.t === "rente") return; s[x.t === "aksje" || id === "NORGE" ? "NORGE" : id === "USA" ? "USA" : "VERDEN"] += amounts[i]; });
  const T = s.NORGE + s.USA + s.VERDEN; $("#h-land").hidden = !(T > 0); if (!(T > 0)) return;
  const n = s.NORGE / T, u = s.USA / T, mer = 2 * s.NORGE - T;
  $("#h-land-ut").innerHTML = segBar([{ navn: "Norge", c: "land-no", v: n, kr: s.NORGE }, { navn: "USA", c: "land-us", v: u, kr: s.USA }, { navn: "Hele verden", c: "land-ve", v: s.VERDEN / T, kr: s.VERDEN }].filter(p => p.v > 0)) +
    (n > 0.5 ? note("Omtrent " + pct(n) + " av fond- og aksjepengene er i Norge, som er en liten del av verdens aksjemarked. Går det dårlig her hjemme, kan det meste falle samtidig." + (mer >= 100 ? " Med " + kr(Math.ceil(mer / 100) * 100) + " til i et globalt fond hadde Norge vært halvparten." : "")) :
     u > 0.5 ? note("Omtrent " + pct(u) + " av fond- og aksjepengene er i et rent USA-fond." + (s.VERDEN > 0 ? " Globale fond har også mye i USA, så den ekte andelen er høyere." : "")) : "") +
    '<p class="plain-note">Andelene er av fond- og aksjepengene, uten sparekontoen. Omtrentlig. Aksjer på Oslo Børs regnes som norske, og fond regnes etter typen du har valgt.' + (s.VERDEN > 0 && !(u > 0.5) ? " Et globalt fond har selv mye i USA." : "") + (ids.includes("RENTE") ? " Rentefond er ikke med her." : "") + "</p>";
}
// Leser én fil til rader med faste navn. Transaksjoner kommer ut med eldste først.
const IMP_FELT = { navn: ["verdipapir", "navn", "instrument", "name", "security"], type: ["transaksjonstype", "type", "transaksjon"], dato: ["bokføringsdag", "handelsdag", "dato", "date"], isin: ["isin"], kode: ["ticker", "symbol"],
  antall: ["antall", "beholdning", "quantity"], total: ["totalt antall"], belop: ["beløp"], kurs: ["kurs"], saldo: ["saldo"], konto: ["portefølje", "konto"], mak: ["makuleringsdato"], id: ["id"], verdi: ["verdi nok", "markedsverdi nok", "markedsverdi", "verdi"] };
const isoDato = s => s.replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?!\d)/, (x, d, m, y) => d > 0 && d < 32 && m > 0 && m < 13 ? y + "-" + m.padStart(2, "0") + "-" + d.padStart(2, "0") : x);
// Når alle handlene er fra samme dag, viser saldoen hvilken vei filen går: saldo = forrige saldo + beløp. Ellers brukes Id.
function bakvendt(T) {
  let fram = 0, bak = 0; const sist = new Map(), tall = (r, k) => filTall(r[k]) || 0;
  for (const r of T) { if (!isFinite(filTall(r.saldo))) continue; const f = sist.get(r.konto); sist.set(r.konto, r); if (!f) continue;
    const d = tall(r, "saldo") - tall(f, "saldo"); if (Math.abs(d - tall(r, "belop")) < 0.02) fram++; if (Math.abs(d + tall(f, "belop")) < 0.02) bak++; }
  return fram !== bak ? bak > fram : +T[0].id > +T[T.length - 1].id;
}
const IMP_RADER = 50000, linjer = t => (String(t).match(/\n/g) || []).length;   // høyst 50 000 linjer, også alle filene til sammen
function lesFil(tekst) {
  const R = csvRader(tekst), finn = (H, navn) => { for (const n of navn) { const i = H.indexOf(n); if (i >= 0) return i; } return -1; };
  let h = -1, H = []; for (let i = 0; i < Math.min(R.length, 15); i++) { const x = R[i].map(y => y.toLowerCase()); if (finn(x, IMP_FELT.navn) >= 0) { h = i; H = x; break; } }
  if (h < 0) throw new Error("kolonner");
  if (R.length - h - 1 > IMP_RADER) throw new Error("rader");   // tellingen per dag blir treg med svært mange linjer
  const K = {}; for (const f in IMP_FELT) K[f] = finn(H, IMP_FELT[f]);
  K.valuta = K.belop >= 0 && H[K.belop + 1] === "valuta" ? K.belop + 1 : -1;
  const rader = R.slice(h + 1).map(r => { const o = {}; for (const f in K) o[f] = K[f] >= 0 ? r[K[f]] || "" : ""; o.dato = isoDato(o.dato); return o; });
  if (K.type >= 0 && K.dato >= 0 && K.antall >= 0) {
    const T = rader.filter(r => /^\d{4}-\d{2}-\d{2}/.test(r.dato)); if (!T.length) throw new Error(rader.some(r => /\d/.test(r.dato)) ? "dato" : "tom");
    const a = T[0].dato, b = T[T.length - 1].dato; if (a > b || a === b && bakvendt(T)) T.reverse();   // Nordnet skriver nyeste øverst
    return { handler: T.map((r, i) => [r, i]).sort((a, b) => a[0].dato.localeCompare(b[0].dato) || a[1] - b[1]).map(x => x[0]) };
  }
  if (K.verdi < 0 && K.antall < 0) throw new Error("kolonner");
  const L = rader.filter(r => r.navn && (filTall(r.antall) > 0 || filTall(r.verdi) > 0)); if (!L.length) throw new Error("tom");
  return { liste: L };
}
// Slår sammen handler fra flere filer. Samme handel i to filer telles én gang, men to like handler i samme fil er to handler.
// Filene kan ha ulike kolonner. Derfor sammenlignes feltene som alltid er der, og så Id, eller kurs og saldo når begge linjene har det.
const radTall = s => { const n = filTall(s); return n ? String(Math.round(n * 1e6) / 1e6) : ""; };
const radNokkel = r => [r.dato.slice(0, 10), r.type.toUpperCase(), r.navn.toLowerCase(), radTall(r.antall), radTall(r.belop)].join("|");
const sammeRad = (a, b) => a.id && b.id ? a.id === b.id : (a.mak || b.mak ? ["kurs"] : ["kurs", "saldo"]).every(f => !a[f] || !b[f] || radTall(a[f]) === radTall(b[f]));
function slaaSammen(filer) {
  // Filer uten konto leses sist. De hører til kontoen de deler minst én linje med. Deler de ingen, er de en egen konto.
  const L = filer.map((T, nr) => ({ T, nr, slutt: T[T.length - 1].dato, uten: !T.some(r => r.konto) })).sort((a, b) => a.uten - b.uten || a.slutt.localeCompare(b.slutt));
  const ut = [], reg = new Map(), EGEN = "\n"; let dobbelt = 0, utenKonto = false;   // EGEN: kan ikke stå først i et kontonavn fra en fil
  for (const { T, nr, slutt, uten } of L) {
    const rader = T.map(r => Object.assign({}, r, { nokkel: radNokkel(r), sett: nr, slutt })), like = r => (reg.get(r.nokkel) || []).filter(u => sammeRad(u, r));
    if (uten) {
      const treff = new Map(); for (const r of rader) for (const k of new Set(like(r).map(u => u.konto))) treff.set(k, (treff.get(k) || 0) + 1);
      const valg = [...treff].sort((a, b) => a[0].startsWith(EGEN) - b[0].startsWith(EGEN) || b[1] - a[1]); let konto = valg.length ? valg[0][0] : EGEN + nr;
      const f = rader.find(r => isFinite(filTall(r.saldo)));
      if (!valg.length && f) {
        const start = filTall(f.saldo) - (filTall(f.belop) || 0), sist = new Map();
        for (const u of ut) if (isFinite(filTall(u.saldo)) && u.dato.slice(0, 10) <= f.dato.slice(0, 10)) { const s = sist.get(u.konto); if (!s || u.dato.slice(0, 10) >= s.dato.slice(0, 10)) sist.set(u.konto, u); }
        const kandidat = [...sist].filter(([k, u]) => Math.abs(filTall(u.saldo) - start) <= 1 && Math.abs(start) > 0.5);
        if (kandidat.length === 1) { konto = kandidat[0][0]; if (!utenKonto) utenKonto = "saldo"; }
      }
      for (const u of ut) if (u.konto.startsWith(EGEN) && treff.has(u.konto)) u.konto = konto;
      for (const r of rader) r.konto = konto;
    }
    for (const r of rader) {
      const u = like(r).find(u => u.sett !== nr && (uten || u.konto === r.konto));
      if (!u) { ut.push(r); if (!reg.has(r.nokkel)) reg.set(r.nokkel, []); reg.get(r.nokkel).push(r); continue; }
      dobbelt++; u.sett = nr; if (uten) utenKonto = "like"; if (r.mak) u.mak = r.mak;
      for (const f of ["id", "isin", "kode", "kurs", "valuta", "total", "saldo"]) if (r[f] && (!u[f] || slutt >= u.slutt)) u[f] = r[f];
      if (slutt > u.slutt) u.slutt = slutt;
    }
  }
  const merke = r => r.id + "|" + r.konto + "|" + r.nokkel, bort = new Set(ut.filter(r => r.mak && r.id).map(merke));
  const T = ut.filter(r => !r.mak && !bort.has(merke(r))).map((r, i) => [r, i]).sort((a, b) => a[0].dato.slice(0, 10).localeCompare(b[0].dato.slice(0, 10)) || a[1] - b[1]).map(x => x[0]);
  // Mangler ISIN i én av filene, brukes det samme papiret fra en annen fil
  const isin = new Map(); for (const r of T) if (r.navn && r.isin) isin.set(r.navn, isin.has(r.navn) && isin.get(r.navn) !== r.isin ? "" : r.isin);
  for (const r of T) if (r.navn && !r.isin) r.isin = isin.get(r.navn) || "";
  return { T, dobbelt, utenKonto };
}
// Teller antallet dag for dag og kontrollerer det mot «Totalt antall». Stemmer det ikke, mangler det handler.
// Rekkefølgen innen én dag kan være tilfeldig, så linjene tas i den rekkefølgen som går opp. Splitt og bytte retter bare antallet.
function tellOpp(L) {
  let q = null, hull = false;
  for (let i = 0; i < L.length;) {
    const dag = L[i].dag, x = []; while (i < L.length && L[i].dag === dag) x.push(L[i++]);
    const h = x.filter(e => e.n || e.fri); if (!h.length && q == null) { const e = x.find(e => e.tot > 0); if (e) { q = e.tot; hull = true; } }
    while (h.length) {
      const j = h.findIndex(e => !isFinite(e.tot) || Math.abs((q || 0) + e.n - e.tot) < 1e-3), e = h.splice(Math.max(0, j), 1)[0];
      if (j < 0 && (!e.fri || q == null && e.tot > 0)) hull = true; q = isFinite(e.tot) ? e.tot : (q || 0) + e.n;
    }
  }
  return { antall: q || 0, hull };
}
function lesBeholdning(tekster) {
  const lest = [].concat(tekster).map(x => typeof x === "string" ? lesFil(x) : x), hf = lest.filter(x => x.handler).map(x => x.handler), lf = lest.filter(x => x.liste).map(x => x.liste);
  const c = (r, k) => r[k] || "", pos = new Map(); const kev = []; let startKont = 0, kont = 0, harKont = false, kort = false, siste = "", pengestrom = null, dobbelt = 0, utenKonto = false;
  const papir = (r, liste) => { const key = (liste ? "liste|" : "") + (c(r, "isin") || c(r, "navn")); if (!pos.has(key)) pos.set(key, { key, navn: c(r, "navn"), isin: c(r, "isin"), kode: c(r, "kode"), antall: 0, kr: null, pris: null, kurs: null, dato: "", hele: 0, brok: false, fondstype: false, konto: new Map(), anker: [] }); return pos.get(key); };
  if (hf.length) {
    const s = slaaSammen(hf), T = s.T; dobbelt = s.dobbelt; utenKonto = s.utenKonto; if (!T.length) throw new Error("tom"); siste = c(T[T.length - 1], "dato").slice(0, 10);
    const saldo = new Map(), bok = new Map(); let splitt = [];   // splitt: halve splitter og bytter samme dag, så prisen kan følge med uansett hva som står først
    for (const r of T) {
      const s = filTall(c(r, "saldo")); if (isFinite(s)) { saldo.set(c(r, "konto"), s); harKont = true; }
      const bk = bok.get(c(r, "konto")) || { sum: 0, inn: null }; bok.set(c(r, "konto"), bk); bk.sum += filTall(c(r, "belop")) || 0; if (isFinite(s) && bk.inn == null) bk.inn = s - bk.sum;
      { const bl = filTall(c(r, "belop")); if (isFinite(bl) && bl) kev.push([c(r, "dato").slice(0, 10), bl]); }   // til forløpet: kontantene dag for dag
      const n = Math.abs(filTall(c(r, "antall"))); if (!c(r, "navn") || !(n > 0)) continue;
      const ty = c(r, "type").toUpperCase(), p = papir(r), konto = c(r, "konto"), tot = filTall(c(r, "total")), dag = c(r, "dato").slice(0, 10); p.navn = c(r, "navn"); if (/FOND/.test(ty)) p.fondstype = true;
      const fortegn = /SALG|SOLGT|UTTAK/.test(ty) ? -1 : /KJ[ØO]P|INNLEGG|FISJON IN|TILDEL|TEGNING|INNL[ØO]S IN|REINVEST/.test(ty) ? 1 : /INNL[ØO]S|MAKULER/.test(ty) ? -1 : 0;
      if (!p.konto.has(konto)) p.konto.set(konto, []); p.konto.get(konto).push({ dag, n: fortegn * n, tot, fri: /SPLITT|\bBYTTE|FISJON|FUSJON|MAKUL/.test(ty) });
      const b = Math.abs(filTall(c(r, "belop")));
      if (/KJ[ØO]P|SALG|SOLGT|REINVEST/.test(ty) && b > 0) { const ku = filTall(c(r, "kurs")); p.pris = b / n; p.kurs = ku > 0 ? ku : p.pris; p.dato = dag; p.anker.push({ g: dag, d: dag, k: p.kurs }); if (Math.abs(n - Math.round(n)) > 1e-6) p.brok = true; else p.hele++; }
      if (/INNLEGG|UTTAK/.test(ty) && /SPLITT|BYTTE/.test(ty)) {
        splitt = splitt.filter(x => x.dag === dag); const ny = { inn: /INNLEGG/.test(ty), p, n, konto, dag, pris: p.pris, kurs: p.kurs, dato: p.dato }, par = splitt.filter(x => x.inn !== ny.inn && x.konto === konto);
        const m = par.find(x => x.p === p) || par.find(x => navnNorm(x.p.navn) === navnNorm(p.navn)) || par[0];
        if (!m) splitt.push(ny);
        else { splitt.splice(splitt.indexOf(m), 1); const u = ny.inn ? m : ny, i = ny.inn ? ny : m; if (u.pris && i.p.splitt !== dag) { i.p.pris = u.pris * u.n / i.n; i.p.kurs = u.kurs * u.n / i.n; i.p.dato = u.dato; i.p.splitt = dag; i.p.anker.push({ g: dag, d: u.dato, k: i.p.kurs }); } }
      }
    }
    for (const p of pos.values()) p.antall = [...p.konto.values()].reduce((a, L) => { const t = tellOpp(L); if (t.hull) kort = true; return a + t.antall; }, 0);
    // Går regnskapet først opp med penger som sto der før den første linjen, starter filen for sent
    for (const [k, b] of bok) if (Math.abs(b.inn || 0) > 1 && Math.abs(saldo.get(k) - b.sum - b.inn) <= 1) kort = true;
    kont = [...saldo.values()].reduce((a, b) => a + b, 0); startKont = [...bok.values()].reduce((a, b) => a + (b.inn || 0), 0);
    pengestrom = lf.length ? { grunn: "En av filene er en liste over det du eier, uten handler. Da vet ikke siden hva du har satt inn.", flyt: [], utbytte: 0 } : lesStrom(T, c, saldo, kort);
    if (/blir ikke det samme som saldoen/.test(pengestrom.grunn)) kort = true;
  }
  // Beholdningslister: én linje per papir
  for (const L of lf) for (const r of L) { const n = filTall(c(r, "antall")), v = filTall(c(r, "verdi")), p = papir(r, true); p.antall += n > 0 ? n : 0; if (v > 0) p.kr = (p.kr || 0) + v; }
  const ut = [];
  for (const p of pos.values()) {
    if (!(p.antall > 1e-6) && !(p.kr > 0)) continue;
    const f = finnPapir(p.navn, p.kode, p.fondstype || p.brok || Math.abs(p.antall - Math.round(p.antall)) > 1e-3 ? "fond" : p.hele ? "aksje" : "");
    ut.push(impVerdi({ key: p.key, navn: p.navn, antall: p.antall, id: f.id || (f.fond ? "GLOBAL" : "ANNEN"), fond: f.fond, gjett: !f.id, filKr: p.kr, handlet: p.pris, betalt: p.kurs, dato: p.dato, med: true }));
  }
  if (!ut.length && !(kont > 0)) throw new Error("tom");
  ut.sort((a, b) => b.kr - a.kr);
  // Alle papirene, også de som er solgt: de var en del av verdien mens du eide dem
  const forlop = hf.length && !lf.length ? { pos: [...pos.values()].map(p => { const f = finnPapir(p.navn, p.kode, p.fondstype || p.brok ? "fond" : p.hele ? "aksje" : ""); return { key: p.key, navn: p.navn, id: f.id || (f.fond ? "GLOBAL" : "ANNEN"), konto: [...p.konto.values()], anker: p.anker, splitt: p.splitt }; }), kont: kev, start: startKont } : null;
  return { forlop, rader: ut, kont: harKont && kont > 0 ? Math.round(kont) : 0, medKont: true, kort, siste, kontRa: kont, strom: pengestrom, dobbelt, utenKonto, toLister: hf.length > 0 && lf.length > 0 || lf.length > 1 };
}
let imp = null, impNr = 0;
const NF2 = new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 2 });
const NF4 = new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 4 });
// Meldingen står i kortet når det er åpent, ellers under «Velg filer»
function impFeil(t) { const e = $("#imp-err"), foran = imp ? $("#imp-mer").parentNode : $("#imp-velg"); if (foran.nextElementSibling !== e) foran.after(e); e.textContent = t; e.hidden = !t; if (t) { const b = e.getBoundingClientRect(); if (b.top < 0 || b.bottom > innerHeight) e.scrollIntoView({ block: "nearest" }); } }
const IMP_MAKS = 20;
let impFiler = [];   // filene som er åpne nå. Ligger bare i minnet til du trykker «Bruk disse» eller «Avbryt».
// Velger du filer to ganger raskt, leses de etter tur. Lukker du kortet imens, droppes resten.
let impKo = Promise.resolve(), impVent = 0, impObs = [];

/* ---------- PDF fra Nordnet ----------
   PDF-en har én side per hendelse: sluttsedler (kjøp og salg) og kontohendelser (innskudd, premie, kostnader, utbytte …).
   Hver side gjøres om til én linje i samme format som CSV-filen, og så leses den akkurat som en CSV.
   pdf.js (Mozilla, i mappen pdfjs/) hentes først når noen velger en PDF, så siden ellers ikke blir tyngre. */
const PDF_MAKS = 30e6, PDF_SIDER = 3000;
let pdfjsLast = null;
function pdfjs() {
  if (!pdfjsLast) {
    pdfjsLast = import(new URL("pdfjs/pdf.min.js", document.baseURI).href).then(m => { m.GlobalWorkerOptions.workerSrc = new URL("pdfjs/pdf.worker.min.js", document.baseURI).href; return m; });
    pdfjsLast.catch(() => { pdfjsLast = null; });
  }
  return pdfjsLast;
}
const PDF_ANT = "\\d+(?: \\d{3})*(?:,\\d+)?", PDF_PRIS = "\\d+(?: \\d{3})*,\\d+";   // antall kan stå uten mellomrom (12500); prisen har alltid desimaler
// Én side → én linje (eller null hvis siden ikke er en hendelse siden kjenner igjen)
function pdfSide(t) {
  t = String(t).replace(/[\u00a0\u202f\t]/g, " ");
  const dag = navn => { const m = new RegExp(navn + ":\\s*(\\d{2})\\.(\\d{2})\\.(\\d{4})").exec(t); return m ? m[3] + "-" + m[2] + "-" + m[1] : ""; };
  const konto = (/Portef(?:ø|o)lje:\s*(\d+)/.exec(t) || [])[1] || "", rens = x => String(x).replace(/[;"\r\n]/g, " ").replace(/\s+/g, " ").trim();
  if (/SLUTTSEDDEL/.test(t)) {
    const kj = /har vi kj(?:ø|o)pt/i.test(t), so = /har vi solgt/i.test(t); if (kj === so) return null;
    const p = /\(?ISIN\s+([A-Z]{2}[A-Z0-9]{9}\d)\)?\s*-\s*([^\n]+)/.exec(t);   // «ISIN NO… - Navn» eller «KODE (ISIN NO…) - Navn»
    const a = new RegExp("Antall\\s+Pris\\s+Valuta\\s+Marked\\s+Tid(?:\\s+Handelstype)?\\s+(" + PDF_ANT + ")\\s+(" + PDF_PRIS + ")\\s+([A-Z]{3})").exec(t);
    const sum = /(?:Å betale|Til gode)\s*\(NOK\)\s*(\d{1,3}(?: \d{3})*,\d+)/.exec(t) || /(?:Å betale|Til gode)\s*\([A-Z]{3}\)\s*(\d{1,3}(?: \d{3})*,\d+)/.exec(t);
    const d = dag("Handelsdag") || dag("Oppgjørsdag"); if (!p || !a || !sum || !d) return null;
    // Handler i utenlandsk valuta (for eksempel USD): prisen regnes om til kroner med valutakursen på sluttseddelen. Beløpet står alltid i NOK.
    let kurs = a[2]; if (a[3] !== "NOK") { const v = new RegExp("Valutakurs\\s+" + a[3] + "\\s*/\\s*NOK\\s+(\\d+(?:,\\d+)?)").exec(t), x = v ? filTall(a[2]) * filTall(v[1]) : NaN; kurs = x > 0 ? String(Math.round(x * 1e4) / 1e4).replace(".", ",") : ""; }
    return { dato: d, konto, type: kj ? "KJØPT" : "SALG", navn: rens(p[2]), isin: p[1], antall: a[1], kurs, belop: (kj ? "-" : "") + sum[1], valuta: "NOK" };
  }
  const h = /([A-ZÆØÅ][A-ZÆØÅ\- ]{2,40}?)\s+Utskriftsdato/.exec(t), b = /Beløp:\s*(-?\s*\d{1,3}(?: \d{3})*,\d+)\s*([A-Z]{3})/.exec(t);
  const d = dag("Bokføringsdag") || dag("Handelsdag"); if (!h || !b || !d) return null;
  const ty = rens(h[1]); return { dato: d, konto, type: /PREMIE|INNBETAL|INNSKUDD/.test(ty) ? "INNSKUDD" : ty, navn: "", isin: "", antall: "", kurs: "", belop: b[1].replace(/\s/g, ""), valuta: b[2] };
}
// Hele PDF-en → CSV-tekst i Nordnet-format. vis(n, av) viser hvor langt den har kommet.
async function pdfTilCsv(buf, vis) {
  const m = await pdfjs(), last = m.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false });
  try {
    const doc = await last.promise;
    if (doc.numPages > PDF_SIDER) throw new Error("sider");
    const rader = [], ukjent = []; let forsikring = false;
    for (let n = 1; n <= doc.numPages; n++) {
      const side = await doc.getPage(n), c = await side.getTextContent(), t = c.items.map(i => i.str + (i.hasEOL ? "\n" : " ")).join(""); side.cleanup();
      if (/livsforsikring|PREMIEINNBETALING|FORSIKRINGSKOSTNAD/i.test(t)) forsikring = true;
      const r = pdfSide(t); if (r) rader.push(r); else ukjent.push(n);
      if (vis && (n % 10 === 0 || n === doc.numPages)) { vis(n, doc.numPages); await new Promise(r => setTimeout(r, 0)); }
    }
    const fx = v => /[;"]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    // Saldoen står ikke i PDF-en. Den regnes ut dag for dag per konto. Blir den under null, starter PDF-en for sent, og da brukes den ikke.
    rader.forEach((r, i) => { r.i = i; }); rader.sort((a, b) => a.dato.localeCompare(b.dato) || (filTall(b.belop) > 0) - (filTall(a.belop) > 0) || a.i - b.i);
    const sum = new Map(); let ok = rader.every(r => r.valuta === "NOK");
    for (const r of rader) { const v = Math.round(((sum.get(r.konto) || 0) + (filTall(r.belop) || 0)) * 100) / 100; sum.set(r.konto, v); r.saldo = v; if (v < -1) ok = false; }
    const saldo = ok ? [...sum.values()].reduce((a, b) => a + b, 0) : null;
    const csv = ["Bokføringsdag;Portefølje;Transaksjonstype;Verdipapir;ISIN;Antall;Kurs;Beløp;Valuta;Totalt antall;Saldo"].concat(rader.map(r => [r.dato, r.konto, r.type, r.navn, r.isin, r.antall, r.kurs, r.belop, r.valuta, "", ok ? String(r.saldo).replace(".", ",") : ""].map(fx).join(";"))).join("\n");
    return { csv, sider: doc.numPages, lest: rader.length, ukjent, forsikring, saldo };
  } finally { last.destroy(); }
}
function impLes(valgte) {
  const nr = impNr; if (!impVent || impObs.nr !== nr) { impObs = []; impObs.nr = nr; impFeil(""); } if (!valgte.length) return;
  impVent++; impKo = impKo.then(() => nr === impNr ? impLesNå(valgte, nr, impObs) : 0).catch(() => impFeil("Filene kunne ikke leses.")).then(() => { impVent--; });
}
async function impLesNå(valgte, nr, feil) {
  const nye = [];
  for (const fil of valgte) {
    const navn = "«" + fil.name + "»";
    if (impFiler.length + nye.length >= IMP_MAKS) { feil.push("Du kan ha høyst " + IMP_MAKS + " filer. Resten er ikke med."); break; }
    const erPdf = /\.pdf$/i.test(fil.name) || fil.type === "application/pdf";
    if (/\.(xlsx?|numbers)$/i.test(fil.name)) { feil.push(navn + " er et regneark og kan ikke leses. Velg CSV-filen (eller PDF-en) med transaksjonene fra Nordnet."); continue; }
    if (fil.size > (erPdf ? PDF_MAKS : 5e6)) { feil.push(navn + " er for stor. En " + (erPdf ? "PDF kan være på høyst 30 MB." : "fil kan være på høyst 5 MB.")); continue; }
    try {
      let tekst, pdf = null;
      if (erPdf) {
        impFeil("Leser PDF-en … Det kan ta litt tid."); $("#imp-err").classList.add("info");
        try { pdf = await pdfTilCsv(await fil.arrayBuffer(), (n, av) => { if (nr === impNr) impFeil("Leser PDF-en: side " + NF0.format(n) + " av " + NF0.format(av) + " …"); }); }
        catch (e) { if (nr !== impNr) return; feil.push(navn + (e.message === "sider" ? " har mer enn " + NF0.format(PDF_SIDER) + " sider. Bruk CSV-filen i stedet." : e && /import|module|fetch|load/i.test(String(e.message || e)) ? " kunne ikke leses, fordi PDF-leseren ikke ble lastet. Sjekk nettet og prøv igjen, eller bruk CSV-filen." : " kunne ikke leses som PDF. Bruk CSV-filen fra Nordnet i stedet.")); continue; }
        finally { $("#imp-err").classList.remove("info"); }
        if (nr !== impNr) return;
        if (!pdf.lest) { feil.push(navn + " har ingen sider siden kjenner igjen som kjøp, salg eller innskudd. Bruk CSV-filen fra Nordnet."); continue; }
        tekst = pdf.csv;
      } else tekst = filTekst(await fil.arrayBuffer());
      if (nr !== impNr) return;
      if (impFiler.concat(nye).some(x => x.tekst === tekst)) { feil.push(navn + " er lagt til fra før."); continue; }
      if (impFiler.concat(nye).reduce((a, x) => a + linjer(x.tekst), linjer(tekst)) > IMP_RADER) { feil.push(navn + " er ikke lagt til. Filene har til sammen mer enn " + IMP_RADER.toLocaleString("nb-NO") + " linjer."); continue; }
      const data = lesFil(tekst); if (pdf) { data.pdf = true; data.forsikring = pdf.forsikring; data.saldo = pdf.saldo; data.hoppet = pdf.ukjent; data.sider = pdf.sider; } else if (/PREMIE|FORSIKRING/i.test(tekst)) data.forsikring = true;
      nye.push({ navn: fil.name, tekst, data });
    } catch (e) { if (nr !== impNr) return; feil.push(navn + (e.message === "tom" ? " har ingen handler, aksjer eller fond." : e.message === "kolonner" ? " mangler kolonnene med navn og antall. Velg filen med transaksjoner fra Nordnet." : e.message === "rader" ? " har mer enn " + IMP_RADER.toLocaleString("nb-NO") + " linjer. Del den opp i flere filer." : e.message === "dato" ? " har datoer siden ikke kan lese. De må stå som 2024-06-03 eller 03.06.2024." : " kunne ikke leses. Velg en CSV-fil.")); }
  }
  if (nye.length) { const ok = impByggOpp(impFiler.concat(nye)); if (ok) feil.push(ok); else { $("#imp-t").focus({ preventScroll: true }); $("#imp").scrollIntoView({ block: "start" }); } }
  impFeil(feil.join(" "));
}
// Regner alle filene samlet på nytt, og beholder det brukeren har rettet
function impByggOpp(filer) {
  const for_ = imp; if (!filer.length) { impLukk(); return ""; }
  let ny; try { ny = lesBeholdning(filer.map(x => x.data)); } catch (e) { return e.message === "tom" ? "Filene har ingen aksjer eller fond som du fortsatt eier." : "Filene kunne ikke leses."; }
  if (for_) { ny.medKont = for_.medKont; for (const x of ny.rader) { const g = for_.rader.find(y => y.key === x.key); if (!g) continue; x.med = g.med; if (g.egen2) { x.id = g.id; x.gjett = false; x.egen2 = true; x.fond = g.fond; impVerdi(x); } if (g.egen && Math.abs(g.antall - x.antall) < 1e-6) { x.kr = g.kr; x.egen = true; } } }
  impFiler = filer; imp = ny; renderImp(); return "";
}
function impLukk() { imp = null; impFiler = []; impNr++; $("#imp-fil").value = ""; renderImp(); }
function renderImp() {
  $("#imp").hidden = !imp; if (!imp) { for (const x of ["rader", "filer", "txt", "dobbelt", "mangler"]) $("#imp-" + x).textContent = ""; return; }
  const H_ = { kurs: x => NF4.format(x.antall) + " stk. × " + NF2.format(x.pris) + " kr (siste kurs)", anslag: x => NF4.format(x.antall) + " andeler. Verdien er et anslag: prisen da du handlet sist (" + dateNo(x.dato) + "), justert med hvordan indeksen har gått siden.", gammel: x => NF4.format(x.antall) + " stk. til prisen du handlet for " + dateNo(x.dato) + ". Sjekk beløpet.", fil: x => (x.antall > 0 ? NF4.format(x.antall) + " stk. " : "") + "Verdien står i filen.", mangler: x => NF4.format(x.antall) + " stk. Fant ingen pris. Skriv inn beløpet." };
  const rad = (x, i) => {
    const feil = x.sjekk && !x.sjekk.ok, merke = feil ? ["avvik", "Sjekk denne"] : x.gjett ? ["", x.fond ? "Regnes som globalt fond" : "Regnes som annen aksje"] : x.egen2 ? ["ok", "Valgt av deg"] : x.fond ? ["", "Lignende fond"] : x.sjekk ? ["ok", "Navn og pris stemmer"] : ["ok", "Treff på navn"];
    return '<div class="imp-rad"><label class="switch" for="imp-med-' + i + '"><input type="checkbox" id="imp-med-' + i + '" data-med="' + i + '"' + (x.med ? " checked" : "") + '><b>' + esc(x.navn) + '</b><span class="imp-merke ' + merke[0] + '">' + merke[1] + '</span></label><small>' + esc(H_[x.hvordan](x)) + (feil ? '<span class="imp-adv">Du handlet til ' + NF2.format(x.betalt) + " kr " + esc(dateNo(x.dato)) + ". Kursen til " + esc(nm(x.id)) + " var rundt " + NF2.format(x.sjekk.pris) + ' kr da, justert for utbytte. Det kan være feil aksje.</span>' : '') + '</small>' +
      '<select data-valg="' + i + '" aria-label="' + esc(x.navn) + ' regnes som">' + holdOptions(x.id) + '</select><div class="money"><input data-kr="' + i + '" inputmode="numeric" autocomplete="off" aria-label="Verdi av ' + esc(x.navn) + '" value="' + tom(x.kr) + '"><span>kr</span></div></div>';
  };
  const gruppe = (navn, fond, txt) => { const l = imp.rader.map((x, i) => [x, i]).filter(y => y[0].fond === fond); return l.length ? '<section class="imp-gr"><h3>' + navn + " (" + l.length + ")</h3><p class=\"hint\">" + txt + "</p>" + l.map(y => rad(y[0], y[1])).join("") + "</section>" : ""; };
  $("#imp-rader").innerHTML = gruppe("Fond", true, "Siden har bare brede indeksfond. Fondet ditt regnes som det som ligner mest, så risikoen blir omtrentlig.") + gruppe("Aksjer", false, "Aksjer siden kjenner, får siste kurs fra Oslo Børs. Prisen du handlet til, sammenlignes med kursen samme dag.") +
    (imp.kont ? '<div class="imp-rad"><label class="switch" for="imp-kont"><input type="checkbox" id="imp-kont"' + (imp.medKont ? " checked" : "") + '><b>Penger på kontoen</b></label><small>Saldoen etter siste transaksjon. Den legges inn som kontanter på investeringskontoen. Det du har skrevet om sparekontoen, beholdes.</small><span></span><b class="imp-sum">' + kr(imp.kont) + "</b></div>" : "");
  $("#imp-kort").hidden = !imp.kort;
  $("#imp-filer").innerHTML = impFiler.map((x, i) => '<li><span>' + esc(x.navn) + "</span><small>" + (x.data.handler ? NF0.format(x.data.handler.length) + (x.data.pdf ? (x.data.handler.length === 1 ? " hendelse" : " hendelser") : x.data.handler.length === 1 ? " linje" : " linjer") + ", " + esc(dateNo(x.data.handler[0].dato.slice(0, 10))) + " til " + esc(dateNo(x.data.handler[x.data.handler.length - 1].dato.slice(0, 10))) : "Liste med " + x.data.liste.length + (x.data.liste.length === 1 ? " papir" : " papirer")) + '</small><button type="button" class="x-btn" data-fil="' + i + '" aria-label="Fjern filen ' + esc(x.navn) + '">×</button></li>').join("");
  const obs = [];
  for (const x of impFiler.filter(x => x.data.pdf)) {
    const h = x.data.hoppet || [], sider = h.length === 1 ? "Side " + h[0] + " er" : "Side " + h.slice(0, 5).join(", ").replace(/, ([^,]*)$/, " og $1") + (h.length > 5 ? " med flere" : "") + " er";
    obs.push("«" + x.navn + "» er lest fra PDF. " + (x.data.saldo != null ? "Saldoen står ikke i PDF-en, så siden har regnet den ut fra innskudd, kjøp, salg og kostnader. Stemmer den ikke med det banken viser, fjern krysset ved «Penger på kontoen»." : "Saldoen står ikke i PDF-en, og den kan ikke regnes ut fordi PDF-en ikke starter fra begynnelsen. Har du penger stående på kontoen, skriv dem inn under «Det du eier i dag».") + (h.length ? " " + sider + " hoppet over, fordi de ikke er handler, innskudd eller kostnader." : ""));
  }
  for (const x of impFiler.filter(x => x.data.forsikring)) obs.push("«" + x.navn + "» ser ut som en pensjons- eller forsikringskonto (med innbetalinger til pensjon). Risikotallet gjelder likt, men pengene er ofte bundet til pensjonsalder, og skatten i regneeksemplene er regnet som for aksjesparekonto. Den stemmer ikke for denne kontoen.");
  if (imp.dobbelt) obs.push((imp.dobbelt === 1 ? "Én linje" : NF0.format(imp.dobbelt) + " linjer") + " sto i flere filer og er bare telt én gang."); if (imp.utenKonto) obs.push("Filene sier ikke hvilken konto handlene hører til. " + (imp.utenKonto === "saldo" ? "Saldoen i den ene filen starter der den andre slutter" : "Noen linjer er like") + ", så filene er regnet som én konto. Er det to kontoer, blir tallene feil."); if (imp.toLister) obs.push("En liste over det du eier kan ikke kontrolleres mot de andre filene. Sjekk at ingenting står to ganger.");
  $("#imp-dobbelt").textContent = obs.join("\n\n"); $("#imp-dobbelt").hidden = !obs.length; $("#imp-mer").disabled = impFiler.length >= IMP_MAKS; impStatus();
}
function impStatus() {
  if (!imp) return; const med = imp.rader.filter(x => x.med), mangl = med.filter(x => !D.A.has(x.id) || !(x.kr > 0)).length, sum = med.reduce((a, x) => a + x.kr, 0) + (imp.medKont ? imp.kont : 0);
  $("#imp-txt").innerHTML = "Fant <b>" + imp.rader.length + (imp.rader.length === 1 ? " fond eller aksje" : " fond og aksjer") + "</b> du eier" + (imp.siste ? ", etter transaksjoner til " + esc(dateNo(imp.siste)) : "") + ". Til sammen <b>" + kr(sum) + "</b>" + (imp.medKont && imp.kont > 0 ? " med kontantene" : "") + ". Se over før du bruker dem.";
  $("#imp-mangler").textContent = mangl ? (mangl === 1 ? "Én rad" : mangl + " rader") + " mangler beløp eller valg. Fyll det inn, eller fjern krysset." : ""; $("#imp-mangler").hidden = !mangl;
  $("#imp-bruk").disabled = !!mangl || !(sum > 0); $("#imp-bruk").textContent = H.rows.some(r => r.kr > 0) ? "Bytt ut fondene og aksjene som står der" : "Bruk disse";
}
function impBruk() {
  const m = new Map(); for (const x of imp.rader) if (x.med && D.A.has(x.id) && x.kr > 0) m.set(x.id, (m.get(x.id) || 0) + x.kr);
  const mnd = H.mnd, risiko = H.risiko, spare = H.cash, kilde = H.kilde, mKr = H.maalKr, mAr = H.maalAr; H = copy(EMPTY_HOLD); H.mnd = mnd; H.risiko = risiko; H.cash = spare; H.kilde = kilde; H.maalKr = mKr; H.maalAr = mAr; H.rows = [...m].map(([id, v]) => ({ id, kr: v })); H.kont = imp.medKont ? Math.max(0, imp.kont) : 0;
  res = lagRes(imp); $("#h-res-v").value = ""; hfilmStart = true;
  impLukk(); impFeil(""); renderHoldInputs(); schedule(); window.scrollTo(0, 0);
  requestAnimationFrame(() => $("#h-title").focus({ preventScroll: true }));   // etter at tittelen er oppdatert
}

/* ---------- Lekepenger ---------- */
const lkAxis = () => L.mode === "idag" ? "dag" : "uke";
const lkGame = () => L.mode === "idag" ? L.idag : L.maskin;
function lkNowIdx() { const g = lkGame(); if (!g) return -1; return L.mode === "idag" ? D.Nd - 1 : M.weekIndex(D, g.cur); }
function lkDates() { return L.mode === "idag" ? D.dager : D.uker; }
function lkPrice(id, t) { return L.mode === "idag" ? M.priceDay(D, id, t) : M.priceWeek(D, id, t); }
function lkMsg(t) { const m = $("#lk-msg"); m.textContent = t; m.hidden = !t; }
function lkStartOptions() {
  const last = +D.uker[D.N - 1].slice(0, 4);
  let h = '<option value="">Velg når du vil starte …</option><optgroup label="Rett før en krise">';
  for (const k of M.KRISER) { const t = Math.max(0, M.weekIndex(D, k.fra) - 2); h += '<option value="' + D.uker[t] + '"' + (L.startSel === D.uker[t] ? " selected" : "") + ">" + esc(k.navn) + " (" + esc(monthNo(D.uker[t])) + ")</option>"; }
  h += '</optgroup><optgroup label="Starten av et år">';
  for (let y = 2008; y < last; y++) { const t = M.weekIndex(D, y + "-01-01"); h += '<option value="' + D.uker[t] + '"' + (L.startSel === D.uker[t] ? " selected" : "") + ">Januar " + y + "</option>"; }
  return h + "</optgroup>";
}
function lkAssetOptions(sel) {
  let h = '<optgroup label="Indeksfond">' + assetsOf("fond").map(a => '<option value="' + a.id + '"' + (a.id === sel ? " selected" : "") + ">" + esc(a.navn) + "</option>").join("") + "</optgroup>";
  h += '<optgroup label="Rentefond">' + assetsOf("rente").map(a => '<option value="' + a.id + '"' + (a.id === sel ? " selected" : "") + ">" + esc(a.navn) + "</option>").join("") + "</optgroup>";
  const bySec = {}; for (const a of assetsOf("aksje")) (bySec[a.sektor] = bySec[a.sektor] || []).push(a);
  for (const sec of Object.keys(bySec).sort((x, y) => x.localeCompare(y, "nb"))) h += '<optgroup label="' + esc(sec) + '">' + bySec[sec].sort((x, y) => x.navn.localeCompare(y.navn, "nb")).map(a => '<option value="' + a.id + '"' + (a.id === sel ? " selected" : "") + ">" + esc(a.navn) + " (" + a.id + ")</option>").join("") + "</optgroup>";
  return h;
}
let lkSel = "GLOBAL";
function renderLeke() {
  const g = lkGame(), idag = L.mode === "idag";
  $("#lk-setup").hidden = !!g; $("#lk-play").hidden = !g;
  $("#lk-f-start").hidden = idag;
  if (!g) {
    $("#lk-start").innerHTML = lkStartOptions();
    $("#lk-amount").value = tom(L.amount);
    $("#lk-title").textContent = idag ? "Start en lekeportefølje i dag" : "Velg når du vil starte";
    $("#lk-pill").hidden = true;
    $("#lk-head").innerHTML = '<p class="empty">' + (idag ? "Kjøp med kursene fra " + esc(dateNo(D.meta.oppdatert)) + ". Du ser hvordan det går når siden får nye kurser." + (remember ? "" : " Kryss av for «Husk tallene mine på denne enheten» på siden, ellers glemmes lekeporteføljen når du lukker fanen.") : "Velg et startpunkt og skriv inn hvor mye du vil starte med. Prøv gjerne å starte rett før en krise og se om du holder ut.") + "</p>";
    $("#lk-legend").innerHTML = ""; $("#lk-chart").innerHTML = ""; $("#lk-crisis").innerHTML = "";
    $("#lk-hold").innerHTML = '<p class="empty">Ingen kjøp ennå.</p>';
    return;
  }
  const axis = lkAxis(), tNow = lkNowIdx(), dates = lkDates();
  const run = M.paperRun(D, g, axis, tNow), t0 = run.series[0].t;
  $("#lk-now-lbl").textContent = idag ? "Kurser fra" : "Du er nå i uka som slutter";
  $("#lk-now").textContent = dateNo(idag ? dates[tNow] : (tNow === D.N - 1 ? D.meta.oppdatert : dates[tNow]));
  $("#lk-time").hidden = idag;
  $("#lk-time").querySelectorAll("button").forEach(b => { b.disabled = tNow >= D.N - 1; });
  $("#lk-asset").innerHTML = lkAssetOptions(lkSel);
  const px = lkPrice(lkSel, tNow);
  $("#lk-price").textContent = px > 0 ? nm(lkSel) + ": kurs " + nfd(2).format(px) + " kr (justert for utbytte). På konto: " + kr(run.cash) + "." : nm(lkSel) + " var ikke på børs ennå.";
  $("#lk-log").innerHTML = g.trades.length ? g.trades.slice().reverse().map(tr => "<div>" + esc(dateNo(tr.dato)) + ": <b>" + (tr.kr >= 0 ? "Kjøpte" : "Solgte") + "</b> " + esc(D.A.has(tr.id) ? nm(tr.id) : tr.id) + " for " + kr(Math.abs(tr.kr)) + "</div>").join("") : "<div>Ingen handler ennå.</div>";
  // Hode
  const v = run.value, ch = v - g.cash0;
  $("#lk-title").textContent = "Verdi " + kr(v);
  const yrs = (tNow - t0) / (idag ? 252 : 52);
  const obx = M.benchRun(D, ["NORGE"], [1], g.start, tNow, g.cash0, axis), obxV = obx[obx.length - 1].v;
  $("#lk-pill").hidden = false; $("#lk-pill").textContent = (idag ? "Siden " : "Fra ") + monthNo(g.start).toLowerCase();
  $("#lk-head").innerHTML = '<div class="big-row"><span class="hero-val ' + (ch >= 0 ? "gain-pos" : "gain-neg") + '">' + skr(ch) + '</span><span class="hero-sub">' + spct(ch / g.cash0) + " siden start" + (yrs >= 1 ? ", " + spct(Math.pow(v / g.cash0, 1 / yrs) - 1) + " per år" : "") + ". Oslo Børs: <b>" + spct(obxV / g.cash0 - 1) + "</b>.</span></div>";
  // Diagram
  const series = run.series, dts = series.map(p => dates[p.t]);
  const lines = [{ navn: "Lekeporteføljen", color: "var(--accent)", v: series.map(p => p.v), strong: true }, { navn: "Oslo Børs", color: "var(--ref)", v: obx.map(p => p.v) }];
  const P = minPlan();
  if (P && P.risky.length) {
    let pv;
    if (axis === "uke") pv = series.map(p => g.cash0 * P.idx[p.t] / P.idx[t0]);
    else pv = M.benchRun(D, P.ids, P.w.map(x => x / Math.max(1e-9, 1 - P.cash)), g.start, tNow, g.cash0, "dag", null, P.cash).map(p => p.v);
    lines.push({ navn: "Planen din", color: "var(--fond)", v: pv, dash: true });
  }
  $("#lk-legend").innerHTML = lines.map(l => '<span><i class="k-lineb" style="background:' + l.color + '"></i>' + esc(l.navn) + "</span>").join("");
  const bands = axis === "uke" ? M.KRISER.map(k => ({ i0: M.weekIndex(D, k.fra) - t0, i1: M.weekIndex(D, k.til) - t0 })).filter(b => b.i1 > 0 && b.i0 < series.length).map(b => ({ i0: Math.max(0, b.i0), i1: Math.min(series.length - 1, b.i1) })) : [];
  if (series.length > 1) { drawLines($("#lk-chart"), dts, lines, { label: "Verdien av lekeporteføljen", bands }); resizeObs.observe($("#lk-chart")); }
  else $("#lk-chart").innerHTML = '<p class="hint">' + (idag ? "Kursene er fra " + esc(dateNo(D.meta.oppdatert)) + ". Diagrammet kommer når siden får nyere kurser." : "Spol fremover for å se utviklingen.") + "</p>";
  const nowD = dates[tNow], kr_ = M.KRISER.find(k => nowD >= k.fra && nowD <= k.til);
  const dd = M.maxDD(Float64Array.from(series.map(p => p.v)), 0, series.length - 1);
  $("#lk-crisis").innerHTML = (kr_ && !idag ? note("Du er midt i " + esc(kr_.navn.toLowerCase()) + ". Mange solgte i panikk her. Holder du ut, kjøper du mer, eller selger du?") : "") +
    (dd.dd > 0.05 ? '<p class="plain-note">Største fall så langt: <b>−' + pct(dd.dd) + "</b>. " + (series[series.length - 1].v >= series[dd.peakT].v ? "Verdien har hentet seg inn igjen." : "Verdien er ikke tilbake ennå.") + "</p>" : "");
  // Beholdning
  const hold = run.hold.filter(hh => hh.v > 0.5);
  if (!hold.length) $("#lk-hold").innerHTML = '<p class="empty">Alt står på konto (' + kr(run.cash) + "). Kjøp noe med knappene over handlene.</p>";
  else {
    let h = "<div class=\"tbl-wrap\"><table><thead><tr><th>Plassering</th><th>Verdi</th><th>Gevinst</th><th>Andel</th></tr></thead><tbody>";
    for (const hh of hold.sort((a, b) => b.v - a.v)) { const gn = hh.v - hh.inn; h += "<tr><td>" + esc(D.A.has(hh.id) ? nm(hh.id) : hh.id) + "</td><td>" + kr(hh.v) + '</td><td class="' + (gn >= 0 ? "gain-pos" : "gain-neg") + '">' + skr(gn) + "</td><td>" + pct(hh.v / v) + "</td></tr>"; }
    h += "<tr><td>På konto</td><td>" + kr(run.cash) + "</td><td>–</td><td>" + pct(run.cash / v) + "</td></tr></tbody></table></div>";
    h += '<p class="hint">Gevinst er verdien nå minus det du har kjøpt for, etter salg. Utbytte er regnet med som om det ble kjøpt mer. Pengene på konto får sparerenten.</p>';
    $("#lk-hold").innerHTML = h;
  }
}
function lkTrade(sign) {
  const g = lkGame(); if (!g) return;
  const t = lkNowIdx(), id = $("#lk-asset").value, px = lkPrice(id, t);
  let amount = parseKr($("#lk-kr").value);
  if (amount <= 0) { lkMsg("Skriv inn et beløp."); $("#lk-kr").focus(); return; }
  if (!(px > 0)) { lkMsg(nm(id) + " var ikke på børs ennå."); return; }
  const run = M.paperRun(D, g, lkAxis(), t);
  if (sign > 0) { if (amount > run.cash) { amount = Math.floor(run.cash); lkMsg(amount > 0 ? "Du hadde bare " + kr(run.cash) + " på konto, så du kjøpte for det." : "Du har ingen penger på konto."); } else lkMsg(""); }
  else { const h = run.hold.find(x => x.id === id), have = h ? h.v : 0; if (amount > have) { amount = Math.floor(have); lkMsg(amount > 0 ? "Du eide bare for " + kr(have) + ", så du solgte alt." : "Du eier ikke " + nm(id) + "."); } else lkMsg(""); }
  if (amount <= 0) return;
  g.trades.push({ dato: lkDates()[t], id, kr: sign * amount });
  save(); renderLeke();
}
function lkBuyPlan() {
  const g = lkGame(), P = minPlan(); if (!g) return;
  if (!P) { lkMsg("Du har ikke laget en plan ennå. Gjør det under «Lag en plan» først."); return; }
  const t = lkNowIdx(), run = M.paperRun(D, g, lkAxis(), t), cash = Math.floor(run.cash);
  if (cash <= 0) { lkMsg("Du har ingen penger på konto."); return; }
  const skipped = [];
  P.ids.forEach((id, i) => { const amt = Math.floor(cash * P.w[i]); if (amt < 1) return; if (!(lkPrice(id, t) > 0)) { skipped.push(nm(id)); return; } g.trades.push({ dato: lkDates()[t], id, kr: amt }); });
  lkMsg("Kjøpte planen din for " + kr(cash * (1 - P.cash)) + ". " + pct(P.cash) + " står igjen på konto som sparekonto." + (skipped.length ? " Hoppet over " + skipped.join(", ") + ", som ikke var på børs ennå." : ""));
  save(); renderLeke();
}

/* ---------- Slik gjør du det i praksis: tre steg med beløpene fra planen ---------- */
function renderPraksis(P, mnd) {
  const el = $("#r-praksis"); if (!el || !P) return;
  const typeRekke = { fond: 0, rente: 1, aksje: 2 };   // fond først, så rentefond, så aksjer; størst først innen hver
  const deler = P.ids.map((id, i) => [id, P.w[i]]).filter(x => x[1] > 0.0005).sort((a, b) => (typeRekke[D.A.get(a[0]).t] - typeRekke[D.A.get(b[0]).t]) || b[1] - a[1]);
  const harFond = P.ids.some((id, i) => D.A.get(id).t === "fond" && P.w[i] > 0.0005), harRente = deler.some(x => D.A.get(x[0]).t === "rente"), harAksje = deler.some(x => D.A.get(x[0]).t === "aksje"), harInv = deler.some(x => D.A.get(x[0]).t !== "rente");
  // Hele kroner som summerer nøyaktig til beløpet (største rest får kronen som mangler)
  const liste = (sum, tekst, konto, hele) => { const m = kronerMap(P, sum, hele), smaa = [];
    const under = id => { const a = D.A.get(id); if (a.t !== "aksje" || !(a.last > 0)) return "";
      if (hele) { const n = m.antall.get(id) || 0; return "<small>" + NF0.format(n) + " aksje" + (n > 1 ? "r" : "") + " à ca. " + kr(a.last) + "</small>"; }
      const v = m.get(id) || 0, x = v / a.last;
      const xs = NF1.format(x).replace(/,0$/, ""), aar = Math.round(12 * x), hvor = P.cash > 0.0005 ? " på sparekontoen" : "";
      return x >= 1 ? "<small>Rundt " + xs + " aksje" + (xs === "1" ? "" : "r") + " i måneden. Kjøp hele aksjer, og la resten stå til neste gang.</small>"
        : "<small>Rundt " + xs + " aksje i måneden. Sett av pengene" + hvor + ", og kjøp én aksje når du har nok, " + (aar <= 1 ? "omtrent én gang i året" : "omtrent " + aar + " ganger i året") + " (" + kr(a.last) + ").</small>"; };
    const rader = deler.filter(([id]) => { const a = D.A.get(id), v = m.get(id) || 0;
      if (a.t === "aksje" && a.last > 0 && (hele ? v === 0 : a.last / Math.max(v, 1e-9) > 24)) { smaa.push(id); return false; } return true; });
    if (!hele && smaa.length) { const fond = rader.find(([id]) => D.A.get(id).t === "fond"); if (fond) { const ekstra = smaa.reduce((x, id) => x + (m.get(id) || 0), 0); m.set(fond[0], (m.get(fond[0]) || 0) + ekstra); } else m.set("_KONTO", (m.get("_KONTO") || 0) + smaa.reduce((x, id) => x + (m.get(id) || 0), 0)); }
    return '<div class="buy-rows">' + (P.cash > 0.0005 || m.get("_KONTO") > 0 ? '<div class="buy-row"><span>' + konto + "</span><b>" + kr(m.get("_KONTO")) + "</b></div>" : "") +
      rader.map(([id]) => '<div class="buy-row"><span>' + tekst + " " + esc(nm(id)) + under(id) + "</span><b>" + kr(m.get(id) || 0) + "</b></div>").join("") + "</div>" +
      (smaa.length ? '<p class="hint">' + esc(smaa.map(nm).join(", ").replace(/, ([^,]*)$/, " og $1")) + ": " + (hele ? "for lite til én hel aksje nå" : "så lite i måneden at det tar mer enn to år å spare til én aksje") + ", så pengene er lagt " + (harFond ? "i fondene" : "på sparekonto") + ".</p>" : ""); };
  const steg = [];
  if (harInv) steg.push("<b>Åpne en aksjesparekonto</b> i banken din eller hos en nettmegler, hvis du ikke har en. Der kan du kjøpe aksjefond og aksjer, og bytte mellom dem uten å betale skatt før du tar pengene ut.");
  if (harRente) steg.push("<b>Rentefond kan ikke ligge i en aksjesparekonto.</b> Det kjøper du på en vanlig fondskonto, ofte i samme bank.");
  if (S.lump > 0) steg.push("<b>Kjøp dette nå</b>, for de " + kr(S.lump) + " du har:" + liste(S.lump, "Kjøp", "La stå på sparekonto", true) + (harAksje ? '<p class="hint">Aksjene er rundet ned til hele aksjer med siste kurs. Det som blir til overs, er lagt ' + (harFond ? "i fondene" : "på sparekonto") + ", så beløpene her kan være annerledes enn vektene over.</p>" : ""));
  if (mnd > 0) steg.push("<b>Sett opp fast sparing hver måned</b> på " + kr(mnd) + ", fordelt slik:" + liste(mnd, harAksje ? "Til" : "Spar i", "Sett på sparekonto"));
  if (P.cash > 0.0005) steg.push("<b>Bruk en sparekonto med god rente.</b> Planen regner med rundt " + pctTrim(S.rf) + " før skatt. En vanlig brukskonto gir mye mindre.");
  if (harFond) steg.push("<b>Se på kostnaden når du velger fond.</b> Et globalt indeksfond koster ofte under 0,3 % i året. Det fondet du velger, trenger ikke ha samme navn som her, bare samme type." + (harAksje ? " Aksjer kjøpes i hele aksjer, så små beløp kan gå til fondene i stedet." : ""));
  el.innerHTML = '<ol class="steg" style="margin-top:4px">' + steg.map(t => "<li>" + t + "</li>").join("") + '</ol><p class="plain-note">Siden anbefaler ikke en bestemt bank eller et bestemt fond. Dette er regning ut fra planen din, ikke personlig rådgivning.</p>';
}

/* ---------- Kostnader: hva fondskostnaden tar av pengene ---------- */
function fvMonthly(mu, months, lump, monthly) {
  const r = Math.pow(1 + mu, 1 / 12) - 1, g = Math.pow(1 + r, months);
  return lump * g + (Math.abs(r) < 1e-12 ? monthly * months : monthly * (g - 1) / r);
}
function renderCost(P, monthly, months, midt) {
  const el = $("#r-cost"); if (!el) return;
  // Kostnaden treffer bare fond og rentefond. Enkeltaksjer har ingen årlig fondskostnad.
  const f = P.ids.reduce((s, id, i) => s + (["fond", "rente"].includes(D.A.get(id).t) ? P.w[i] : 0), 0);
  if (f < 0.005) { el.innerHTML = '<p class="empty">Planen din har ingen fond, så fondskostnader betyr ingenting her. Kurtasje for aksjehandel kommer i tillegg.</p>'; return; }
  const mu0 = P.mu + f * S.fee, base = fvMonthly(mu0, months, S.lump, monthly), inn = S.lump + monthly * months;
  const rows = [
    { navn: "Indeksfond, som i planen", sub: "Det siden regner med", fee: S.fee },
    { navn: "Indeksfond med gebyr", sub: "For eksempel et plattform- eller rådgivergebyr på toppen", fee: S.c2 },
    { navn: "Aktivt forvaltet fond", sub: "Typisk norsk aksjefond med forvalter", fee: S.c3 }
  ].map(r => { const v0 = fvMonthly(mu0 - f * r.fee, months, S.lump, monthly), v = midt > 0 ? midt * v0 / fvMonthly(mu0 - f * S.fee, months, S.lump, monthly) : v0; return Object.assign(r, { v, cost: (midt > 0 ? midt * base / fvMonthly(mu0 - f * S.fee, months, S.lump, monthly) : base) - v }); });
  const max = Math.max(...rows.map(r => r.cost), 1);
  const yrs = Math.round(months / 12);
  const harRente = P.ids.some((id, i) => D.A.get(id).t === "rente" && P.w[i] > 0.0005);
  let h = '<p class="hero-sub">Om ' + yrs + " år i et middels forløp, samme som i regneeksempelet (" + kr(midt > 0 ? midt : base) + "), med " + kr(inn) + " satt inn. Kostnaden gjelder " + (harRente ? "fondene og rentefondet" : "fondene") + ", som er <b>" + pct(f) + "</b> av pengene i planen.</p>";
  h += '<div class="cost-rows">' + rows.map(r => '<div class="cost-row"><span><b style="font-weight:600">' + esc(r.navn) + "</b> · " + pctTrim(r.fee) + ' per år<br><small>' + esc(r.sub) + '</small></span><span style="text-align:right"><b>−' + kr(r.cost) + "</b><br><small>sitter igjen med " + kr(r.v) + '</small></span><div class="bar"><i style="width:' + (100 * r.cost / max).toFixed(1) + '%"></i></div></div>').join("") + "</div>";
  const d = rows[2].cost - rows[0].cost;
  h += '<p class="verdict" style="margin-top:14px">Forskjellen mellom billigste og dyreste er <b>' + kr(d) + "</b> på " + yrs + " år. Kostnaden trekkes hvert år, også når fondet går dårlig, og den vokser med renters rente.</p>";
  h += '<p class="hint">Før skatt. Kurtasje når du kjøper og selger kommer i tillegg. Sjekk den faktiske kostnaden for fondet og plattformen du bruker; tallene over kan endres.</p>';
  el.innerHTML = h;
}

/* ---------- Hva bør jeg kjøpe denne måneden? Bare kjøp, ingen salg ---------- */
function renderBuy(cash, rowsIn, total, mal) {
  const el = $("#h-buy"); if (!el) return;
  const fraRisiko = !!(mal && mal.tgt);
  const c = H.kilde === "konto" ? (H.flytt != null ? H.flytt : 0) : H.mnd != null ? H.mnd : Math.round(lastMonthly != null ? lastMonthly : S.monthly);
  if (document.activeElement !== $("#hold-mnd")) $("#hold-mnd").value = tom(c);
  $("#hold-mnd-l").textContent = H.kilde === "konto" ? "Beløp du flytter fra sparekontoen" : "Beløp du setter inn denne måneden";
  document.querySelectorAll("#hold-kilde [data-kilde]").forEach(b => b.setAttribute("aria-checked", String(b.dataset.kilde === (H.kilde || "ny"))));
  if (mal && !fraRisiko) { el.innerHTML = '<p class="empty">Velg et risikotall fra 1 til ' + (mal.maks || 6) + ", så regner siden ut hva du kan kjøpe.</p>"; return null; }
  if (!fraRisiko) { el.innerHTML = '<p class="empty">Velg risikoen du vil ha over, så regner siden ut hva du kan kjøpe for å komme dit.</p>'; return null; }
  const fraKonto = H.kilde === "konto";
  if (c <= 0) { el.innerHTML = '<p class="empty">' + (fraKonto ? "Skriv inn hvor mye du vil flytte fra sparekontoen." : "Skriv inn hvor mye du setter inn.") + "</p>"; return null; }
  if (fraKonto && cash < 1) { el.innerHTML = '<p class="empty">Du har ingenting på sparekonto å flytte. Velg «Nye penger».</p>'; return null; }
  const tgt = mal.tgt, malet = "målet", ledig = Math.max(0, cash - (tgt.get("_KONTO") || 0) * total), cBruk = fraKonto ? Math.min(c, ledig) : c;
  if (fraKonto && ledig < 1) { el.innerHTML = '<p class="empty">' + ((tgt.get("_KONTO") || 0) * total > cash + 1 ? "Målet ditt har mer på sparekonto enn i dag. For å senke risikoen setter du nye penger på sparekontoen, så velg «Nye penger». Å flytte fra sparekontoen ville gjort risikoen høyere." : "Sparekontoen er allerede der målet sier, så det er ingenting å flytte. Velg «Nye penger».") + "</p>"; return null; }
  const have = new Map([["_KONTO", cash]]); for (const [id, v] of rowsIn) have.set(id, v);
  const T = fraKonto ? total : total + c, keys = [...new Set([...tgt.keys(), ...have.keys()])];
  // Aksjer som allerede er over taket, får ingenting (som teksten over sier)
  const stopp = keys.filter(k => k !== "_KONTO" && D.A.get(k).t === "aksje" && T > 0 && (have.get(k) || 0) / T > AKSJE_MAKS);
  // Flytter du fra sparekontoen, er det ingen vits i å «sette på sparekonto»
  const ute = k => stopp.includes(k) || (fraKonto && k === "_KONTO");
  // Står det under bufferen på sparekonto, går nye penger dit først
  const forst = fraKonto ? 0 : Math.min(cBruk, Math.max(0, Math.min(BUFFER, tgt.get("_KONTO") || 0) * T - cash)), cRest = cBruk - forst;
  const haveB = k => (have.get(k) || 0) + (k === "_KONTO" ? forst : 0);
  const def = keys.map(k => ute(k) ? 0 : Math.max(0, (tgt.get(k) || 0) * T - haveB(k)));
  const sd = def.reduce((a, b) => a + b, 0), restW = keys.map(k => ute(k) ? 0 : (tgt.get(k) || 0)), sw = restW.reduce((a, b) => a + b, 0) || 1;
  const buy = sd <= cRest ? keys.map((k, i) => def[i] + (cRest - sd) * restW[i] / sw) : def.map(d => sd > 0 ? cRest * d / sd : 0);
  if (forst > 0) buy[keys.indexOf("_KONTO")] += forst;
  const have0 = new Map(have); if (fraKonto) have.set("_KONTO", cash - cBruk);
  // Aksjer kjøpes i hele aksjer: beløp under én aksje flyttes til fond (eller sparekonto) i stedet
  const pxOf = k => { const a = k === "_KONTO" ? null : D.A.get(k); return a && a.t === "aksje" && a.d && D.Nd ? a.d[D.Nd - 1] : 0; };
  let pool = 0, moved = [];
  keys.forEach((k, i) => { const px = pxOf(k); if (px > 0 && buy[i] >= 1 && buy[i] < px) { pool += buy[i]; moved.push(k); buy[i] = 0; } });
  if (pool > 0) {
    let to = keys.map((k, i) => (k !== "_KONTO" && ["fond", "rente"].includes(D.A.get(k).t) ? (tgt.get(k) || 0) : 0));
    if (!to.some(x => x > 0)) to = keys.map(k => (k === "_KONTO" ? 1 : 0));
    const st = to.reduce((a, b) => a + b, 0); keys.forEach((k, i) => { buy[i] += pool * to[i] / st; });
  }
  const off = (val, tot) => tot > 0 ? keys.reduce((s, k, i) => s + Math.abs(val(k, i) / tot - (tgt.get(k) || 0)), 0) / 2 : 1;
  const before = off(k => have0.get(k) || 0, total), after = off((k, i) => (have.get(k) || 0) + buy[i], T);
  // Hvor lenge det tar med bare nye penger: totalen må vokse til ingen del er over målet (uten at verdiene endrer seg)
  let mndIgjen = 0;
  if (!fraKonto) { let Tst = total; for (const k of keys) { const g = tgt.get(k) || 0; if (g > 1e-6) Tst = Math.max(Tst, (have0.get(k) || 0) / g); } mndIgjen = Math.ceil(Math.max(0, Tst - total) / c - 1e-9); }
  const name = k => k === "_KONTO" ? "Sparekonto" : nm(k);
  const order = keys.map((k, i) => i).filter(i => buy[i] >= 1).sort((x, y) => forst > 0 && keys[x] === "_KONTO" ? -1 : forst > 0 && keys[y] === "_KONTO" ? 1 : buy[y] - buy[x]);
  const ingenFond = rowsIn.size === 0;
  let h = '<p class="hero-sub">' + (mal.opp ? "Målet er risiko " + mal.ny + ": alt du eier står som før, og nye penger går til " + esc(nm(mal.fid)) + (mal.Xc >= 100 ? " og sparekontoen" : "") + " til fondet er rundt " + pct(mal.tgt.get(mal.fid) || 0) + " av pengene. " : ingenFond ? "Målet er risiko " + mal.ny + ". Du eier ingen fond ennå, så siden regner med et globalt indeksfond som eksempel. Vil du velge fond selv, bruk <a href=\"#plan\">Lag en plan</a>. "
      : "Målet er risiko " + mal.ny + (mal.ny !== mal.k ? " (du valgte " + mal.k + ", men taket på enkeltaksjer senker det)" : "") + " med det du eier: " + (mal.kapp && mal.kapp.length ? "samme fond og aksjer, men " + esc(mal.kapp.map(nm).join(" og ")) + " får høyst " + pct(AKSJE_MAKS) + " og resten går til globalt indeksfond," : "samme fond og aksjer i samme forhold,") + " og minst " + pct(BUFFER) + " på sparekonto. ") +
    (fraKonto ? "Pengene tas fra sparekontoen, så totalen er den samme. " : "") + "Du kjøper bare det som ligger under " + malet + ". Siden foreslår ikke salg, så du betaler ingen skatt på gevinst nå.</p><div class=\"buy-list\">" +
    (fraKonto ? '<div class="buy-row"><span>Ta fra sparekontoen</span><b>−' + kr(Math.round(cBruk / 10) * 10) + "</b>" + (cBruk < c ? "<small>Mer enn dette vil ta sparekontoen under målet.</small>" : "") + "</div>" : "");
  const sumB = buy.reduce((x, y) => x + Math.max(0, y), 0), rund = sumB > 0 ? fordelKr(Math.round(sumB / 10), buy.map(b => Math.max(0, b) / sumB)).map(x => x * 10) : buy.map(() => 0);
  for (const i of order) {
    const k = keys[i], amt = rund[i], a = k === "_KONTO" ? null : D.A.get(k);
    let sub = "";
    if (a && a.t === "aksje" && a.d && D.Nd) { const px = a.d[D.Nd - 1]; if (px > 0) { const n = Math.floor(buy[i] / px); sub = "Rundt " + NF1.format(buy[i] / px).replace(/,0$/, "") + " aksje" + (buy[i] / px >= 1.05 ? "r" : "") + " à ca. " + kr(px) + " (siste kurs " + dateNo(D.dager[D.Nd - 1]) + ")"; } }
    else if (k === "_KONTO") sub = "Den trygge delen av " + malet;
    else if (a) sub = (a.t === "rente" ? "Rentefond" : "Indeksfond") + ". Fond kan kjøpes for små beløp.";
    h += '<div class="buy-row"><span>' + (k === "_KONTO" ? "Sett på " : "Kjøp ") + esc(name(k).toLowerCase() === "sparekonto" ? "sparekonto" : name(k)) + "</span><b>" + kr(amt) + "</b>" + (sub ? "<small>" + esc(sub) + "</small>" : "") + "</div>";
  }
  h += "</div>";
  if (moved.length) h += '<p class="plain-note">' + moved.map(k => esc(nm(k))).join(", ") + (moved.length > 1 ? " fikk" : " fikk") + " for lite til én hel aksje denne måneden, så de " + kr(pool) + " er lagt i " + (keys.some(k => k !== "_KONTO" && ["fond", "rente"].includes(D.A.get(k).t) && (tgt.get(k) || 0) > 0) ? "fondene" : "sparekontoen") + " i stedet. Med større beløp eller senere måneder blir det aksjer igjen.</p>";
  const extra = [...have.keys()].filter(k => k !== "_KONTO" && !tgt.has(k) && have.get(k) > 0);
  if (extra.length) h += '<p class="plain-note">Ikke med i ' + malet + ": " + extra.map(k => esc(nm(k))).join(", ") + ". Siden foreslår ikke å kjøpe mer av dette, men du trenger ikke selge.</p>";
  const anslag = !fraKonto && after >= 0.01;
  h += '<p class="plain-note">' + (before < 0.01 ? "Du er i praksis på målet" + (after < 0.01 ? ", og kjøpene holder deg der." : ". Etter disse kjøpene står <b>" + pct(after) + "</b> av pengene et annet sted enn målet sier.") : "Hvor langt unna målet du er: <b>" + pct(before) + "</b> av pengene, omtrent " + kr(Math.round(before * total / 100) * 100) + ", står et annet sted enn målet sier. Etter disse kjøpene: <b>" + pct(after) + "</b>.") + (fraKonto ? "" : after < 0.01 ? "" : mndIgjen <= 1 ? " Etter denne måneden er du omtrent i mål." : mndIgjen <= 120 ? " Med " + kr(c) + " i måneden og bare nye penger tar det omtrent " + fmtMonths(mndIgjen * 52 / 12) + " å komme helt dit, uten å regne med at verdiene endrer seg." : " Med bare nye penger tar det mer enn ti år å komme helt dit. Vil du dit raskere, må du selge noe.") + "</p>";
  el.innerHTML = h;
  const defV = def.map((d, i) => keys[i] === "_KONTO" ? d + forst : d), anslagVist = typeof anslag !== "undefined" && anslag;
  return { keys, tgt, have: have0, T, c: cBruk, total, def: defV, sd: sd + forst, forst, buy, pool, name, stopp, fraKonto, iMal: before < 0.01, ingenFond, anslagVist, rund };
}

/* ---------- Sparemål med det du eier ---------- */
// Det du eier, står som det er (siden selger ingenting). Bare de nye pengene følger målet du velger.
// To deler regnes med de samme trukne ukene: det du har i dag (A) og det du setter inn hver måned (B).
const maalCache = new Map();
function maalSim(vekt, months) {
  const cfg = cfgOf(), key = months + "|" + [...vekt].filter(([, v]) => v > 1e-6).map(([k, v]) => k + ":" + v.toFixed(4)).sort().join(",") + "|" + [cfg.rf, cfg.mrp, cfg.fee, cfg.histYears, cfg.shrink].join(",");
  if (maalCache.has(key)) return maalCache.get(key);
  const I = [...vekt.keys()].filter(id => id !== "_KONTO" && vekt.get(id) > 1e-6), a = I.reduce((s, id) => s + vekt.get(id), 0);
  const rr = a > 0 ? M.mixReturns(D, I, I.map(id => vekt.get(id) / a)) : new Float64Array(D.N), idx = M.planIndex(D, rr, a, D.cashW);
  const hist = new Float64Array(D.N); for (let t = 1; t < D.N; t++) hist[t] = idx[t] / idx[t - 1] - 1;
  const st = I.length ? M.buildStats(D, I, cfg) : null, mu = (st ? I.reduce((s, id, i) => s + vekt.get(id) * st.mu[i], 0) : 0) + (1 - a) * cfg.rf;
  const sim = M.simBoot(hist, 1, mu, months, 1, 0, 13), r = { A: sim.A, B: sim.B, mu };
  maalCache.set(key, r); if (maalCache.size > 12) maalCache.delete(maalCache.keys().next().value);
  return r;
}
const kvantil = (arr, p) => { const s = Float64Array.from(arr).sort(), x = p * (s.length - 1), lo = Math.floor(x), hi = Math.ceil(x); return s[lo] + (s[hi] - s[lo]) * (x - lo); };
// Hva nye penger går til for et risikotall (fordelt som målet)
function maalKjop(k, ids, amounts, cash, total, naa) {
  const m = malK(k, ids, amounts, cash, total, naa); if (!m || !m.tgt) return null;
  let v = new Map();
  if (m.opp) { v.set(m.fid, m.X); if (m.Xc > 0) v.set("_KONTO", m.Xc); }
  // Over år følger nye penger målet, men ingenting som allerede er over målet (som aksjer over taket) får mer
  else { const have = new Map([["_KONTO", cash]]); ids.forEach((id, i) => have.set(id, (have.get(id) || 0) + amounts[i])); for (const [id, g] of m.tgt) if (g > 1e-6 && (have.get(id) || 0) <= g * total + 1) v.set(id, g); }
  let s = [...v.values()].reduce((a, b) => a + b, 0); if (s < 1) { v = new Map(m.tgt); s = 1; }
  for (const [id, x] of v) v.set(id, x / s);
  return v;
}
const MAAL_SIKKER = [0.5, 0.75, 0.9];
function renderMaal(ids, amounts, cash, total, naa, maksK) {
  const el = $("#h-maal"), alle = $("#h-maal-alle"), tab = $("#h-maal-tab"); if (!el) return;
  if (document.activeElement !== $("#h-maal-kr")) $("#h-maal-kr").value = tom(H.maalKr);
  if (document.activeElement !== $("#h-maal-ar")) $("#h-maal-ar").value = tom(H.maalAr);
  const goal = H.maalKr, ar = H.maalAr;
  if (!(goal > 0) || !(ar >= 1) || total <= 0) { el.innerHTML = goal > 0 || ar > 0 ? '<p class="empty">' + (goal > 0 ? "Skriv hvor mange år til du vil nå målet (1 til 50)." : "Skriv hvor mye du vil ha.") + "</p>" : ""; alle.hidden = true; tab.innerHTML = ""; return; }
  const months = ar * 12, naaV = new Map([["_KONTO", cash / total]]); ids.forEach((id, i) => naaV.set(id, (naaV.get(id) || 0) + amounts[i] / total));
  const har = maalSim(naaV, months), uten = kvantil(har.A.map(x => x * total), 0.5);
  // Månedssparingen som trengs for å nå målet i andelen p av forløpene
  const trengs = (B, p) => { const need = har.A.map((a, i) => (goal - total * a) / B[i]); const m = kvantil(need, p); return m <= 0 ? 0 : Math.ceil(m / 10) * 10; };
  const sjanse = (B, x) => { let n = 0; for (let i = 0; i < B.length; i++) if (total * har.A[i] + x * B[i] >= goal) n++; return n / B.length; };
  const rad = k => { const v = k ? maalKjop(k, ids, amounts, cash, total, naa) : naaV; if (!v) return null; const b = maalSim(v, months); return { k, b, mu: b.mu, t: MAAL_SIKKER.map(p => trengs(b.B, p)) }; };
  const valgt = H.risiko && H.risiko <= maksK ? H.risiko : null, r = rad(valgt) || rad(null);
  const c = H.kilde === "konto" ? 0 : H.mnd != null ? H.mnd : 0;
  const hva = valgt ? "med risiko " + valgt + " for de nye pengene" : "hvis nye penger fordeles slik du har det i dag";
  let h = '<div class="answer">' + (r.t[1] <= 0 ? "<strong>Det du har, holder trolig</strong>" + kr(total) + " blir i midten rundt " + kr(Math.round(uten / 1000) * 1000) + " om " + ar + " år uten mer sparing. Det når " + kr(goal) + " i minst 3 av 4 forløp."
    : "Du må spare omtrent<strong>" + kr(r.t[1]) + " i måneden</strong>for å nå " + kr(goal) + " om " + ar + " år i 3 av 4 forløp, " + hva + ".") + "</div>";
  h += '<p class="plain-note">' + "Siden regner med det du eier i dag, " + kr(total) + ", og selger ingenting. Uten mer sparing blir det i midten rundt " + kr(Math.round(uten / 1000) * 1000) + ". " +
    (r.t[1] > 0 ? "Vil du være sikrere (9 av 10 forløp), trengs " + kr(r.t[2]) + " i måneden. Holder halvparten av forløpene, trengs " + kr(r.t[0]) + ". " : "") +
    (c > 0 ? "Med " + kr(c) + " i måneden, som du har skrevet over, når du målet i <b>" + probText(sjanse(r.b.B, c)) + "</b> av forløpene. " : "") +
    (valgt ? "" : "Velg et risikotall over for å se hva det gir. ") + "Tallene er før skatt og prisstigning, og er et regneeksempel ut fra ekte uker fra 2008 til i dag, ikke et løfte.</p>";
  el.innerHTML = h; alle.hidden = false;
  if (!alle.open) { tab.innerHTML = ""; return; }
  const rader = [rad(null)]; for (let k = 1; k <= maksK; k++) { const x = rad(k); if (x) rader.push(x); }
  tab.innerHTML = "<p>Trengs i måneden for å nå " + kr(goal) + " om " + ar + " år. Kolonnene viser hvor mange av forløpene som skal nå målet. Det du eier, står som før i alle radene. Bare de nye pengene følger risikotallet. Trykk på et tall for å velge det.</p>" +
    '<div class="tbl-wrap"><table class="tb-n maal-tab"><thead><tr><th>Nye penger</th><th>5 av 10</th><th>3 av 4</th><th>9 av 10</th></tr></thead><tbody>' +
    rader.map(x => "<tr" + (x.k === valgt ? ' class="valgt"' : "") + "><td>" + (x.k ? '<button type="button" class="link-btn" data-maal-risiko="' + x.k + '">Risiko ' + x.k + "</button>" : "Som i dag") + "</td>" + x.t.map(t => "<td>" + (t <= 0 ? "0 kr" : kr(t)) + "</td>").join("") + "</tr>").join("") + "</tbody></table></div>";
}

/* ---------- Del planen: kode med valgene, ingenting sendes ---------- */
const SHARE_KEYS = ["muSet", "own", "funds", "stocks", "stockShare", "profile", "safe", "method", "riskMode", "targetVol", "targetMu", "cap", "shrink", "sim", "views", "years", "mode", "goalConf", "adv", "tax", "real"];
const SHARE_AMT = ["lump", "monthly", "goal"];
function planCode(withAmt) {
  const o = {}; for (const k of SHARE_KEYS.concat(withAmt ? SHARE_AMT : [])) o[k] = S[k];
  return "PLAN1-" + btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function readCode(txt) {
  const m = String(txt || "").trim().match(/PLAN1-([A-Za-z0-9_-]+)/); if (!m) return null;
  try { let b = m[1].replace(/-/g, "+").replace(/_/g, "/"); while (b.length % 4) b += "="; const o = JSON.parse(decodeURIComponent(escape(atob(b)))); return o && typeof o === "object" && !Array.isArray(o) ? o : null; } catch (e) { return null; }
}
function shareMsg(t) { const m = $("#share-msg"); m.textContent = t; m.hidden = !t; }

/* ---------- Min portefølje: lekepenger fra i dag, lagret i kontoen eller på enheten ---------- */
const MP_MAX = 300;
let MP = null, mpWhere = "venter", mpCanKonto = false, mpDb = null, mpUid = null, mpSel = "GLOBAL", mpBusy = false, mpAskDel = false;
const ICON_CLOUD = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 15.5h8.2a3.3 3.3 0 0 0 .4-6.6A4.6 4.6 0 0 0 5.8 8a3.8 3.8 0 0 0 .2 7.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
const ICON_DEVICE = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="5.5" y="2.5" width="9" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9 14.8h2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r("__timeout"), ms))]);
const mpDoc = () => mpDb.doc("data/users/" + mpUid + "/portefolje");
function mpMsg(t) { const m = $("#mp-msg"); if (!m) return; m.textContent = t; m.hidden = !t; }
function mpClean(o) {
  if (!o || typeof o.start !== "string" || !(+o.cash0 > 0) || !D || !D.Nd) return null;
  const start = o.start < D.dager[0] ? D.dager[0] : o.start;
  const trades = (Array.isArray(o.trades) ? o.trades : []).filter(t => t && typeof t.dato === "string" && isFinite(+t.kr) && (t.id === "_INN" || D.A.has(t.id)))
    .map(t => ({ dato: t.dato < start ? start : t.dato, id: t.id, kr: +t.kr, n: +t.n || 0 })).sort((a, b) => a.n - b.n);
  return { start, cash0: +o.cash0, trades };
}
function mpLocal() { const raw = store.get(KEY_MIN); if (!raw) return null; try { return mpClean(JSON.parse(raw)); } catch (e) { return null; } }
function mpShow() { const v = currentView(); if (v === "min") renderMin(); else if (v === "hjem" && D) renderHome(); }
async function mpConnect() {
  mpWhere = "venter"; mpCanKonto = false; mpShow();
  let db = null, user = null;
  try {
    const c = window.claude;
    if (c && typeof c.use === "function") {
      const r = await withTimeout(Promise.all([c.use("db"), c.use("user")]), 12000);
      if (r !== "__timeout") [db, user] = r;
    }
  } catch (e) { db = null; }
  if (db && user) {
    try { mpUid = await user.id(); } catch (e) { mpUid = null; }
    let can = null; try { can = await user.can("data.write"); } catch (e) { can = null; }
    mpCanKonto = !!mpUid && can !== false;
  }
  const local = mpLocal();
  if (mpCanKonto) {
    mpDb = db;
    try {
      const snap = await withTimeout(mpDoc().get(), 10000);
      if (snap === "__timeout") throw new Error("timeout");
      if (snap.exists) {
        const meta = snap.data() || {};
        const hs = await withTimeout(mpDoc().collection("handler").get(), 10000);
        if (hs === "__timeout") throw new Error("timeout");
        MP = mpClean({ start: meta.start, cash0: meta.cash0, trades: hs.docs.map(d => d.data()).filter(Boolean) }); mpWhere = "konto";
      } else if (snap.metadata && snap.metadata.fromCache) throw new Error("cache");
      else if (local) { MP = local; mpWhere = "lokal"; }
      else { MP = null; mpWhere = "konto"; }
    } catch (e) { mpWhere = "feil"; MP = local; if (local) mpWhere = "lokal"; }
  } else { MP = local; mpWhere = "lokal"; }
  mpShow();
}
function mpWriteFail(e) {
  const code = e && e.code;
  mpMsg(code === "invalid_argument" ? "Kontoen din kan ikke lagre på denne siden. Det krever at siden er delt med deg som «Contributor» eller mer. Bruk «Lagre bare på denne enheten» i stedet."
    : code === "quota_exceeded" ? "Lagringsplassen for siden er full. Slett porteføljen og start på nytt." : "Fikk ikke lagret. Sjekk nettet og prøv igjen.");
  if (code === "invalid_argument") mpCanKonto = false;
  return false;
}
const mpKey = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
async function mpSaveTrade(t) {
  if (mpWhere === "konto") { try { await mpDoc().collection("handler").doc(t.k).set({ dato: t.dato, id: t.id, kr: t.kr, n: t.n }); return true; } catch (e) { return mpWriteFail(e); } }
  return store.set(KEY_MIN, JSON.stringify(MP)) || (mpMsg("Nettleseren tillater ikke lagring her, så porteføljen blir borte når du lukker fanen."), true);
}
async function mpStart(localOnly) {
  if (mpBusy || !D || !D.Nd) return;
  const amount = parseKr($("#mp-amount").value), err = $("#mp-err");
  err.hidden = amount >= 1000; if (amount < 1000) { err.textContent = "Skriv inn minst 1 000 kr i lekepenger."; $("#mp-amount").focus(); return; }
  const p = { start: D.dager[D.Nd - 1], cash0: amount, trades: [] };
  mpBusy = true; mpMsg("");
  if (!localOnly && mpCanKonto && mpDb && mpWhere !== "feil") {
    try { await mpDoc().set({ start: p.start, cash0: p.cash0, laget: new Date().toISOString().slice(0, 10) }); MP = p; mpWhere = "konto"; }
    catch (e) { mpWriteFail(e); mpBusy = false; renderMin(); return; }
  } else {
    MP = p; mpWhere = "lokal";
    if (!store.set(KEY_MIN, JSON.stringify(MP))) mpMsg("Nettleseren tillater ikke lagring her, så porteføljen blir borte når du lukker fanen.");
  }
  mpBusy = false; renderMin(); $("#mp-asset").focus();
}
async function mpAdd(list) {
  if (mpBusy) return false;
  if (MP.trades.length + list.length > MP_MAX) { mpMsg("Porteføljen har nådd taket på " + MP_MAX + " handler og innskudd. Slett den nederst og start en ny for å fortsette."); return false; }
  mpBusy = true;
  for (const t of list) { t.k = mpKey(); t.n = Date.now() + list.indexOf(t); MP.trades.push(t); }
  let ok = true;
  if (mpWhere === "konto") { for (const t of list) { if (!(await mpSaveTrade(t))) { ok = false; break; } } }
  else ok = await mpSaveTrade(list[0]);
  if (!ok && mpWhere === "konto") { const keys = new Set(list.map(t => t.k)); MP.trades = MP.trades.filter(t => !keys.has(t.k)); }
  mpBusy = false; renderMin(); return ok;
}
function mpRun() { return M.paperRun(D, MP, "dag", D.Nd - 1); }
async function mpTrade(sign) {
  if (!MP) return;
  const t = D.Nd - 1, id = $("#mp-asset").value, px = M.priceDay(D, id, t);
  let amount = parseKr($("#mp-kr").value);
  if (amount <= 0) { mpMsg("Skriv inn et beløp."); $("#mp-kr").focus(); return; }
  if (!(px > 0)) { mpMsg("Fant ingen kurs for " + nm(id) + "."); return; }
  const run = mpRun();
  if (sign > 0) { if (amount > run.cash) { amount = Math.floor(run.cash); mpMsg(amount > 0 ? "Du hadde bare " + kr(run.cash) + " på konto, så du kjøpte for det." : "Du har ingen penger på konto. Sett inn flere lekepenger eller selg noe."); } else mpMsg(""); }
  else { const h = run.hold.find(x => x.id === id), have = h ? h.v : 0; if (amount > have) { amount = Math.floor(have); mpMsg(amount > 0 ? "Du eide bare for " + kr(have) + ", så du solgte alt." : "Du eier ikke " + nm(id) + "."); } else mpMsg(""); }
  if (amount <= 0) return;
  await mpAdd([{ dato: D.dager[t], id, kr: sign * amount }]);
}
async function mpBuyPlan() {
  const P = minPlan(); if (!MP) return;
  if (!P) { mpMsg("Du har ikke laget en plan ennå. Gjør det under «Lag en plan» først."); return; }
  const t = D.Nd - 1, cash = Math.floor(mpRun().cash);
  if (cash <= 0) { mpMsg("Du har ingen penger på konto."); return; }
  const list = []; P.ids.forEach((id, i) => { const amt = Math.floor(cash * P.w[i]); if (amt >= 1 && M.priceDay(D, id, t) > 0) list.push({ dato: D.dager[t], id, kr: amt }); });
  if (!list.length) { mpMsg("Planen din har ingenting å kjøpe. Alt står på sparekonto."); return; }
  if (await mpAdd(list)) mpMsg("Kjøpte planen din for " + kr(list.reduce((s, x) => s + x.kr, 0)) + ". " + pct(P.cash) + " står igjen på konto som sparekonto.");
}
async function mpDeposit() {
  if (!MP) return;
  const amount = parseKr($("#mp-dep").value);
  if (!(amount > 0)) { mpMsg("Skriv inn et beløp."); return; }
  if (await mpAdd([{ dato: D.dager[D.Nd - 1], id: "_INN", kr: amount }])) mpMsg("Satte inn " + kr(amount) + " lekepenger på konto.");
}
async function mpDeleteAsk() {
  const b = $("#mp-del");
  if (!mpAskDel) { mpAskDel = true; b.textContent = "Trykk igjen for å slette for godt"; setTimeout(() => { mpAskDel = false; if (b) b.textContent = "Slett porteføljen"; }, 5000); return; }
  mpAskDel = false; b.textContent = "Slett porteføljen";
  if (mpWhere === "konto") {
    mpBusy = true;
    try {
      const hs = await mpDoc().collection("handler").get();
      for (const d of hs.docs) await mpDoc().collection("handler").doc(d.id).delete();
      await mpDoc().delete();
    } catch (e) { mpBusy = false; mpMsg("Fikk ikke slettet alt. Prøv igjen."); return; }
    mpBusy = false;
  } else store.del(KEY_MIN);
  MP = null; if (mpWhere === "lokal" && mpCanKonto) mpWhere = "konto";
  mpMsg("Porteføljen er slettet."); renderMin();
}
function renderMin() {
  const where = $("#mp-where");
  const nb = D && D.Nd ? dateNo(D.dager[D.Nd - 1]) : "";
  if (mpWhere === "venter") where.innerHTML = ICON_CLOUD + "<span>Ser etter porteføljen din …</span>";
  else if (mpWhere === "konto") where.innerHTML = ICON_CLOUD + "<span><b>Lagres i Claude-kontoen din.</b> Du finner den igjen på mobil og PC når du er logget inn. Bare du kan se den.</span>";
  else if (mpWhere === "feil") where.innerHTML = ICON_DEVICE + "<span>Fikk ikke kontakt med kontoen din akkurat nå.</span>";
  else where.innerHTML = ICON_DEVICE + "<span><b>Lagres bare på denne enheten.</b> " + (mpCanKonto ? "Du har valgt det selv." : document.documentElement.classList.contains("pa-nett") ? "Den ligger i denne nettleseren til du sletter den. Ingen konto, og ingen andre kan se den." : "For å lagre i kontoen må du være logget inn på claude.ai, og siden må være delt med deg som «Contributor» eller mer. Ellers ligger porteføljen i denne nettleseren til du sletter den.") + "</span>";
  const has = !!MP;
  $("#mp-setup").hidden = has; $("#mp-play").hidden = !has; $("#view-min .sheet").classList.toggle("res-first", has);
  $("#mp-local").hidden = !(mpCanKonto && mpWhere === "konto");
  $("#mp-retry").hidden = mpWhere !== "feil";
  $("#mp-go").textContent = mpWhere === "konto" ? "Start og lagre i kontoen min" : "Start og lagre på denne enheten";
  $("#mp-go").disabled = mpWhere === "venter" || !D;
  if (!D) return;
  if (!has) {
    $("#mp-title").textContent = mpWhere === "venter" ? "Kobler til …" : "Start en portefølje i dag";
    $("#mp-pill").hidden = true; pfClear("mp");
    $("#mp-head").innerHTML = '<p class="empty">Du starter med kursene fra ' + esc(nb) + ". Etter hvert som siden får nye kurser, ser du hvordan valgene dine hadde gått med ekte penger, sammenlignet med Oslo Børs og planen din.</p>";
    $("#mp-hold").innerHTML = '<p class="empty">Ingen kjøp ennå.</p>';
    return;
  }
  const tNow = D.Nd - 1, run = mpRun();
  $("#mp-now").textContent = nb;
  $("#mp-asset").innerHTML = lkAssetOptions(mpSel);
  const px = M.priceDay(D, mpSel, tNow);
  $("#mp-price").textContent = px > 0 ? nm(mpSel) + ": kurs " + nfd(2).format(px) + " kr (justert for utbytte). På konto: " + kr(run.cash) + "." : "Fant ingen kurs for " + nm(mpSel) + ".";
  $("#mp-log").innerHTML = MP.trades.length ? MP.trades.slice().reverse().map(tr => "<div>" + esc(dateNo(tr.dato)) + ": " + (tr.id === "_INN" ? "<b>Satte inn</b> " + kr(tr.kr) : "<b>" + (tr.kr >= 0 ? "Kjøpte" : "Solgte") + "</b> " + esc(D.A.has(tr.id) ? nm(tr.id) : tr.id) + " for " + kr(Math.abs(tr.kr))) + "</div>").join("") : "<div>Ingen handler ennå.</div>";
  $("#mp-title").textContent = "Lekeporteføljen din";
  $("#mp-pill").hidden = false; $("#mp-pill").textContent = "Siden " + dateNo(MP.start);
  renderPf("mp", MP);
}

/* ---------- Slik funker det ---------- */
const FLOW = [["m-data", "Kursene", "Ukekurser siden 2008"], ["m-risk", "Svingning", "Standardavvik, samvariasjon, krymping"], ["m-mu", "Forventning", "CAPM og egne meninger"], ["m-w", "Vektene", "Lik risiko eller Markowitz"], ["m-safe", "Trygg del", "Fallgrense eller ønsket risiko"], ["m-sim", "Fremtiden", "2 000 forløp av ekte uker"], ["m-tax", "Skatt", "ASK og prisstigning"], ["m-wf", "Testen", "Metodene mot historien"], ["m-fx", "Valuta", "Kronekurs og valutasikring"]];
function renderMethod() {
  document.querySelectorAll(".m-rf").forEach(e => { e.textContent = pctTrim(S.rf); });
  document.querySelectorAll(".m-mrp").forEach(e => { e.textContent = pctTrim(S.mrp); });
  document.querySelectorAll(".m-fee").forEach(e => { e.textContent = pctTrim(S.fee); });
  document.querySelectorAll(".m-hist").forEach(e => { e.textContent = S.histYears + " årene"; });
  document.querySelectorAll(".m-date").forEach(e => { e.textContent = dateNo(D.meta.oppdatert); });
  document.querySelectorAll(".m-kpra").forEach(e => { e.textContent = pctTrim(D.rateNow); });
  document.querySelectorAll(".m-skj").forEach(e => { e.textContent = pctTrim(S.skj); });
  document.querySelectorAll(".m-infl").forEach(e => { e.textContent = pctTrim(S.infl); });
  $("#m-r3").textContent = D.rente3 != null ? pctTrim(D.rente3) : "–";
  { const mg = S.rf + S.mrp - S.fee, mal = 0.07, a = (mal - S.rf) / (mg - S.rf);
    $("#m-eks").textContent = mg > mal && a > 0 ? "ønsker du 7\u00a0% i året, og indeksfondet gir " + nfd(1).format(100 * mg) + "\u00a0% i snitt, må " + pct(a) + " stå i fondet: " + nfd(1).format(100 * S.rf) + "\u00a0% + " + pct(a) + " × (" + nfd(1).format(100 * mg) + "\u00a0% − " + nfd(1).format(100 * S.rf) + "\u00a0%) = 7\u00a0%. Resten står på sparekonto." : "med tallene du har valgt under «Modellen», kan ikke et indeksfond alene gi 7 % i snitt."; }
  $("#m-count").textContent = assetsOf("fond").length + " indeksfond, 1 rentefond og " + assetsOf("aksje").length + " aksjer";
  $("#flow").innerHTML = FLOW.map((f, i) => '<a href="#metode" data-scroll="' + f[0] + '"><span class="n">' + (i + 1) + "</span><b>" + f[1] + "</b><small>" + f[2] + "</small></a>").join("");
  const N = D.N, t0 = N - 1 - 260; let best = null;
  for (const a of assetsOf("aksje")) if (a.first <= t0) { const c = Math.pow(a.p[N - 1] / a.p[t0], 1 / 5) - 1; if (!best || c > best.c) best = { a, c }; }
  if (best) $("#m-why").textContent = "Hvorfor ikke bare bruke historikken? " + best.a.navn + " har steget " + pct(best.c) + " i året de siste fem årene. Å regne med det videre ville gitt urealistiske tall. Svingninger og samvariasjon er mye mer stabile enn avkastning, så det er dem vi henter fra historikken.";
  for (const x of ["shrink", "capm", "bl", "w", "safe", "sim"]) $("#live-" + x).innerHTML = "";
  const P = minPlan(); if (!P) return;
  const st = P.st, cfg = cfgOf();
  $("#live-shrink").innerHTML = "I planen din: " + (cfg.shrink ? "δ = <b>" + nfd(2).format(st.delta) + "</b>, altså " + pct(st.delta) + " av veien mot snittkorrelasjonen <b>" + nfd(2).format(st.rbar || 0) + "</b>." : "krympingen er slått av.") + " Svingningen er målt over " + NF0.format(st.W) + " uker.";
  const iS = P.ids.findIndex(id => D.A.get(id).t === "aksje"), iX = iS >= 0 ? iS : 0, ax = D.A.get(P.ids[iX]);
  $("#live-capm").innerHTML = ax.t === "aksje"
    ? esc(ax.navn) + ": målt beta <b>" + nfd(2).format(st.beta[iX]) + "</b>, justert ⅔ × " + nfd(2).format(st.beta[iX]) + " + ⅓ = <b>" + nfd(2).format(st.bAdj[iX]) + "</b>. Forventet avkastning: " + pctTrim(S.rf) + " + " + nfd(2).format(st.bAdj[iX]) + " × " + pctTrim(S.mrp) + " = <b>" + pct(st.muCapm[iX], 1) + "</b>."
    : esc(ax.navn) + ": forventet " + pct(st.muCapm[iX], 1) + ".";
  $("#live-bl").innerHTML = st.viewsUsed.length ? st.viewsUsed.map(v => "Du tror " + esc(nm(v.id)) + " gir <b>" + pct(v.q, 1) + "</b> (sikkerhet " + pct(v.c) + "). CAPM sa " + pct(v.fra, 1) + ", blandingen gir <b>" + pct(v.til, 1) + "</b>.").join(" ") + " Meninger flytter også plasseringer som beveger seg likt." : "Du har ingen meninger lagt inn. Bytt til avansert visning og legg til en under «Modellen» for å se hvordan den virker.";
  const top = P.ids.map((id, i) => ({ id, w: P.w[i], rc: Math.max(0, P.rc[i]), v: st.vol[i] })).sort((a, b) => b.w - a.w).slice(0, 3);
  $("#live-w").innerHTML = "I planen din (" + (cfg.method === "mv" ? "Markowitz" : cfg.method === "ew" ? "lik vekt" : "lik risiko") + "): " + top.map(t => esc(nm(t.id)) + " har <b>" + pct(t.w, 1) + "</b> av pengene og <b>" + pct(t.rc, 1) + "</b> av svingningene (svinger " + pct(t.v) + " alene)").join("; ") + ".";
  $("#live-safe").innerHTML = P.risky.length ? "I planen din står <b>" + pct(1 - P.cash - (P.b > 0 ? (1 - P.a) * P.b : 0)) + "</b> i fond og aksjer" + (P.b > 0 ? ", <b>" + pct((1 - P.a) * P.b) + "</b> i rentefond" : "") + " og <b>" + pct(P.cash) + "</b> på sparekonto. Største fall siden 2008: " + pct(P.dd) + ". Forventet " + pct(P.mu, 1) + " per år med " + pct(P.vol, 1) + " svingning." : "Alt står trygt.";
  if (lastSim) $("#live-sim").innerHTML = "I planen din: middels <b>" + kr(lastSim.end.p50) + "</b> om " + S.years + " år før skatt. Største fall underveis var mer enn " + pct(lastSim.dd50) + " i halvparten av forløpene og mer enn " + pct(lastSim.dd90) + " i 1 av 10.";
}

/* ---------- Inndata ---------- */
function syncInputs() {
  if ($("#in-c2")) { $("#in-c2").value = +(S.c2 * 100).toFixed(2); $("#in-c3").value = +(S.c3 * 100).toFixed(2); }
  $("#in-lump").value = tom(S.lump); $("#in-monthly").value = tom(S.monthly); $("#in-goal").value = tom(S.goal);
  $("#in-years").value = tom(S.years); $("#in-share").value = Math.round(S.stockShare * 100);
  $("#in-rf").value = +(S.rf * 100).toFixed(2); $("#in-mrp").value = +(S.mrp * 100).toFixed(2); $("#in-fee").value = +(S.fee * 100).toFixed(2); $("#in-hist").value = String(S.histYears);
  $("#in-infl").value = +(S.infl * 100).toFixed(2); $("#in-skj").value = +(S.skj * 100).toFixed(2);
  $("#in-tvol").value = +(S.targetVol * 100).toFixed(1); $("#in-cap").value = Math.round(S.cap * 100);
  $("#in-shrink").checked = S.shrink; $("#in-tax").checked = S.tax; $("#in-real").checked = S.real;
  renderStepState();
}
const setRadio = (sel, attr, val) => document.querySelectorAll(sel + " [" + attr + "]").forEach(b => b.setAttribute("aria-checked", String(b.getAttribute(attr) === val)));
function renderStepState() {
  document.body.classList.toggle("simple", !S.adv);
  $("#mode-simple").setAttribute("aria-checked", String(!S.adv)); $("#mode-adv").setAttribute("aria-checked", String(S.adv));
  const goal = S.mode === "maal";
  $("#mode-fast").setAttribute("aria-checked", String(!goal)); $("#mode-maal").setAttribute("aria-checked", String(goal));
  $("#f-goal").hidden = !goal; $("#f-monthly").hidden = goal; $("#f-conf").hidden = !goal;
  $("#lbl-lump").textContent = goal ? "Det du har nå" : "Engangsbeløp nå";
  $("#lbl-years").textContent = goal ? "Når vil du nå målet?" : "Hvor lenge skal pengene stå?";
  document.querySelectorAll("#conf-chips .chip").forEach(b => b.setAttribute("aria-checked", String(Math.abs(+b.dataset.conf - S.goalConf) < 1e-9)));
  const rm = S.adv ? S.riskMode : "mu";
  setRadio("#rmode", "data-rm", rm);
  $("#prof-box").hidden = rm !== "fall"; $("#f-tvol").hidden = rm !== "vol"; $("#f-tmu").hidden = rm !== "mu";
  $("#out-tvol").textContent = S.muSet === true ? pct(S.targetVol, 1) : "Ikke valgt"; $("#in-tvol").classList.toggle("tom", S.muSet !== true);
  $("#profile-chips").innerHTML = PROFILER.map((p, i) => '<button type="button" class="chip" role="radio" id="prof-' + (i + 1) + '" data-p="' + (i + 1) + '" aria-checked="' + (S.muSet === true && S.profile === i + 1) + '">' + esc(p.navn) + "</button>").join("");
  $("#profile-desc").innerHTML = S.muSet !== true ? "Velg det fallet du tror du hadde holdt ut." : "<b>" + esc(PROFILER[S.profile - 1].navn) + ".</b> " + esc(PROFILER[S.profile - 1].tekst);
  setRadio("#safe-tg", "data-safe", S.safe);
  setRadio("#method-tg", "data-m", S.method); $("#method-hint").textContent = METHOD_HINT[S.method];
  $("#f-cap").hidden = S.method !== "mv"; $("#out-cap").textContent = pct(S.cap);
  setRadio("#sim-tg", "data-sim", S.sim); fillRanges();
  if (!D) return;
  $("#safe-hint").textContent = S.safe === "spare" ? "Pengene som ikke investeres, står på sparekonto. De svinger ikke." : S.safe === "halv" ? "Halvparten av den trygge delen står på sparekonto og halvparten i et rentefond med statsobligasjoner. Rentefondet kan gi litt mer eller litt mindre enn sparekontoen, alt etter rentene, og faller litt når rentene stiger." : "Rentefond med statsobligasjoner. Treårsrenten er nå " + (D.rente3 != null ? pctTrim(D.rente3) : "ukjent") + ", og fondet faller litt når rentene stiger.";
  const chk = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2 5 8.6l4.6-5" fill="none" stroke="var(--on-accent)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  $("#fund-list").innerHTML = assetsOf("fond").map(a => '<button type="button" class="fund" id="fund-' + a.id + '" data-f="' + a.id + '" aria-pressed="' + S.funds.includes(a.id) + '"><span class="box">' + chk + "</span><b>" + esc(a.navn) + "</b><small>" + esc(a.beskr) + "</small></button>").join("");
  const stocks = S.stocks.filter(id => D.A.has(id));
  $("#stock-chips").innerHTML = stocks.length ? stocks.map(id => '<span class="schip">' + esc(nm(id)) + '<button type="button" data-rm="' + id + '" aria-label="Fjern ' + esc(nm(id)) + '">×</button></span>').join("") : '<span class="hint">Ingen enkeltaksjer valgt.</span>';
  const bySec = {};
  for (const a of assetsOf("aksje")) if (!stocks.includes(a.id)) (bySec[a.sektor] = bySec[a.sektor] || []).push(a);
  let opt = '<option value="">+ Legg til en aksje …</option>';
  for (const sec of Object.keys(bySec).sort((x, y) => x.localeCompare(y, "nb"))) opt += '<optgroup label="' + esc(sec) + '">' + bySec[sec].sort((x, y) => x.navn.localeCompare(y.navn, "nb")).map(a => '<option value="' + a.id + '">' + esc(a.navn) + " (" + a.id + ")</option>").join("") + "</optgroup>";
  $("#add-stock").innerHTML = opt;
  const funds = S.funds.filter(id => D.A.has(id)), forced = !stocks.length ? 0 : !funds.length ? 1 : null, mv = S.adv && S.method === "mv";
  $("#f-share").hidden = forced != null;
  const sh = $("#in-share"); sh.disabled = forced != null || mv; sh.value = Math.round((forced != null ? forced : S.stockShare) * 100);
  $("#out-share").textContent = mv ? "velges av Markowitz" : pct(forced != null ? forced : S.stockShare);
  $("#share-hint").textContent = mv ? "Med Markowitz bestemmer optimeringen hvor mye som går i aksjer." : forced === 0 ? "Legg til aksjer over hvis du vil eie enkeltaksjer." : forced === 1 ? "Du har ikke valgt noe fond, så alt investeres i aksjene." : "Resten går i fondene. Enkeltaksjer får ikke høyere avkastning enn det risikoen mot børsen (beta) tilsier, men de svinger mer.";
  renderViews(); fillRanges();
}
function renderViews() {
  if (!D) return;
  const ids = [...S.funds, ...S.stocks].filter(id => D.A.has(id));
  S.views = S.views.filter(v => ids.includes(v.id));
  $("#views").innerHTML = S.views.map((v, i) =>
    '<div class="view-row"><label class="vh" for="vw-id-' + i + '">Plassering</label><select id="vw-id-' + i + '" data-vi="' + i + '">' + ids.map(id => '<option value="' + id + '"' + (id === v.id ? " selected" : "") + ">" + esc(nm(id)) + "</option>").join("") + "</select>" +
    '<label class="vh" for="vw-q-' + i + '">Forventet avkastning i prosent</label><input id="vw-q-' + i + '" data-vq="' + i + '" type="number" step="0.5" value="' + +(v.q * 100).toFixed(1) + '" aria-label="Forventet avkastning, prosent">' +
    '<button type="button" class="x-btn" data-vdel="' + i + '" aria-label="Fjern meningen">×</button>' +
    '<div class="chips" role="radiogroup" aria-label="Hvor sikker er du?">' + ["lav", "middels", "hoy"].map(c => '<button type="button" class="chip" role="radio" data-vc="' + i + '" data-c="' + c + '" aria-checked="' + (v.c === c) + '">' + (c === "hoy" ? "Ganske sikker" : c === "middels" ? "Litt sikker" : "Usikker") + "</button>").join("") + "</div></div>").join("") || '<p class="hint">Ingen meninger. Da brukes bare CAPM.</p>';
}
function renderTest() {
  let h = "";
  TEST.forEach((t, i) => { h += "<fieldset><legend>" + (i + 1) + ". " + esc(t.q) + "</legend>" + t.a.map((a, j) => '<label><input type="radio" name="tq' + i + '" id="tq' + i + "-" + j + '" value="' + j + '"' + (testAns[i] === j ? " checked" : "") + ">" + esc(a) + "</label>").join("") + "</fieldset>"; });
  h += '<div class="test-res" id="test-res" aria-live="polite"></div>';
  $("#risktest").innerHTML = h; renderTestResult();
}
function renderTestResult() {
  const el = $("#test-res"); if (!el) return;
  const n = testAns.filter(x => x != null).length;
  if (n < TEST.length) { el.innerHTML = '<span class="hint">Svar på alle fem spørsmålene for å få et forslag (' + n + " av 5).</span>"; return; }
  const score = testAns.reduce((a, b) => a + b, 0);
  let p = score <= 3 ? 1 : score <= 6 ? 2 : score <= 9 ? 3 : score <= 12 ? 4 : 5;
  const why = [];
  if (testAns[0] === 0 && p > 2) { p = 2; why.push("Du kan trenge pengene innen to år, så profilen er satt ned."); }
  if (testAns[0] === 1 && p > 3) { p = 3; why.push("Du kan trenge pengene innen fem år, så profilen er satt ned."); }
  if (testAns[0] === 3 && testAns[1] >= 2 && p < 5) { p++; why.push("Du har mer enn ti år og lar pengene stå i et fall. Med så lang tid rekker verdien å hente seg inn igjen, så profilen er satt opp ett trinn."); }
  const buffer = testAns[3] === 0, rk = rtForProfile(p);
  el.innerHTML = (buffer ? '<div class="test-varsel"><b>Bygg opp en buffer først.</b> Du har ikke penger til uforutsette utgifter. Sett av noen månedslønner på sparekonto før du investerer, så du slipper å selge når det går dårlig.</div>' : "") +
    "<div>" + esc(PROFILER[p - 1].tekst.replace(/^Tåler at/, "Du tåler trolig at")) + (rk ? " Det blir <b>risiko " + rk + " av 7</b> (" + RT_ORD[rk - 1] + "). Det er samme skala som på faktaarkene til fond, der et globalt indeksfond er 4." + (rk < 4 ? " Lavere enn 4 betyr at en del står trygt på sparekonto." : "") : "") + (harValgt() ? " Med fondene du har valgt" : " Til du velger fond selv, regner siden med et globalt og et norsk indeksfond. Da") + " passer rundt <b>" + pct(muForProfile(p), 1) + "</b> i året." + (harValgt() ? "" : " Velger du andre fond, regnes prosenten ut på nytt, så fallet du tåler, er det samme.") + "</div>" + why.map(w => '<div class="hint">' + esc(w) + "</div>").join("") +
    '<button type="button" class="btn" id="test-use" data-p="' + p + '">Bruk ' + pct(muForProfile(p), 1) + " i året</button>";
}

let pending = false;
function schedule() { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; renderCurrent(); save(); }); }
let moneyTimer = 0;
let saveTimer = 0;
// Sletter en annen fane alt eller fjerner «Husk», slutter også denne fanen å lagre (og glemmer Min portefølje fra enheten)
window.addEventListener("storage", e => {
  if (e.key === null || e.key === KEY_REMEMBER) if (remember && store.get(KEY_REMEMBER) !== "1") { remember = false; clearTimeout(saveTimer); document.querySelectorAll("[data-remember]").forEach(c => { c.checked = false; }); }
  if (e.key === null || e.key === KEY_MIN) if (mpWhere === "lokal" && MP && store.get(KEY_MIN) == null) { MP = null; if (D) renderMin(); }
});
function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(save, 400); }
function scheduleSoon() { clearTimeout(moneyTimer); moneyTimer = setTimeout(schedule, 220); }

function bind() {
  if (matchMedia("(max-width:640px)").matches) $("#h-slik").open = false;
  // På mobil ruller logoen bort, mens fanene blir stående øverst
  const topp = () => { const t = document.querySelector(".top .tabs"), h = document.querySelector(".top"); if (t && h) h.style.setProperty("--top-skjul", -Math.max(0, Math.round(t.getBoundingClientRect().top - h.getBoundingClientRect().top)) + "px"); };
  topp(); addEventListener("resize", topp);
  { const t = document.querySelector(".top .tabs"); if (t) { const f = () => t.classList.toggle("rullet", t.scrollLeft > 4); t.addEventListener("scroll", f, { passive: true }); f(); } }   // på mobil er forklaringen lukket, så rådene kommer først
  const money = (id, key) => { const el = $(id); el.addEventListener("input", () => { S[key] = parseKr(el.value); scheduleSoon(); }); el.addEventListener("blur", () => { el.value = tom(S[key]); }); };
  money("#in-lump", "lump"); money("#in-monthly", "monthly"); money("#in-goal", "goal");
  $("#in-years").addEventListener("input", e => { S.years = Math.min(40, parseKr(e.target.value)); scheduleSoon(); });
  $("#in-years").addEventListener("blur", e => { e.target.value = tom(S.years); });
  $("#r-empty").addEventListener("click", e => { const b = e.target.closest("[data-felt]"); if (!b) return; const f = document.getElementById(b.dataset.felt); if (!f) return; f.scrollIntoView({ block: "center" }); f.focus({ preventScroll: true }); });
  $("#film-btn").addEventListener("click", () => filmKnapp(film));
  $("#pfilm-btn").addEventListener("click", () => filmKnapp(pfilm));
  $("#hfilm-btn").addEventListener("click", () => filmKnapp(hfilm));
  $("#h-res-v").addEventListener("input", e => { if (res) { res.egen = parseKr(e.target.value); schedule(); } });
  $("#h-res-v").addEventListener("blur", e => { e.target.value = tom(res ? res.egen : 0); });
  document.addEventListener("click", e => { if (D && e.target.closest("[data-lag]")) lagPlan(); });
  $("#mode-simple").addEventListener("click", () => { if (S.adv && S.riskMode !== "mu") { const P = S.muSet === true ? visPlan() : null; if (P) S.targetMu = dn1000(P.mu); S.riskMode = "mu"; } S.adv = false; renderStepState(); schedule(); });
  $("#mode-adv").addEventListener("click", () => { S.adv = true; renderStepState(); schedule(); });
  $("#mode-fast").addEventListener("click", () => { S.mode = "fast"; renderStepState(); schedule(); });
  $("#mode-maal").addEventListener("click", () => { S.mode = "maal"; renderStepState(); schedule(); });
  $("#conf-chips").addEventListener("click", e => { const b = e.target.closest("[data-conf]"); if (!b) return; S.goalConf = +b.dataset.conf; renderStepState(); schedule(); });
  $("#profile-chips").addEventListener("click", e => { const b = e.target.closest("[data-p]"); if (!b) return; S.profile = +b.dataset.p; S.muSet = true; renderStepState(); schedule(); $("#prof-" + S.profile).focus(); });
  $("#rmode").addEventListener("click", e => { const b = e.target.closest("[data-rm]"); if (!b || b.dataset.rm === S.riskMode) return;
    // Et valg som er gjort, oversettes til den nye målestokken
    if (S.muSet === true) { const P = visPlan(); if (P) { S.targetMu = dn1000(P.mu); S.targetVol = clamp(Math.round(P.vol * 200) / 200, 0.01, 0.3); S.profile = Math.max(1, PROFILER.filter(x => x.L <= P.dd + 0.005).length); } }
    S.riskMode = b.dataset.rm; $("#in-tvol").value = +(S.targetVol * 100).toFixed(1); renderStepState(); schedule(); });
  $("#safe-tg").addEventListener("click", e => { const b = e.target.closest("[data-safe]"); if (!b) return; S.safe = b.dataset.safe; renderStepState(); schedule(); });
  $("#method-tg").addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (!b) return; S.method = b.dataset.m; renderStepState(); schedule(); });
  $("#sim-tg").addEventListener("click", e => { const b = e.target.closest("[data-sim]"); if (!b) return; S.sim = b.dataset.sim; renderStepState(); schedule(); });
  $("#in-tvol").addEventListener("input", e => { S.targetVol = +e.target.value / 100; S.muSet = true; e.target.classList.remove("tom"); $("#out-tvol").textContent = pct(S.targetVol, 1); scheduleSoon(); });
  // Avkastningen: samme valg på forsiden og i planen. Tallene følger fingeren, simuleringen kommer rett etter.
  const settMaal = (p, v) => {
    S.own = null; if (S.riskMode !== "mu") { S.riskMode = "mu"; renderStepState(); }
    maalMsg = ""; const R = visPlan().range, lo = dn1000(R[0]), hi = up1000(R[1]);
    if (v == null) { S.muSet = false; S.targetMu = 0; }
    else { if (v > hi + 1e-9) maalMsg = "Du kan høyst velge " + pct(hi, 1) + "."; else if (v < lo - 1e-9) maalMsg = "Sparekontoen alene gir " + pct(lo, 1) + "."; S.targetMu = +clamp(v, lo, hi).toFixed(4); S.muSet = true; }
    renderTarget(p); if (p === "in") { if (planVises()) renderAlloc(getPlan()); scheduleSoon(); } else { renderHomePlan(); saveSoon(); }
  };
  for (const p of ["hp", "in"]) {
    $("#" + p + "-tmu").addEventListener("input", e => { if (D) settMaal(p, +e.target.value / 100); });
    const f = $("#" + p + "-mu");
    f.addEventListener("input", () => { if (!D) return; const s = f.value.replace(",", ".").replace(/[^\d.]/g, ""), v = parseFloat(s); settMaal(p, isFinite(v) ? v / 100 : null); });
    f.addEventListener("blur", () => { if (D) { renderTarget(p); maalMsg = ""; } });
    f.addEventListener("keydown", e => { if (e.key === "Enter") f.blur(); });
  }
  for (const id of ["#w-grp", "#w-each"]) $(id).addEventListener("input", e => { const k = e.target.dataset.w; if (k) setWeight(k.split(" "), +e.target.value / 100); });
  $("#r-own").addEventListener("click", e => { if (e.target.closest("[data-own-reset]")) { S.own = null; schedule(); $("#r-title").scrollIntoView({ block: "nearest" }); } });
  for (const pre of ["hj", "mp"]) {
    $("#" + pre + "-per").addEventListener("click", e => { const b = e.target.closest("[data-per]"); if (!b) return; pfUi[pre].per = b.dataset.per; renderCurrent(); const n = $("#" + pre + '-per [data-per="' + b.dataset.per + '"]'); if (n) n.focus(); });
    $("#" + pre + "-keys").addEventListener("click", e => { const b = e.target.closest("[data-key]"); if (!b) return; pfUi[pre].key = pfUi[pre].key === b.dataset.key ? "" : b.dataset.key; renderCurrent(); const n = $("#" + pre + '-keys [data-key="' + b.dataset.key + '"]'); if (n) n.focus(); });
  }
  document.addEventListener("input", e => { if (e.target.type === "range") fillRange(e.target); });
  $("#in-cap").addEventListener("input", e => { S.cap = +e.target.value / 100; $("#out-cap").textContent = pct(S.cap); scheduleSoon(); });
  $("#in-shrink").addEventListener("change", e => { S.shrink = e.target.checked; schedule(); });
  $("#in-tax").addEventListener("change", e => { S.tax = e.target.checked; schedule(); });
  $("#in-real").addEventListener("change", e => { S.real = e.target.checked; schedule(); });
  $("#btn-test").addEventListener("click", e => { const box = $("#risktest"), open = box.hidden; box.hidden = !open; e.target.setAttribute("aria-expanded", String(open)); if (open) renderTest(); });
  $("#risktest").addEventListener("change", e => { const m = e.target.name && e.target.name.match(/^tq(\d)$/); if (m) { testAns[+m[1]] = +e.target.value; renderTestResult(); } });
  $("#risktest").addEventListener("click", e => { if (e.target.id === "test-use") { S.profile = +e.target.dataset.p; S.targetMu = muForProfile(S.profile); S.testP = S.profile; S.testMu = S.testMu0 = S.targetMu; muEndret = null; S.muSet = true; S.own = null; S.riskMode = "mu"; renderStepState(); $("#risktest").hidden = true; $("#btn-test").setAttribute("aria-expanded", "false"); renderStepState(); schedule(); } });
  $("#fund-list").addEventListener("click", e => { const b = e.target.closest("[data-f]"); if (!b) return; const id = b.dataset.f; S.funds = S.funds.includes(id) ? S.funds.filter(x => x !== id) : [...S.funds, id]; renderStepState(); schedule(); const nb = $("#fund-" + id); if (nb) nb.focus(); });
  $("#stock-chips").addEventListener("click", e => { const b = e.target.closest("[data-rm]"); if (!b) return; S.stocks = S.stocks.filter(x => x !== b.dataset.rm); renderStepState(); schedule(); $("#add-stock").focus(); });
  $("#add-stock").addEventListener("change", e => { const id = e.target.value; if (id && !S.stocks.includes(id)) { S.stocks = [...S.stocks, id]; renderStepState(); schedule(); } e.target.value = ""; });
  $("#in-share").addEventListener("input", e => { S.stockShare = +e.target.value / 100; $("#out-share").textContent = pct(S.stockShare); scheduleSoon(); });
  $("#btn-reset").addEventListener("click", () => { const keep = { rf: S.rf, mrp: S.mrp, fee: S.fee, histYears: S.histYears, adv: S.adv, infl: S.infl, skj: S.skj }; S = Object.assign(copy(DEFAULTS), keep); sanitize(); syncInputs(); schedule(); });
  $("#fan-table-btn").addEventListener("click", e => { const t = $("#fan-table"), open = t.hidden; t.hidden = !open; e.target.setAttribute("aria-expanded", String(open)); e.target.textContent = open ? "Skjul tabellen" : "Vis tallene år for år"; if (open) renderFanTable(); });
  $("#detaljer").addEventListener("toggle", () => { if ($("#detaljer").open) renderDetails(lastPlan); });
  $("#wf-card").addEventListener("toggle", () => { if ($("#wf-card").open) { $("#wf-body").innerHTML = '<p class="hint">Regner …</p>'; setTimeout(renderWF, 30); } });
  $("#fx-card").addEventListener("toggle", () => { if ($("#fx-card").open) renderFX(); });
  const num = (id, key, f) => $(id).addEventListener("input", e => { const v = parseFloat(String(e.target.value).replace(",", ".")); if (isFinite(v)) { S[key] = f(v); scheduleSoon(); } });
  num("#in-rf", "rf", v => clamp(v, 0, 15) / 100); num("#in-mrp", "mrp", v => clamp(v, 0, 12) / 100); num("#in-fee", "fee", v => clamp(v, 0, 3) / 100);
  num("#in-infl", "infl", v => clamp(v, 0, 10) / 100); num("#in-skj", "skj", v => clamp(v, 0, 10) / 100);
  $("#in-hist").addEventListener("change", e => { S.histYears = +e.target.value; schedule(); });
  // Meninger
  $("#view-add").addEventListener("click", () => { const ids = [...S.funds, ...S.stocks].filter(id => D && D.A.has(id)); if (!ids.length) return; const used = S.views.map(v => v.id); const id = ids.find(x => !used.includes(x)) || ids[0]; const P = getPlan(); const i = P ? P.ids.indexOf(id) : -1; S.views.push({ id, q: i >= 0 ? Math.round(P.st.muCapm[i] * 1000 + 20) / 1000 : 0.1, c: "middels" }); renderViews(); schedule(); });
  $("#views").addEventListener("change", e => { const i = e.target.dataset.vi; if (i != null) { S.views[+i].id = e.target.value; schedule(); } });
  $("#views").addEventListener("input", e => { const i = e.target.dataset.vq; if (i != null) { const v = parseFloat(String(e.target.value).replace(",", ".")); if (isFinite(v)) { S.views[+i].q = clamp(v, -50, 100) / 100; scheduleSoon(); } } });
  $("#views").addEventListener("click", e => { const d = e.target.closest("[data-vdel]"); if (d) { S.views.splice(+d.dataset.vdel, 1); renderViews(); schedule(); return; } const c = e.target.closest("[data-vc]"); if (c) { S.views[+c.dataset.vc].c = c.dataset.c; renderViews(); schedule(); } });
  // Sjekk det du eier
  $("#hold-cash").addEventListener("input", e => { H.cash = parseKr(e.target.value); scheduleSoon(); });
  $("#hold-cash").addEventListener("blur", e => { e.target.value = tom(H.cash); });
  $("#hold-kilde").addEventListener("click", e => { const b = e.target.closest("[data-kilde]"); if (!b) return; H.kilde = b.dataset.kilde; $("#hold-mnd").value = ""; schedule(); });
  $("#h-steg").addEventListener("click", e => { const b = e.target.closest("[data-flytt]"); if (!b) return; H.kilde = "konto"; H.flytt = +b.dataset.flytt; $("#hold-mnd").value = tom(H.flytt); schedule(); $("#h-buy-title").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
  $("#hold-kort").addEventListener("click", e => { if (e.target.id === "hold-kort-go") { $("#h-neste").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); $("#h-neste-t").setAttribute("tabindex", "-1"); $("#h-neste-t").focus({ preventScroll: true }); } });
  $("#hold-kont").addEventListener("click", e => { if (e.target.id === "hold-kont-x") { H.kont = 0; renderHoldInputs(); schedule(); } });
  $("#hold-rows").addEventListener("input", e => { const i = e.target.dataset.i; if (i == null || e.target.tagName !== "INPUT") return; H.rows[+i].kr = parseKr(e.target.value); scheduleSoon(); });
  $("#hold-rows").addEventListener("change", e => { const i = e.target.dataset.i; if (i == null || e.target.tagName !== "SELECT") return; H.rows[+i].id = e.target.value; if (!$("#hold-velg").hidden) { velg.delete(e.target.value); renderVelger(); } schedule(); });
  $("#hold-rows").addEventListener("focusout", e => { const i = e.target.dataset.i; if (i != null && e.target.tagName === "INPUT" && H.rows[+i]) e.target.value = tom(H.rows[+i].kr); });
  $("#hold-rows").addEventListener("click", e => { const b = e.target.closest("[data-del]"); if (!b) return; H.rows.splice(+b.dataset.del, 1); H.example = false; renderHoldInputs(); schedule(); });
  for (const id of ["#imp-velg", "#imp-mer"]) $(id).addEventListener("click", () => { $("#imp-fil").value = ""; $("#imp-fil").click(); });
  $("#imp-filer").addEventListener("click", e => { const b = e.target.closest("[data-fil]"); if (!b) return; const f = impByggOpp(impFiler.filter((x, i) => i !== +b.dataset.fil)); impFeil(f); (imp ? $("#imp-mer") : $("#imp-velg")).focus(); });
  $("#imp-fil").addEventListener("change", e => { if (D) impLes([...e.target.files]); });
  $("#imp-avbryt").addEventListener("click", () => { impLukk(); impFeil(""); $("#imp-velg").focus(); });
  $("#imp-bruk").addEventListener("click", () => { if (imp) impBruk(); });
  $("#imp-rader").addEventListener("input", e => { const i = e.target.dataset.kr; if (imp && i != null) { imp.rader[+i].kr = parseKr(e.target.value); imp.rader[+i].egen = true; impStatus(); } });
  $("#imp-rader").addEventListener("change", e => { if (!imp) return; const d = e.target.dataset; if (d.med != null) imp.rader[+d.med].med = e.target.checked; else if (d.valg != null) { const x = imp.rader[+d.valg]; x.id = e.target.value; x.gjett = false; x.egen2 = D.A.has(x.id); x.sjekk = prisSjekk(x); if (x.egen2) x.fond = D.A.get(x.id).t !== "aksje"; if (!x.egen) { impVerdi(x); } renderImp(); { const n = +d.valg, s = $('#imp-rader [data-valg="' + n + '"]'); if (s) s.focus(); } } else if (e.target.id === "imp-kont") imp.medKont = e.target.checked; impStatus(); });
  $("#hold-add").addEventListener("click", () => velgerApne($("#hold-velg").hidden));
  $("#hold-sok").addEventListener("input", velgerSok);
  $("#hold-fond").addEventListener("click", e => { const b = e.target.closest("[data-fond]"); if (b) fondVelg(b.dataset.fond); });
  $("#hold-liste").addEventListener("change", e => { if (e.target.checked) velg.add(e.target.value); else velg.delete(e.target.value); velgerKnapp(); });
  $("#hold-velg-ok").addEventListener("click", velgerLeggTil);
  $("#hold-velg-lukk").addEventListener("click", () => { velgerApne(false); $("#hold-add").focus(); });
  $("#hold-velg").addEventListener("keydown", e => { if (e.key === "Escape") { velgerApne(false); $("#hold-add").focus(); } });
  // Ønsket avkastning: velg det laveste risikotallet som gir minst så mye i snitt per år
  const avkVelg = () => {
    const r = parseFloat(String($("#h-avk").value).replace(",", ".").replace(/[^\d.]/g, "")) / 100, msg = $("#h-velg-msg"); if (!isFinite(r) || r <= 0) return;
    let L = []; try { L = JSON.parse($("#h-velg").dataset.avk || "[]"); } catch (e) { L = []; } if (!L.length) return;
    const t = L.find(x => x[1] >= r - 0.0005), topp = L[L.length - 1];
    if (!t) { H.risiko = topp[0]; msg.innerHTML = "<b>Så mye gir ikke siden med brede fond.</b> Det høyeste er rundt " + pct(topp[1], 1) + " i snitt per år, med risiko " + topp[0] + ". Mer enn det krever mer i aksjene som svinger mest."; }
    else { H.risiko = t[0]; msg.innerHTML = "Rundt <b>" + pct(t[1], 1) + "</b> i snitt per år gir risiko <b>" + t[0] + "</b>. Det er et regneeksempel ut fra historien, ikke et løfte."; }
    msg.hidden = false; H.flytt = null; schedule();
  };
  $("#h-avk-go").addEventListener("click", avkVelg);
  // Sparemål med det du eier
  $("#h-maal-kr").addEventListener("input", e => { H.maalKr = parseKr(e.target.value); scheduleSoon(); });
  $("#h-maal-ar").addEventListener("input", e => { H.maalAr = clamp(Math.round(parseKr(e.target.value)), 0, 50); scheduleSoon(); });
  $("#h-maal-kr").addEventListener("blur", e => { e.target.value = tom(H.maalKr); });
  $("#h-maal-ar").addEventListener("blur", e => { e.target.value = tom(H.maalAr); });
  $("#h-maal-alle").addEventListener("toggle", () => schedule());
  $("#h-maal-tab").addEventListener("click", e => { const b = e.target.closest("[data-maal-risiko]"); if (!b) return; H.risiko = +b.dataset.maalRisiko; H.flytt = null; $("#h-velg-msg").hidden = true; schedule(); $("#h-neste").scrollIntoView({ block: "start", behavior: "smooth" }); });
  $("#h-avk").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); avkVelg(); } });
  $("#h-velg").addEventListener("click", e => {
    const b = e.target.closest("[data-risiko]"); if (!b) return; const k = +b.dataset.risiko, msg = $("#h-velg-msg");
    if (b.getAttribute("aria-disabled") === "true") { msg.hidden = false; msg.innerHTML = "<b>" + k + " kan du ikke nå med det du eier.</b> " + (b.dataset.hvorfor || ""); document.querySelectorAll("#h-steg .gra-tips").forEach(x => x.hidden = true); return; }
    msg.hidden = true; H.risiko = H.risiko === k ? null : k; schedule();
  });
  $("#hold-clear").addEventListener("click", () => { H = copy(EMPTY_HOLD); res = null; impLukk(); impFeil(""); renderHoldInputs(); schedule(); });
  // Lekepenger
  $("#lk-start").addEventListener("change", e => { L.startSel = e.target.value; save(); });
  $("#lk-amount").addEventListener("input", e => { L.amount = parseKr(e.target.value); });
  $("#lk-amount").addEventListener("blur", e => { e.target.value = tom(L.amount); });
  $("#lk-go").addEventListener("click", () => {
    const err = $("#lk-err"), f = !L.startSel ? "Velg når du vil starte." : L.amount < 1000 ? "Skriv inn minst 1 000 kr i lekepenger." : "";
    err.textContent = f; err.hidden = !f; if (f) { $(L.startSel ? "#lk-amount" : "#lk-start").focus(); return; }
    if (L.mode === "idag") { if (!D.Nd) return; L.idag = { start: D.dager[D.Nd - 1], cash0: L.amount, trades: [] }; }
    else { const t = M.weekIndex(D, L.startSel || D.uker[0]); L.maskin = { start: D.uker[t], cur: D.uker[t], cash0: L.amount, trades: [] }; }
    lkMsg(""); save(); renderLeke(); $("#lk-asset").focus();
  });
  $("#lk-time").addEventListener("click", e => { const b = e.target.closest("[data-step]"); if (!b || !L.maskin) return; const t = Math.min(D.N - 1, M.weekIndex(D, L.maskin.cur) + +b.dataset.step); L.maskin.cur = D.uker[t]; lkMsg(""); save(); renderLeke(); });
  $("#lk-asset").addEventListener("change", e => { lkSel = e.target.value; renderLeke(); });
  $("#lk-kr").addEventListener("blur", e => { e.target.value = tom(parseKr(e.target.value)); });
  $("#lk-buy").addEventListener("click", () => lkTrade(1));
  $("#lk-sell").addEventListener("click", () => lkTrade(-1));
  $("#lk-plan").addEventListener("click", lkBuyPlan);
  $("#lk-reset").addEventListener("click", () => { if (L.mode === "idag") L.idag = null; else L.maskin = null; lkMsg(""); save(); renderLeke(); });
  // Del planen
  // Del siden: adressen er alltid GitHub-siden, også når siden er åpnet et annet sted
  const DEL_ADR = "https://portefolje-hjelp.github.io";
  const delMsg = t => { const m = $("#del-msg"); m.textContent = t; m.hidden = !t; };
  const delKopier = async () => {
    const f = $("#del-adr"); f.value = DEL_ADR; let ok = false;
    try { if (navigator.clipboard) { await navigator.clipboard.writeText(DEL_ADR); ok = true; } } catch (e) { ok = false; }
    if (!ok) { f.focus(); f.select(); try { ok = document.execCommand("copy"); } catch (e) { ok = false; } }
    delMsg(ok ? "Adressen er kopiert. Lim den inn i en melding eller e-post." : "Adressen er markert. Kopier den selv (hold fingeren på den, eller trykk Cmd/Ctrl + C).");
  };
  $("#del-kopier").addEventListener("click", delKopier);
  $("#del-adr").addEventListener("focus", e => e.target.select());
  if (navigator.share) { $("#del-del").hidden = false; $("#del-del").addEventListener("click", async () => {
    try { await navigator.share({ title: "Porteføljehjelp", text: "Se hvor mye risiko du har, og hva du kan gjøre videre med fond og aksjer:", url: DEL_ADR + "/" }); delMsg(""); }
    catch (e) { if (e && e.name === "AbortError") return; await delKopier(); }
  }); }
  $("#share-copy").addEventListener("click", async () => {
    const code = planCode($("#share-amt").checked), box = $("#share-code");
    box.value = code; box.hidden = false; box.select();
    let ok = false; try { if (navigator.clipboard) { await navigator.clipboard.writeText(code); ok = true; } } catch (e) { ok = false; }
    shareMsg(ok ? "Koden er kopiert. Lim den inn i en melding." : "Koden er markert. Kopier den selv (Cmd+C eller hold fingeren på den).");
  });
  $("#share-amt").addEventListener("change", () => { if (!$("#share-code").hidden) $("#share-code").value = planCode($("#share-amt").checked); });
  $("#share-use").addEventListener("click", () => {
    const o = readCode($("#share-in").value);
    if (!o) { shareMsg("Fant ingen gyldig plankode. Den starter med PLAN1-."); return; }
    S.muSet = "gml"; S.own = null;   // koder laget før versjon 7 har risikoprofil i stedet
    for (const k of SHARE_KEYS.concat(SHARE_AMT)) if (k in o) S[k] = o[k];
    sanitize(); syncInputs(); renderViews(); schedule();
    shareMsg("Planen fra koden er lagt inn" + (SHARE_AMT.some(k => k in o) ? ", med beløpene." : ". Beløpene dine er ikke endret."));
    $("#share-in").value = "";
  });
  // Kostnader
  num("#in-c2", "c2", v => clamp(v, 0, 3) / 100); num("#in-c3", "c3", v => clamp(v, 0, 3) / 100);
  // Hva bør jeg kjøpe
  $("#hold-mnd").addEventListener("input", e => { if (H.kilde === "konto") H.flytt = parseKr(e.target.value); else H.mnd = parseKr(e.target.value); scheduleSoon(); });
  $("#hold-mnd").addEventListener("blur", e => { e.target.value = tom(H.kilde === "konto" ? (H.flytt || 0) : H.mnd == null ? (lastMonthly != null ? lastMonthly : S.monthly) : H.mnd); });
  // Min portefølje
  $("#mp-go").addEventListener("click", () => mpStart(false));
  $("#mp-local").addEventListener("click", () => mpStart(true));
  $("#mp-retry").addEventListener("click", () => { mpConnect(); });
  $("#mp-amount").addEventListener("blur", e => { e.target.value = tom(parseKr(e.target.value)); });
  $("#mp-asset").addEventListener("change", e => { mpSel = e.target.value; renderMin(); });
  $("#mp-kr").addEventListener("blur", e => { e.target.value = tom(parseKr(e.target.value)); });
  $("#mp-dep").addEventListener("blur", e => { e.target.value = tom(parseKr(e.target.value)); });
  $("#mp-buy").addEventListener("click", () => mpTrade(1));
  $("#mp-sell").addEventListener("click", () => mpTrade(-1));
  $("#mp-plan").addEventListener("click", mpBuyPlan);
  $("#mp-dep-btn").addEventListener("click", mpDeposit);
  $("#mp-del").addEventListener("click", mpDeleteAsk);
  // Mobilfeltet og navigasjon
  $("#bb-btn").addEventListener("click", () => { $("#resultater").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); });
  window.addEventListener("scroll", updateBottomBar, { passive: true });
  window.addEventListener("resize", updateBottomBar);
  window.addEventListener("hashchange", route);
}
function updateBottomBar() {
  const bb = $("#bottombar");
  if (currentView() !== "plan" || !lastPlan || window.innerWidth > 920) { bb.hidden = true; return; }
  const r = $("#resultater").getBoundingClientRect();
  bb.hidden = !(r.top > window.innerHeight - 40);
}

/* ---------- Visninger ---------- */
const VIEWS = ["hjem", "plan", "sjekk", "leke", "min", "metode"];
function currentView() { const h = location.hash.replace("#", ""); return VIEWS.includes(h) ? h : "hjem"; }
let routed = "";
function route() {
  const v = currentView();
  for (const name of VIEWS) $("#view-" + name).hidden = name !== v;
  document.querySelectorAll(".tab").forEach(t => { if (t.dataset.view === v || t.dataset.ogsa === v) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current"); });
  const on = $(".tab[aria-current]"), tabs = $(".tabs"); if (on && tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = on.offsetLeft - tabs.offsetLeft - 60;
  if (routed && v !== routed) window.scrollTo(0, 0);
  routed = v;
  if (D) renderCurrent();
  updateBottomBar();
}
function renderCurrent() {
  if (!D) return;
  const v = currentView();
  if (v !== "hjem") filmStopp(film);
  if (v !== "plan" && pfilm && !pfilm.ferdig) filmSlutt(pfilm);
  if (v !== "sjekk" && hfilm && !hfilm.ferdig) filmSlutt(hfilm);
  if (v === "hjem") renderHome();
  else if (v === "plan") renderPlan();
  else if (v === "sjekk") renderHold();
  else if (v === "leke") renderLeke();
  else if (v === "min") renderMin();
  else renderMethod();
  updateBottomBar();
}

/* ---------- Personvern: husk eller glem ---------- */
const ICON_LOCK = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="4" y="9" width="12" height="8.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M6.8 9V6.6a3.2 3.2 0 0 1 6.4 0V9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
function renderPrivacy() {
  for (const v of VIEWS) {
    const el = $("#privacy-" + v); if (!el) continue;   // Min portefølje har egen forklaring om lagring
    el.innerHTML = '<div class="privacy-head">' + ICON_LOCK + "<div><b>Tallene dine blir hos deg</b><p>Siden sender ikke det du skriver inn her noe sted, og ingen andre kan se det. Som standard glemmes alt når du lukker fanen" + (v === "leke" ? ", også lekepengene fra en dato bakover" : "") + ".</p></div></div>" +
      '<label class="check" for="remember-' + v + '"><input type="checkbox" id="remember-' + v + '" data-remember' + (remember ? " checked" : "") + ">Husk tallene mine på denne enheten</label>" +
      '<div class="row-btns"><button type="button" class="link-btn" data-wipe>Slett alt fra denne enheten</button>' + (v !== "metode" ? '<button type="button" class="link-btn" data-goto="personvern">Les om personvern</button>' : "") + "</div>" +
      '<p class="privacy-status" role="status" hidden></p>';
  }
}
function privacyStatus(msg) { document.querySelectorAll(".privacy-status").forEach(p => { if (p.id) return; p.textContent = msg; p.hidden = false; }); }
document.addEventListener("change", e => {
  if (!e.target.matches("[data-remember]")) return;
  if (e.target.checked) {
    remember = store.set(KEY_REMEMBER, "1");
    if (remember) { save(); privacyStatus("Tallene huskes på denne enheten til du sletter dem."); }
    else privacyStatus("Nettleseren din tillater ikke lagring her, så ingenting blir husket.");
  } else { remember = false; forget(); privacyStatus("Tallene huskes ikke lenger. Det som var lagret, er slettet." + (mpWhere === "lokal" && MP ? " Min portefølje har egen lagring og står til du trykker «Slett porteføljen» eller «Slett alt fra denne enheten»." : "")); }
  document.querySelectorAll("[data-remember]").forEach(c => { c.checked = remember; });
});
document.addEventListener("click", e => {
  if (e.target.closest("[data-wipe]")) {
    const minLokal = mpWhere === "lokal" && !!MP; forget(true); remember = false; if (minLokal && D) renderMin();
    S = copy(DEFAULTS); H = copy(EMPTY_HOLD); L = copy(LDEF); testAns = []; res = null; impLukk(); impFeil("");
    if (D) { sanitize(); syncInputs(); renderHoldInputs(); if (!$("#risktest").hidden) renderTest(); }
    renderPrivacy(); privacyStatus("Alt er slettet fra denne enheten." + (minLokal ? " Min portefølje på denne enheten er også slettet." : "") + (mpWhere === "konto" && MP ? " Lekepengene i Claude-kontoen er ikke slettet; det gjør du med «Slett porteføljen» der." : "")); schedule();
    return;
  }
  const sc = e.target.closest("[data-scroll]");
  if (sc) {
    e.preventDefault();
    const id = sc.dataset.scroll;
    if (location.hash !== "#metode") location.hash = "#metode";
    setTimeout(() => { const t = document.getElementById(id); if (!t) return; const d = t.closest("details"); if (d) d.open = true; t.scrollIntoView({ block: "start" }); }, 80);
    return;
  }
  const g = e.target.closest("[data-goto]");
  if (g) {
    const id = g.dataset.goto;
    if (location.hash !== "#metode") location.hash = "#metode";
    setTimeout(() => { const t = document.getElementById(id); if (!t) return; const d = t.closest("details"); if (d) d.open = true; t.scrollIntoView({ block: "start" }); }, 80);
  }
});

/* ---------- Skrifttyper: ligger sammen med siden, ingen kall til andre nettsteder ---------- */
if (window.FontFace && document.fonts) {
  [["Inter", "inter-latin.woff2", "400 700"], ["Schibsted Grotesk", "schibsted-grotesk-latin.woff2", "600 800"]].forEach(([fam, url, w]) => {
    fetch(url).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
      .then(buf => new FontFace(fam, buf, { weight: w, style: "normal", display: "swap" }).load())
      .then(f => document.fonts.add(f))
      .catch(() => { /* systemskrift brukes i stedet */ });
  });
}

/* ---------- Oppstart ---------- */
function sanitize() {
  for (const k of Object.keys(DEFAULTS)) if (!(k in S) || S[k] == null) S[k] = copy(DEFAULTS)[k];
  S.years = clamp(Math.round(+S.years || 0), 0, 40); S.profile = clamp(Math.round(+S.profile || 3), 1, 5);
  S.stockShare = clamp(+S.stockShare || 0, 0, 1); S.lump = Math.max(0, +S.lump || 0); S.monthly = Math.max(0, +S.monthly || 0); S.goal = Math.max(0, +S.goal || 0);
  if (![0.5, 0.75, 0.9].includes(S.goalConf)) S.goalConf = 0;
  if (!Array.isArray(S.funds)) S.funds = DEFAULTS.funds.slice(); if (!Array.isArray(S.stocks)) S.stocks = DEFAULTS.stocks.slice();
  S.funds = S.funds.filter(id => D.A.has(id) && D.A.get(id).t === "fond"); S.stocks = S.stocks.filter(id => D.A.has(id) && D.A.get(id).t === "aksje" && !D.A.get(id).syntetisk);
  if (![3, 5, 10].includes(+S.histYears)) S.histYears = 5;
  S.testP = [1, 2, 3, 4, 5].includes(S.testP) ? S.testP : null; S.testMu = isFinite(+S.testMu) && S.testMu != null ? +S.testMu : null; S.testMu0 = isFinite(+S.testMu0) && S.testMu0 != null ? +S.testMu0 : null;
  S.rf = clamp(+S.rf || 0, 0, 0.15); S.mrp = clamp(+S.mrp || 0, 0, 0.12); S.fee = clamp(+S.fee || 0, 0, 0.03);
  S.adv = S.adv === true; S.tax = S.tax === true; S.real = S.real === true; S.shrink = S.shrink !== false;
  if (!["spare", "halv", "rente"].includes(S.safe)) S.safe = "spare";
  if (!["erc", "mv", "ew"].includes(S.method)) S.method = "erc";
  if (!["fall", "vol", "mu"].includes(S.riskMode)) S.riskMode = "mu";
  if (!["boot", "norm"].includes(S.sim)) S.sim = "boot";
  const gml = S.muSet === "gml"; S.muSet = S.muSet === true;
  if (S.own && typeof S.own === "object" && typeof S.own.key === "string" && S.own.w && typeof S.own.w === "object") {
    const w = {}; for (const id of [...S.funds, ...S.stocks]) w[id] = clamp(+S.own.w[id] || 0, 0, 1);
    S.own = { key: S.own.key, w };
  } else S.own = null;
  S.targetVol = clamp(+S.targetVol || 0.1, 0.01, 0.3); S.targetMu = clamp(+S.targetMu || 0, 0, 0.15); S.cap = clamp(+S.cap || 0.35, 0.1, 1);
  S.infl = clamp(isFinite(+S.infl) ? +S.infl : 0.025, 0, 0.1); S.skj = clamp(isFinite(+S.skj) ? +S.skj : 0.036, 0, 0.1);
  S.c2 = clamp(isFinite(+S.c2) ? +S.c2 : 0.005, 0, 0.03); S.c3 = clamp(isFinite(+S.c3) ? +S.c3 : 0.015, 0, 0.03);
  if (!["fast", "maal"].includes(S.mode)) S.mode = "fast";
  if (!(Array.isArray(S.funds))) S.funds = [];
  S.views = (Array.isArray(S.views) ? S.views : []).filter(v => v && D.A.has(v.id) && isFinite(+v.q)).map(v => ({ id: v.id, q: clamp(+v.q, -0.5, 1), c: ["lav", "middels", "hoy"].includes(v.c) ? v.c : "middels" })).slice(0, 10);
  // Planer lagret før versjon 7 hadde risikoprofil: den gjøres om til avkastning
  if (gml) { if (!S.adv || S.riskMode !== "mu" || !(S.targetMu > 0)) S.targetMu = muForProfile(S.profile); S.muSet = true; }
  if (S.muSet && (!S.adv || S.riskMode === "mu") && !(S.targetMu > 0)) S.muSet = false;
  S.laget = S.laget === "gml" ? planKlar() : S.laget === true;   // planer lagret før «Lag plan»-knappen vises med en gang
  if (!Array.isArray(H.rows)) H.rows = []; H.rows = H.rows.filter(r => r && (r.id === "" || D.A.has(r.id))).map(r => fondNavn({ id: r.id, kr: Math.max(0, +r.kr || 0) }, r)); H.cash = Math.max(0, +H.cash || 0); H.kont = Math.max(0, +H.kont || 0); H.kilde = H.kilde === "konto" ? "konto" : "ny"; H.flytt = H.flytt == null || !isFinite(+H.flytt) ? null : Math.max(0, +H.flytt); H.mnd = H.mnd == null || !isFinite(+H.mnd) ? null : Math.max(0, +H.mnd); H.risiko = [1, 2, 3, 4, 5, 6, 7].includes(H.risiko) ? H.risiko : null; H.maalKr = clamp(Math.round(+H.maalKr || 0), 0, 1e9); H.maalAr = clamp(Math.round(+H.maalAr || 0), 0, 50);
  // Lekepenger
  L.mode = "maskin"; L.idag = null;   // «Fra i dag» er flyttet til Min portefølje
  L.amount = clamp(+L.amount || 0, 0, 1e9);
  if (typeof L.startSel !== "string") L.startSel = LDEF.startSel;
  const okGame = (g, dates) => g && typeof g.start === "string" && Array.isArray(g.trades) && +g.cash0 > 0 && dates.length && g.start <= dates[dates.length - 1];
  if (!okGame(L.maskin, D.uker)) L.maskin = null;
  else { L.maskin.cash0 = +L.maskin.cash0; if (typeof L.maskin.cur !== "string" || L.maskin.cur < L.maskin.start) L.maskin.cur = L.maskin.start; L.maskin.trades = L.maskin.trades.filter(t => t && D.A.has(t.id) && typeof t.dato === "string" && isFinite(+t.kr)).map(t => ({ dato: t.dato, id: t.id, kr: +t.kr })); }
  if (!okGame(L.idag, D.dager)) L.idag = null;
  else { L.idag.cash0 = +L.idag.cash0; if (L.idag.start < D.dager[0]) L.idag.start = D.dager[0]; L.idag.trades = L.idag.trades.filter(t => t && D.A.has(t.id) && typeof t.dato === "string" && isFinite(+t.kr)).map(t => ({ dato: t.dato < D.dager[0] ? D.dager[0] : t.dato, id: t.id, kr: +t.kr })); }
}
// Når siden publiseres på nytt mens den er åpen, settes tallene tilbake
const hot = window.claude && window.claude.hot;
// Kursfilen settes inn i siden, så id-er, typer og datoer må ha forventet form. Ellers vises den ikke.
function okData(a) {
  const dato = x => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);
  return Array.isArray(a) && a.length > 1 && a[0].t === "meta" && dato(a[0].oppdatert) && a[0].uker.every(dato) && (a[0].dager || []).every(dato)
    && a.slice(1).every(r => /^[A-Z0-9_]{1,12}$/.test(r.id) && ["fond", "aksje", "rente"].includes(r.t));
}
// Rydder det lagrede som kan sjekkes uten kursene, så en ødelagt lagring aldri stopper siden før kursene er hentet.
// Resten (fond, aksjer, handler) sjekker sanitize() når kursene er der.
function grunnRens() {
  const obj = o => !!o && typeof o === "object" && !Array.isArray(o), tall = v => typeof v === "number" ? v : typeof v === "string" && v.trim() ? +v : NaN;
  if (!obj(S)) S = copy(DEFAULTS); if (!obj(H)) H = copy(EMPTY_HOLD); if (!obj(L)) L = copy(LDEF);
  for (const k of Object.keys(DEFAULTS)) { const d = DEFAULTS[k], v = S[k];
    if (typeof d === "number") S[k] = isFinite(tall(v)) ? tall(v) : d;
    else if (typeof d === "string" ? typeof v !== "string" : Array.isArray(d) ? !Array.isArray(v) : typeof d === "boolean" ? !(typeof v === "boolean" || v === "gml") : false) S[k] = copy(d); }
  if (!(obj(S.own) && typeof S.own.key === "string" && obj(S.own.w))) S.own = null;
  S.funds = S.funds.filter(x => typeof x === "string"); S.stocks = S.stocks.filter(x => typeof x === "string"); S.views = S.views.filter(obj);
  S.profile = clamp(Math.round(S.profile), 1, 5); S.years = clamp(Math.round(S.years), 0, 40);
  for (const [k, ok] of [["mode", ["fast", "maal"]], ["safe", ["spare", "halv", "rente"]], ["method", ["erc", "mv", "ew"]], ["riskMode", ["fall", "vol", "mu"]], ["sim", ["boot", "norm"]], ["histYears", [3, 5, 10]], ["goalConf", [0, 0.5, 0.75, 0.9]]]) if (!ok.includes(S[k])) S[k] = DEFAULTS[k];
  for (const k of Object.keys(EMPTY_HOLD)) { const d = EMPTY_HOLD[k], v = H[k]; if (typeof d === "number") H[k] = isFinite(tall(v)) ? tall(v) : d; else if (Array.isArray(d) ? !Array.isArray(v) : typeof d === "boolean" ? typeof v !== "boolean" : typeof d === "string" ? typeof v !== "string" : !(v == null || typeof v === "number")) H[k] = copy(d); }
  H.rows = H.rows.filter(obj).map(r => fondNavn({ id: typeof r.id === "string" ? r.id : "", kr: isFinite(tall(r.kr)) ? tall(r.kr) : 0 }, r));
  for (const k of Object.keys(LDEF)) { const d = LDEF[k], v = L[k]; if (typeof d === "number") L[k] = isFinite(tall(v)) ? tall(v) : d; else if (typeof d === "string" ? typeof v !== "string" : !(v === null || obj(v))) L[k] = copy(d); }
}
function start(data) {
  if (data && data.S) { S = Object.assign(copy(DEFAULTS), "muSet" in data.S ? {} : { muSet: "gml" }, "laget" in data.S ? {} : { laget: "gml" }, data.S); if (data.H) H = data.H; if (data.L) L = Object.assign(copy(LDEF), data.L); }
  grunnRens(); bind(); renderPrivacy();
  try { syncInputs(); route(); } catch (e) { S = copy(DEFAULTS); H = copy(EMPTY_HOLD); L = copy(LDEF); syncInputs(); route(); }   // siste utvei: start med tomme felt
  fetch("data.json").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(arr => {
    if (!okData(arr)) throw new Error("data.json har feil form");
    if (!M || !M.shiftWeights) throw new Error("gammel motor.js");
    D = M.prepare(arr);
    sanitize(); syncInputs(); renderHoldInputs();
    document.querySelectorAll(".m-date").forEach(e => { e.textContent = dateNo(D.meta.oppdatert); });
    resizeObs.observe($("#fan")); resizeObs.observe($("#front"));
    route();
    mpConnect();
  }).catch(err => {
    $("#r-title").textContent = "Fant ikke kursdataene";
    $("#r-empty").textContent = $("#film-txt").textContent = "Kursene kunne ikke lastes. Last siden på nytt om litt.";
    console.error(err);
  });
}
// Tallene tas bare vare på ved ny versjon hvis brukeren har bedt siden huske dem
try { if (hot && hot.snapshot) hot.snapshot(() => remember ? JSON.parse(JSON.stringify({ S, H, L })) : {}); } catch (e) { /* ikke tilgjengelig */ }
if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
}

