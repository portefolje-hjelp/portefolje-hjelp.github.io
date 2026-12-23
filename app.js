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
const skr = x => (x > -0.5 ? "+" : "−") + kr(Math.abs(x));
const pct = (x, d = 0) => nfd(d).format(100 * x) + "\u00a0%";   // hardt mellomrom: tallet og % brytes ikke fra hverandre
const spct = (x, d = 1) => (x > -0.5 / Math.pow(10, d + 2) ? "+" : "−") + pct(Math.abs(x), d);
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
const EMPTY_HOLD = { cash: 0, kont: 0, rows: [{ id: "", kr: 0 }], example: false, mnd: null, risiko: null, kilde: "ny", maalKr: 0, maalAr: 0, kjop: "fond", omKr: 0, omPst: 0, omFond: 0, omGev: 0, omRisiko: null };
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
    if (a.t === "aksje" && a.last > 0 && (mL.get(id) || 0) >= a.last) sub += ", rundt " + Math.max(1, Math.round((mL.get(id) || 0) / a.last)) + " aksjer à ca. " + kr(a.last);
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
const gcKr = x => gc(x > -0.5 ? 0 : x);   // under 50 øre er 0 kr, ikke rødt
function renderPf(pre, game) {
  const q = pfStats(game), ui = pfUi[pre], run = q.run, v = run.value, n = q.n, id = x => $("#" + pre + "-" + x);
  const pers = PERIODER.filter(p => p[0] === "alt" ? n > 6 : n - 1 > +p[0]); if (!pers.some(p => p[0] === ui.per)) ui.per = "alt";
  const i0 = ui.per === "alt" ? 0 : n - 1 - +ui.per, navn = (PERIODER.find(p => p[0] === ui.per) || [])[2];
  let kr_ = q.ch, pr = q.ch / run.inn;
  if (i0 > 0) { let inn = 0; for (let i = i0 + 1; i < n; i++) inn += q.add.get(run.series[i].t) || 0; kr_ = v - run.series[i0].v - inn; pr = q.i1[n - 1] / q.i1[i0] - 1; }
  id("head").innerHTML = '<div class="hero-val">' + kr(v) + '</div><p class="pf-ch"><span class="' + gcKr(kr_) + '" style="color:' + (kr_ > -0.5 ? "var(--accent)" : "var(--neg)") + ';font-weight:600">' + skr(kr_) + " (" + spct(pr) + ")</span> <span>" + (i0 > 0 ? navn : "siden " + esc(dateNo(game.start))) + "</span></p>";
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
  const keys = [["gevinst", "Gevinst", spct(q.ch / run.inn), gcKr(q.ch)], ["fall", "Største fall", (q.dd.dd > 0.0005 ? "−" : "") + pct(q.dd.dd, 1), ""], ["bors", "Oslo Børs", spct(q.obxV / run.inn - 1), ""], ["inv", "Investert", pct(inv), ""]];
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
    h += "<tr><td>" + esc(nm(x.id)) + "</td><td>" + spark(x.id, n) + '</td><td class="' + (Math.abs(d) < 0.0005 ? "" : gc(d)) + '">' + (isFinite(d) ? (Math.abs(d) < 0.0005 ? pct(0, 1) : spct(d)) : "–") + "</td><td>" + kr(x.v) + '</td><td class="' + gcKr(g) + '">' + skr(g) + "</td><td>" + pct(x.v / v) + "</td></tr>";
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
// Hvordan du legger inn: bare den måten du velger, vises. Er alt lagt inn, viser siden en kort oppsummering i stedet.
let leggMate = "", leggLukket = false;
function leggVis(total, antall) {
  $("#legg-valg").parentNode.hidden = leggLukket; $("#legg-sum").hidden = !leggLukket;
  for (const m of ["lim", "fil", "skriv"]) { $("#legg-" + m).hidden = leggLukket || leggMate !== m; $('#legg-valg [data-legg="' + m + '"]').setAttribute("aria-expanded", String(leggMate === m)); }
  if (total != null) $("#legg-sum-t").innerHTML = "<b>" + kr(total) + "</b>" + (antall ? " i " + antall + (antall === 1 ? " fond eller aksje" : " fond og aksjer") + (Math.max(0, H.cash || 0) + Math.max(0, H.kont || 0) > 0 ? ", med sparekonto" : "") : " på sparekonto") + ".";
}
function leggApne(m) { $("#legg-obs").hidden = true; leggMate = m; leggLukket = false; leggVis(); }
const rolig = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
// Etter at noe er lagt inn: lukk skjemaet og gå til resultatet
function leggFerdig() { $("#legg-obs").hidden = true; leggMate = ""; leggLukket = true; leggVis(); }
function tilResultat() { requestAnimationFrame(() => requestAnimationFrame(() => { const t = $("#h-title"), k = t.closest(".card"); if (matchMedia("(max-width:920px)").matches) window.scrollTo(0, Math.max(0, k.getBoundingClientRect().top + scrollY - 70)); else window.scrollTo(0, 0); t.focus({ preventScroll: true }); })); }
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
let maksMemo = { key: "", k: 7 }, nesteArgs = null, hjNaa = null;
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
function malK(k, ids, amounts, cash, total, naa, type) {
  const maksK = holdMaksEkte(ids, amounts, cash, total, naa); type = type || kjopType();
  if (total <= 0 || !maksMemo.mal) { if (k > maksK) return null; const r = malFor(k, ids, amounts, cash, total, naa); if (r.maks == null) r.maksK = maksK; return r; }
  const key = type + k; if (maksMemo.mal.has(key)) return maksMemo.mal.get(key);
  let r = null;
  if (k === naa.k && (type !== "fond" || k > maksK || k > maksMemo.gammel)) r = malHold(k, ids, amounts, cash, total, naa);   // der du er, kan du alltid bli
  else if (type === "fond") { if (k <= maksK) { r = k > naa.k ? malOpp(k, ids, amounts, cash, total, naa) : null;   // opp er det alltid samme plan: kjøp ett bredt fond
     if (!r) { r = malFor(k, ids, amounts, cash, total, naa); if (r.maks != null) r.maks = Math.min(r.maks, maksK); else r.maksK = maksK; } } }
  else r = malKurv(k, type, ids, amounts, cash, total, naa);
  maksMemo.mal.set(key, r); return r;
}
// Hva nye penger går til: bare fond (brede fond og sparekonto), bare aksjer (nye aksjer siden velger), eller fond og aksjer
const KJOP_TYPER = { fond: "Bare fond", aksje: "Bare aksjer", begge: "Fond og aksjer" };
const kjopType = () => KJOP_TYPER[H.kjop] ? H.kjop : "fond";
// Risikotallene som kan nås med en kjøpstype. Huskes til det du eier endres.
function naaBar(ids, amounts, cash, total, naa, type) {
  type = type || kjopType(); if (total <= 0) return new Set([1, 2, 3, 4, 5, 6]);
  holdMaksEkte(ids, amounts, cash, total, naa); maksMemo.sett = maksMemo.sett || {}; if (maksMemo.sett[type]) return maksMemo.sett[type];
  const s = new Set([naa.k]); for (let k = 1; k <= 6; k++) if (k !== naa.k && malK(k, ids, amounts, cash, total, naa, type)) s.add(k);
  return (maksMemo.sett[type] = s);
}
function malHold(k, ids, amounts, cash, total, naa) {
  const tgt = new Map([["_KONTO", cash / total]]); ids.forEach((id, i) => tgt.set(id, (tgt.get(id) || 0) + amounts[i] / total));
  return { k, naa, hold: true, tgt, kapp: [], ny: k, vol: naa.vol, a: 1 - cash / total, a0: 1 - cash / total, aMax: holdAmax() };
}
// Aksjer siden kan velge: svingning siste fem år (huskes) og hvor mye de går i takt med det du har
const volMemo = new Map();
function papirVol(id) { if (!volMemo.has(id)) volMemo.set(id, M.risikotall(D, M.planIndex(D, M.mixReturns(D, [id], [1]), 1, D.cashW)).vol); return volMemo.get(id); }
function korrMed(id, rr) {
  const x = D.A.get(id).rx, f = Math.max(1, D.N - 260); let sx = 0, sy = 0, n = 0; for (let t = f; t < D.N; t++) { sx += x[t]; sy += rr[t]; n++; }
  const mx = sx / n, my = sy / n; let a = 0, b = 0, c = 0; for (let t = f; t < D.N; t++) { const dx = x[t] - mx, dy = rr[t] - my; a += dx * dy; b += dx * dx; c += dy * dy; }
  return b > 0 && c > 0 ? a / Math.sqrt(b * c) : 0;
}
// Kurven nye penger går til. Opp: aksjer som svinger nok, og som går minst i takt med det du har. Ned: de roligste aksjene.
// Ulike bransjer, like mye i hver. «Fond og aksjer»: halvparten i et bredt fond (opp) eller rentefond (ned).
const VOL_TAK = 0.45;
// Sier ærlig om aksjene er i ulike bransjer, eller om flere er i samme
function bransjeTekst(aksjer) {
  const n = new Map(); for (const id of aksjer) { const s = D.A.get(id).sektor || "annet"; n.set(s, (n.get(s) || 0) + 1); }
  const like = [...n].filter(x => x[1] > 1), tall = ["", "én", "to", "tre", "fire", "fem", "seks", "sju"];
  if (like.reduce((s, x) => s + x[1], 0) > aksjer.length / 2) return "<b>Merk:</b> " + like.map(([s, k]) => (k === aksjer.length ? "alle" : (tall[k] || k) + " av " + (tall[aksjer.length] || aksjer.length)) + " er innen " + esc(s.toLowerCase())).join(" og ") + ". Går det dårlig for bransjen, merkes det godt.";
  return !like.length ? "De er i ulike bransjer." : "De fleste er i ulike bransjer, men " + like.map(([s, k]) => (tall[k] || k) + " er innen " + esc(s.toLowerCase())).join(" og ") + ".";
}
function lagKurv(type, opp, k, ids, amounts, trinn, egneAv, andel, nye) {
  const eier = new Set(ids), f = D.N - 1 - 260, risky = ids.map((id, i) => [id, amounts[i]]).filter(x => x[1] > 0), rs = risky.reduce((s, x) => s + x[1], 0);
  /* fast mål (globale aksjer), så valget ikke skifter fra måned til måned */ const rr = M.mixReturns(D, ["GLOBAL"], [1]), n = type === "aksje" ? 7 : 5;
  // Aksjer som har svingt mer enn VOL_TAK i året, foreslår siden aldri
  const kand = assetsOf("aksje").filter(a => !eier.has(a.id) && a.id !== "ANNEN" && !(a.first > f) && papirVol(a.id) <= VOL_TAK).map(a => ({ id: a.id, sektor: a.sektor, vol: papirVol(a.id), korr: rr ? korrMed(a.id, rr) : 0 }));
  let liste;
  // Opp: de roligste aksjene som svinger minst så mye som trinnet krever. Blant dem velges de som går minst i takt med det du har.
  if (opp) { const lo = M.RISIKO_GRENSER[k - 2], nok = kand.filter(a => a.vol >= lo * (trinn || 1)).sort((x, y) => x.vol - y.vol); liste = (nok.length >= n ? nok.slice(0, 2 * n) : kand.slice().sort((x, y) => y.vol - x.vol).slice(0, 2 * n)).sort((x, y) => x.korr - y.korr); }
  else liste = kand.slice().sort((x, y) => x.vol - y.vol);
  const valgt = [], sek = new Set();
  if (egneAv > 0) { const lo = opp ? M.RISIKO_GRENSER[k - 2] * trinn : 0, tak = opp ? VOL_TAK : liste.length >= 2 * n ? liste[2 * n - 1].vol : VOL_TAK;
    risky.filter(([id, v]) => { const x = D.A.get(id); return x.t === "aksje" && id !== "ANNEN" && !(x.first > f) && v / egneAv < AKSJE_MAKS * andel && papirVol(id) >= lo && papirVol(id) <= tak; }).sort((x, y) => y[1] - x[1]).slice(0, n).forEach(([id]) => { const x = D.A.get(id); valgt.push({ id, sektor: x.sektor }); sek.add(x.sektor); });
    if (!nye && valgt.length < n - 1) return null; }   // for få egne aksjer til å spre pengene: da fylles kurven opp med nye
  const egne = valgt.length;
  if (!(egneAv > 0) || nye) for (const a of liste) if (valgt.length < n && !sek.has(a.sektor)) { valgt.push(a); sek.add(a.sektor); }
  if (!(egneAv > 0) || nye) for (const a of liste) if (valgt.length < n && !valgt.includes(a)) valgt.push(a);
  const fond = type === "begge" ? (opp ? oppFond(ids, amounts) : "RENTE") : null, del = fond ? 0.5 : 1, w = new Map();
  if (fond) w.set(fond, 0.5); for (const a of valgt) w.set(a.id, (w.get(a.id) || 0) + del / valgt.length);
  return { w, aksjer: valgt.map(a => a.id), fond, egne };
}
function kurvPort(X, w, opp, ids, amounts, cash, total) {
  const m = new Map(); ids.forEach((id, i) => m.set(id, (m.get(id) || 0) + amounts[i])); for (const [id, x] of w) m.set(id, (m.get(id) || 0) + X * x);
  // Opp: kjøpet betales først med sparekonto over bufferen. Ned: sparekontoen står, og nye penger fyller bufferen.
  const inv = total - cash + X, c = Math.max(opp ? cash - X : cash, inv * BUFFER / (1 - BUFFER)), T = inv + c, I = [...m.keys()];
  const r = M.risikotall(D, M.planIndex(D, M.mixReturns(D, I, I.map(i => m.get(i) / inv)), inv / T, D.cashW));
  const brudd = [...w.keys()].some(id => D.A.get(id).t === "aksje" && m.get(id) / T > AKSJE_MAKS + 1e-9);
  return { X, Xc: Math.max(0, c - cash), F: Math.max(0, cash - c), N: Math.max(0, T - total), m, c, T, inv, k: r.k, vol: r.vol, brudd };
}
function malKurv(k, type, ids, amounts, cash, total, naa) {
  if (k > 6 || k === naa.k || total <= 0) return null;
  const opp = k > naa.k;
  // Opp: først de roligste aksjene som holder, så stadig mer svingende, til målet nås
  // Aksjer du allerede har, fylles opp først, så du ikke får nye selskaper hver måned. Siden prøver flere utvalg av dem
  // (uten de roligste, uten de største) og tar det som trenger minst nye penger. Går ingen, velges nye aksjer i tillegg.
  const trinnene = opp ? [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5] : [1], sett = new Set(); let best = null;
  if (ids.some(id => D.A.get(id).t === "aksje")) for (const nye of [false, true]) {
    for (const andel of [0.9, 0.5, 0.25]) for (const trinn of trinnene) {
      const kv = lagKurv(type, opp, k, ids, amounts, trinn, total, andel, nye); if (!kv || !kv.egne) continue;
      const nk = kv.aksjer.slice().sort().join(); if (sett.has(nk)) continue; sett.add(nk);
      const r = malKurv1(k, type, ids, amounts, cash, total, naa, kv, opp); if (r) r.vei = opp ? kurvVei(r, ids, amounts, cash, total) : r.N;
      if (r && (!best || r.vei < best.vei)) { r.trinn = trinn; r.egne = kv.egne; best = r; }
    }
    if (best && best.vei <= total) return best;
  }
  // Nye aksjer: de roligste som når målet med en overkommelig sum, også om sparekontoen får stå
  const egen = best; if (egen && !opp) return egen; best = null;
  for (const trinn of trinnene) { const r = malKurv1(k, type, ids, amounts, cash, total, naa, lagKurv(type, opp, k, ids, amounts, trinn), opp); if (!r) continue; r.trinn = trinn; if (!opp) return r; r.vei = kurvVei(r, ids, amounts, cash, total); if (r.vei <= total) { best = r; break; } if (!best || r.vei < best.vei) best = r; }
  if (egen && (!best || egen.vei <= 1.5 * best.vei)) return egen;
  if (best) return best;
  return null;
}
// Er det bare en liten sum over bufferen på sparekontoen, lar siden den stå i stedet for å be deg flytte den
const utenSmaa = (hit, total) => hit.F > 0 && hit.F < Math.max(1000, 0.02 * total) && hit.N >= 100 ? { ...hit, F: 0, N: hit.X + hit.Xc } : hit;
function malKurv1(k, type, ids, amounts, cash, total, naa, kurv, opp) {
  const G = M.RISIKO_GRENSER, P = X => kurvPort(X, kurv.w, opp, ids, amounts, cash, total);
  const lo = k >= 2 ? G[k - 2] : 0, hi = G[k - 1];
  const ok = (p, marg) => p.k === k && !p.brudd && (opp ? p.vol >= Math.min(lo * marg, (lo + hi) / 2) : p.vol <= Math.max(hi / marg, (lo + hi) / 2));
  // Høyst dobbelt så mye som du eier i dag. Trengs mer, sier siden at det ikke går.
  // Mangler bufferen, øker behovet litt mens den fylles. Da er grensen lavere, så tallet ikke blir grått etter et par måneder.
  const mest = opp && cash < 0.08 * total ? 1.6 : 2;
  let hit = null, forrige = null, mal = 1.01;
  for (const marg of [1.03, 1.01, 1.002]) { forrige = P(0); for (let x = 0.02; x <= mest + 1e-4; x = x * 1.4 > mest && x < mest ? mest : x * 1.4) { const p = P(x * total); if (ok(p, marg)) { hit = p; break; } forrige = p; } if (hit) { mal = marg; break; } }
  if (!hit) return null;
  let a = forrige.X, b = hit.X; for (let i = 0; i < 18; i++) { const mid = (a + b) / 2, p = P(mid); if (ok(p, mal)) { b = mid; hit = p; } else a = mid; }
  if (opp && total >= 5000) { const p = P(hit.X + 400); if (p.k === k && !p.brudd) hit = p; }   // litt å gå på, fordi aksjer kjøpes i hele aksjer
  hit = utenSmaa(hit, total);
  const tgt = new Map([["_KONTO", hit.c / hit.T]]); for (const [id, v] of hit.m) if (v / hit.T > 1e-6) tgt.set(id, v / hit.T);
  return { k, naa, kurv: true, type, opp: false, retning: opp ? "opp" : "ned", bareKonto: hit.X < 100, aksjer: kurv.aksjer, fond: kurv.fond, w: kurv.w, X: hit.X, Xc: hit.Xc, F: hit.F, N: hit.N, a: hit.inv / hit.T, a0: (total - cash) / total, aMax: holdAmax(), tgt, kapp: [], ny: hit.k, vol: hit.vol, Tmal: hit.T };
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
  const G = M.RISIKO_GRENSER, fid = oppFond(ids, amounts), P = X => oppPort(X, fid, ids, amounts, cash, total), lo = G[k - 2], tv = lo * 1.0003;   // fond kjøpes for små beløp, så siden sikter rett over grensen
  const p0 = P(0); if (p0.vol >= lo) return null;   // allerede høyt nok: den vanlige veien gjelder
  // Svingningen kan først gå ned (fondet sprer risikoen) og så opp. Siden leter derfor trinn for trinn etter første punkt over målet.
  let forrige = p0, hit = null, mal = tv;
  for (let x = 0.02; x <= 60; x *= 1.4) { const p = P(x * total); if (p.vol >= tv && p.k === k) { hit = p; break; } forrige = p; }
  if (!hit) { mal = lo; forrige = p0; for (let x = 0.02; x <= 60; x *= 1.4) { const p = P(x * total); if (p.vol >= mal && p.k === k) { hit = p; break; } forrige = p; } }
  if (!hit) return null;
  let a = forrige.X, b = hit.X; for (let i = 0; i < 30; i++) { const mid = (a + b) / 2, p = P(mid); if (p.vol >= mal && p.k === k) { b = mid; hit = p; } else a = mid; }
  hit = utenSmaa(hit, total);
  const tgt = new Map([["_KONTO", hit.c / hit.T]]); for (const [id, v] of hit.m) if (v / hit.T > 1e-6) tgt.set(id, v / hit.T);
  return { k, naa, opp: true, fid, X: hit.X, Xc: hit.Xc, F: hit.F, N: hit.N, a: hit.inv / hit.T, a0: (total - cash) / total, aMax: holdAmax(), tgt, kapp: [], ny: hit.k, vol: hit.vol, Tmal: hit.T };
}
// Avkastning i snitt per år for et mål, med samme tall som «Lag en plan» (regneeksempel, før skatt)
function malAvk(mal) {
  if (!mal || !mal.tgt) return null; const I = [...mal.tgt.keys()].filter(id => id !== "_KONTO"), cfg = cfgOf();
  if (!I.length) return cfg.rf; const st = M.buildStats(D, I, cfg);
  return I.reduce((s, id, i) => s + mal.tgt.get(id) * st.mu[i], 0) + (mal.tgt.get("_KONTO") || 0) * cfg.rf;
}
// Lavere risiko med aksjer, men månedsbeløpet rekker aldri til en hel aksje: da er sparekontoen planen, og rådet sier det
const MIN_AKSJEDEL = 500;   // under dette i måneden rekker ikke aksjedelen i «Fond og aksjer» til flere selskaper
function smaaBelop(mal, ids, amounts, cash, total, naa) {
  if (!mal || !mal.kurv) return mal;
  const c = H.mnd != null ? H.mnd : Math.round(lastMonthly != null ? lastMonthly : S.monthly) || 0; if (!(c > 0)) return mal;
  if (mal.ny >= mal.naa.k) { if (!mal.fond || c / 2 >= MIN_AKSJEDEL) return mal; const f = malK(mal.k, ids, amounts, cash, total, naa, "fond"); return f && f.opp ? { ...f, kunFondet: true, mndBelop: c } : mal; }
  const m = new Map(); ids.forEach((id, i) => m.set(id, (m.get(id) || 0) + amounts[i]));
  const s = maanedSim(mal, m, cash, total, c, 120, true); if (s.kjopt > 0) return mal;
  const k = malK(mal.k, ids, amounts, cash, total, naa, "fond"); return k && k.tgt ? { ...k, kunKonto: true, mndBelop: c } : mal;
}
function holdMaal(ids, amounts, cash, total, naa) {
  const k = H.risiko; if (!k || total <= 0) return null;
  const bar = naaBar(ids, amounts, cash, total, naa), maks = Math.max(...bar);
  if (bar.has(k)) return malK(k, ids, amounts, cash, total, naa);
  if (k === 7) return { k, naa, sju: true, maks };
  return { k, naa, maks, ikke: true, type: kjopType(), aMax: holdAmax(), kapp: [] };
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
function renderNeste(mal, naa, ids, amounts, total, fSum, sSum, maksK, kj, bar, cash) {
  const valgt = H.risiko, type = kjopType();
  document.querySelectorAll("#h-kjop [data-kjop]").forEach(b => b.setAttribute("aria-checked", String(b.dataset.kjop === type)));
  $("#h-kjop-hint").textContent = { fond: "Brede indeksfond, og sparekonto når du vil ha lavere risiko. Enklest, og sprer pengene mest.", aksje: "Nye aksjer på Oslo Børs som siden velger ut fra risikoen. Helst ulike bransjer, høyst 15 % av pengene i hver. Hver aksje kan falle mye.", begge: "Halvparten i et bredt fond (eller rentefond for lavere risiko), halvparten i aksjer siden velger." }[type];
  maksK = Math.max(...bar);
  let v = ""; for (let k = 1; k <= 7; k++) { const nei = !bar.has(k); v += '<button type="button" data-risiko="' + k + '" aria-pressed="' + (valgt === k) + '"' + (k === naa.k && !nei ? ' class="na"' : "") + (nei ? ' aria-disabled="true" class="' + (k === naa.k ? "na " : "") + 'nei"' : "") + ' aria-label="Risiko ' + k + (k === naa.k ? ", der du er nå" : "") + (nei && k !== naa.k ? ", kan ikke nås med det du eier" : "") + '">' + k + "</button>"; }
  $("#h-velg").innerHTML = v;
  // Under hvert tall som kan nås: avkastningen målet gir i snitt per år (regneeksempel). Brukes også av feltet for ønsket avkastning.
  const cash_ = total - amounts.reduce((x, y) => x + y, 0), avk = new Map();
  for (const k of [...bar].sort((x, y) => x - y)) { if (k > 6 && k !== naa.k) continue; const m = malK(k, ids, amounts, cash_, total, naa); if (m && m.tgt && m.avk === undefined) m.avk = malAvk(m); if (m && m.avk != null) avk.set(k, m.avk); }
  document.querySelectorAll("#h-velg [data-risiko]").forEach(b => { const r = avk.get(+b.dataset.risiko); if (r != null) b.insertAdjacentHTML("beforeend", '<small class="rt-avk">' + pct(r, 1) + "</small>"); });
  $("#h-velg").dataset.avk = JSON.stringify([...avk]); $("#h-avk-rad").hidden = !avk.size;
  const hvorfor = !ids.length
    ? "Du eier ingen fond ennå, så siden regner med et globalt indeksfond. Med minst " + pct(BUFFER) + " på sparekonto blir risikoen da høyst " + maksK + ". Høyere tall krever noe som svinger mer enn et bredt indeksfond, og det foreslår ikke siden."
    : "Selv om nye penger går til et bredt indeksfond, blir risikoen høyst " + maksK + " med minst " + pct(BUFFER) + " på sparekonto. Høyere tall krever aksjer. Velg «Bare aksjer» eller «Fond og aksjer» over for å se om det går.";
  // Hvorfor et tall ikke går, og om det går med en annen kjøpstype
  nesteArgs = [ids, amounts, cash, total, naa];
  document.querySelectorAll("#h-velg .nei").forEach(b => {
    const k = +b.dataset.risiko;
    b.dataset.hvorfor = k === 7 ? "Risiko 7 betyr at verdien svinger mer enn 80 % i året. Det får man nesten bare med noen få svært risikable aksjer, så siden lager ikke et mål for det."
      : type === "fond" ? hvorfor
      : k < naa.k ? "Aksjer svinger for mye til å komme så lavt" + (type === "begge" ? ", selv med halvparten i rentefond" : "") + ". For å senke risikoen så mye trengs sparekonto eller rentefond."
      : "Risiko " + k + " betyr at blandingen svinger mer enn " + pctTrim(M.RISIKO_GRENSER[k - 2]) + " i året. Siden kjøper aksjer i ulike bransjer, høyst " + pct(AKSJE_MAKS) + " i hver, og ingen som har svingt mer enn " + pct(VOL_TAK) + ". Da sprer pengene seg så mye at blandingen svinger mindre enn det, selv om du kjøper for dobbelt så mye som du eier.";
  });
  const steg = [], li = t => steg.push("<li>" + t + "</li>");
  if (!valgt) li("Velg et tall over. Streken under " + naa.k + " viser hvor du er nå." + (bar.size < 7 ? "<span class=\"gra-tips\"> Grå tall går ikke med «" + KJOP_TYPER[type] + "». Trykk på et grått tall for å se hvorfor.</span>" : ""));
  else if (mal.sju) li("Risiko 7 betyr at verdien svinger mer enn 80 % i året. Det får man nesten bare med noen få svært risikable aksjer, så siden lager ikke et mål for det. Velg 6 eller lavere.");
  else if (mal.opp) {
    const kjop = kjopKr(mal), buf = Math.round(mal.Xc / 100) * 100, fra = Math.floor(mal.F / 100) * 100, nye = Math.round(mal.N / 100) * 100, andel = mal.tgt.get(mal.fid) || 0, c = H.kilde === "konto" ? 0 : (H.mnd != null ? H.mnd : Math.round(lastMonthly != null ? lastMonthly : S.monthly)) || 0;
    let t = "Du har risiko <b>" + naa.k + "</b> og ønsker <b>" + valgt + "</b>. Blandingen din svinger mindre enn det. Uten å selge noe kommer du dit ved å kjøpe omtrent <b>" + kr(kjop) + "</b> i " + esc(nm(mal.fid)) + (buf >= 100 ? " og sette <b>" + kr(buf) + "</b> på sparekonto som buffer" : "") + "." + (fra >= 100 ? " <b>" + kr(fra) + "</b> av det kan du ta fra sparekontoen" + (nye >= 100 ? ", resten er nye penger" : "") + ", og du har fortsatt minst " + pct(BUFFER) + " der." + (fra > 0.5 * total ? " <b>Har du fortsatt en buffer på 1–3 månedslønner etterpå?</b> Hvis ikke, ta mindre fra sparekontoen." : "") : "") + " Da står rundt <b>" + pct(andel) + "</b> av pengene i fondet" + (ids.includes(mal.fid) ? "" : ", og du får spredning på mange flere selskaper") + ".";
    if (nye < 100) t += " Det kan du gjøre med en gang."; if (fra >= 100 && H.kilde !== "konto") t += ' <button type="button" class="btn-2" data-kilde-bytt="konto" data-kr="' + fra + '">Vis kjøpene fra sparekontoen ↓</button>';
    if (nye >= 100) { if (c > 0) { const mnd = nesteMnd(mal, kj, nye, c); t += " Med " + kr(c) + " i måneden tar det " + (mnd > 120 ? "<b>mer enn ti år</b>" : "omtrent <b>" + tidTekst(Math.max(1, mnd), mal.kurv) + "</b>") + "."; }
    else t += H.kilde === "konto" ? " Velg «Nye penger» under for å se hvor lang tid det tar å spare seg dit." : " Skriv inn hvor mye du setter inn i måneden under, så ser du hvor lang tid det tar."; }
    if (nye > total) t += " Det er mye i forhold til det du har. Svingningen din er " + pct(naa.vol, 1) + ", og " + valgt + " begynner på " + pctTrim(M.RISIKO_GRENSER[valgt - 2]) + ". Et bredt fond sprer pengene på mange selskaper, så det trekker svingningen litt ned før den går opp. Derfor trengs mye. " + (valgt - naa.k === 1 && M.RISIKO_GRENSER[valgt - 2] - naa.vol < 0.015 ? "Du ligger nær grensen, så forskjellen mellom " + naa.k + " og " + valgt + " er liten for deg i praksis." : "Vil du dit raskere, kan du sette inn mer" + (type !== "aksje" && naaBar(ids, amounts, cash_, total, naa, "aksje").has(valgt) ? ", prøve «Bare aksjer» over" : "") + " eller selge noe av det som svinger minst.");
    if (1 - mal.a0 < BUFFER - 0.005) t += " Du har under " + pct(BUFFER) + " på sparekonto i dag, så de første pengene går dit, før du kjøper fondet.";
    li(t);
  }
  else if (mal.hold) li("Du er der du vil være, på risiko <b>" + naa.k + "</b>. " + (stor0(ids, amounts, total) ? "Ingen aksje bør være over " + pct(AKSJE_MAKS) + ", så nye penger går til det andre. Da blir risikoen litt lavere over tid." : bareFond(mal) && ids.some(id => D.A.get(id).t === "aksje") ? "Nye penger går til fond, for du har valgt «Bare fond». Da holder du deg omtrent der." : "Fortsetter du å kjøpe i samme forhold som i dag, holder du deg omtrent der.") + (1 - mal.a0 < BUFFER - 0.005 ? " Du har under " + pct(BUFFER) + " på sparekonto. Kjøpslisten under fyller opp det først, så du har en buffer." : ""));
  else if (mal.kurv) {
    const kjop = kjopKr(mal), buf = Math.round(mal.Xc / 100) * 100, fra = Math.floor(mal.F / 100) * 100, nye = Math.round(mal.N / 100) * 100, c = H.kilde === "konto" ? 0 : (H.mnd != null ? H.mnd : Math.round(lastMonthly != null ? lastMonthly : S.monthly)) || 0;
    const navn = mal.aksjer.map(id => esc(nm(id))).join(", ").replace(/, ([^,]*)$/, " og $1"), opp = mal.retning === "opp", r100 = x => Math.round(x / 100) * 100;
    let t = "Du har risiko <b>" + naa.k + "</b> og ønsker <b>" + valgt + "</b>. Uten å selge noe kommer du dit ved å kjøpe omtrent <b>" + kr(kjop) + "</b>" + (!mal.fond ? " i aksjer" : mal.planFond == null ? ", halvparten i " + esc(nm(mal.fond)) + " og halvparten i aksjer" : r100(mal.planFond) < 100 ? " i aksjer (du har nok i fond fra før)" : kjop - r100(mal.planFond) < 100 ? " i " + esc(nm(mal.fond)) : ", <b>" + kr(r100(mal.planFond)) + "</b> i " + esc(nm(mal.fond)) + " og resten i aksjer") + (buf >= 100 ? ", og sette <b>" + kr(buf) + "</b> på sparekonto som buffer" : "") + "." +
      (fra >= 100 ? " <b>" + kr(fra) + "</b> av det kan du ta fra sparekontoen" + (nye >= 100 ? ", resten er nye penger" : "") + ", og du har fortsatt minst " + pct(BUFFER) + " der." + (fra > 0.3 * total ? " <b>Har du fortsatt en buffer på 1–3 månedslønner etterpå?</b> Hvis ikke, ta mindre fra sparekontoen." : "") : "");
    if (mal.bareKonto) t = "Du har risiko <b>" + naa.k + "</b> og ønsker <b>" + valgt + "</b>. Det holder å sette omtrent <b>" + kr(buf) + "</b> på sparekonto, så har du " + pct(BUFFER) + " der. Da trenger du ikke kjøpe aksjer for å komme dit.";
    else { const v = mal.aksjer.map(papirVol), vl = Math.min(...v), vh = Math.max(...v);
      t += (mal.egne ? " Aksjer du har fra før, fylles opp først." : "") + " Aksjene siden har valgt" + (!opp ? ", fordi de har svingt minst de siste fem årene" : mal.trinn > 1 ? ". Roligere aksjer holder ikke for å nå målet, så disse svinger " + (vl >= 0.3 ? "ganske mye" : "litt mer") : ", fordi de er blant de roligste som svinger nok til målet, og går minst i takt med aksjer ellers i verden") + ": <b>" + navn + "</b>. Hver for seg har de svingt rundt " + pctTrim(Math.round(vl * 100) / 100) + (vh - vl > 0.015 ? "–" + pctTrim(Math.round(vh * 100) / 100) : "") + " i året, men blandingen svinger mindre. " + bransjeTekst(mal.aksjer) + " Det er like mye i hver, og ingen får mer enn " + pct(AKSJE_MAKS) + " av pengene.";}
    if (nye < 100) t += " Det kan du gjøre med en gang."; if (fra >= 100 && H.kilde !== "konto") t += ' <button type="button" class="btn-2" data-kilde-bytt="konto" data-kr="' + fra + '">Vis kjøpene fra sparekontoen ↓</button>';
    if (nye >= 100) { if (c > 0) { const mnd = nesteMnd(mal, kj, nye, c); t += " Med " + kr(c) + " i måneden tar det " + (mnd > 120 ? "<b>mer enn ti år</b>" : "omtrent <b>" + tidTekst(Math.max(1, mnd), mal.kurv) + "</b>") + "."; }
    else t += H.kilde === "konto" ? " Velg «Nye penger» under for å se hvor lang tid det tar å spare seg dit." : " Skriv inn hvor mye du setter inn i måneden under, så ser du hvor lang tid det tar."; }
    // Hvilke aksjer det er råd til denne måneden, står i kjøpslisten (den regner med hele aksjer). Kortet sier bare regelen, så de ikke kan si ulikt.
    if (!mal.bareKonto && mal.aksjer.length && c > 0 && nye >= 100 && c * (mal.fond ? 0.5 : 1) / mal.aksjer.length < 1000) t += " Med " + kr(c) + " i måneden blir aksjekjøpene små. Aksjer kjøpes i hele aksjer, og kurtasjen tar en stor del av små kjøp. Kjøpslisten under viser hva du kan kjøpe denne måneden.";
    if (!mal.bareKonto && nye > total) t += " Det er mye i forhold til det du har. En blanding av ulike aksjer svinger mindre enn hver aksje alene, så det trengs mye for å flytte risikoen.";
    const avkNaa = malAvk(malHold(naa.k, ids, amounts, total - amounts.reduce((x, y) => x + y, 0), total, naa)), avkMal = malAvk(mal);
    if (!mal.bareKonto && opp && avkMal != null && avkNaa != null && avkMal < avkNaa - 0.001) t += " <b>Merk:</b> aksjene som trengs, har gitt lavere avkastning i snitt enn det du har (" + pct(avkMal, 1) + " mot " + pct(avkNaa, 1) + " i året). Du får altså mer svingning uten mer avkastning. Det taler for å bli der du er.";
    if (!mal.bareKonto) t += " Dette er regning ut fra historien, ikke et råd om akkurat disse selskapene. Hver aksje kan falle mye.";
    li(t);
  }
  else if (mal.ikke && mal.type !== "fond") li("<b>Det går ikke:</b> " + valgt + " kan du ikke nå med «" + KJOP_TYPER[mal.type] + "». " + (valgt < naa.k ? "Aksjer svinger for mye til å komme så lavt. Velg «Bare fond» for å senke risikoen med sparekonto." : "Selv med aksjene som svinger mest kommer du ikke dit med høyst " + pct(AKSJE_MAKS) + " i hver aksje.") + " Velg et annet tall eller en annen kjøpstype over.");
  else if (mal.maks != null) li("Med " + (mal.aMax < 1 ? "minst " + pct(1 - mal.aMax) + " på sparekonto" : "alt investert") + " og ingen enkeltaksje over " + pct(AKSJE_MAKS) + " av pengene blir risikoen høyst <b>" + mal.maks + "</b>. For å komme til " + valgt + " må du eie noe som svinger mer enn det du har. Siden lager ikke et slikt mål, fordi det ofte betyr å satse mye på få selskaper.");
  else {
    const trygt = 1 - mal.a, trygt0 = 1 - mal.a0, diff = Math.round((trygt - trygt0) * total / 100) * 100, kapp = mal.kapp.map(nm).join(", ").replace(/, ([^,]*)$/, " og $1");
    let t = "Du har risiko <b>" + naa.k + "</b>" + (valgt === naa.k ? ", som du ønsker." : " og ønsker <b>" + valgt + "</b>.");
    if (kapp) t += " I målet er " + esc(kapp) + " høyst " + pct(AKSJE_MAKS) + " av pengene, og resten ligger i globalt indeksfond." + (valgt > naa.k ? " Det gjør blandingen roligere, så mer må stå i fond og aksjer for å nå " + valgt + "." : " Det senker risikoen" + (mal.ny !== valgt ? " til <b>" + mal.ny + "</b>." : "."));
    if (mal.trengs) { const c = H.kilde === "konto" ? 0 : (H.mnd != null ? H.mnd : Math.round(lastMonthly != null ? lastMonthly : S.monthly)) || 0, mnd = c > 0 ? nesteMnd({ F: 0 }, kj, mal.trengs, c) : 0;
      t += " Uten å selge noe kommer du dit ved å sette omtrent <b>" + kr(mal.trengs) + "</b> i nye penger på sparekontoen. Da står <b>" + pct(trygt) + "</b> av pengene der, " + (pct(trygt) === pct(trygt0) ? "omtrent som i dag." : "mot " + pct(trygt0) + " i dag.") + (c > 0 ? " Med " + kr(c) + " i måneden tar det " + (mnd > 120 ? "<b>mer enn ti år</b>" : "omtrent <b>" + tidTekst(Math.max(1, mnd)) + "</b>") + "." : "") + (c > 0 && mnd <= 1 ? "" : ' Raskere er å selge noe. <button type="button" class="btn-2" data-om-gaa="' + valgt + '">Se hva det koster å selge ↓</button>'); }
    else if (Math.abs(diff) < Math.max(500, 0.01 * total) && !(trygt0 < BUFFER - 0.005 && trygt >= BUFFER - 0.005)) t += " Andelen på sparekonto kan være omtrent som i dag, rundt " + pct(trygt0) + ".";
    else if (diff > 0) t += " Da bør rundt <b>" + pct(trygt) + "</b> stå på sparekonto, mot " + pct(trygt0) + " i dag. Det er omtrent <b>" + kr(diff) + "</b> mer på det trygge." + (kapp ? "" : " Uten å selge kommer du dit bare ved at nye penger går til sparekontoen, og da trengs det mer enn dette." + (kj && kj.anslagVist ? " Se anslaget under kjøpene." : "") + ' Raskere er å selge noe. <button type="button" class="btn-2" data-om-gaa="' + valgt + '">Se hva det koster å selge ↓</button>');
    else t += " Da kan rundt <b>" + pct(mal.a) + "</b> stå i fond og aksjer, mot " + pct(mal.a0) + " i dag. Det er omtrent <b>" + kr(-diff) + "</b> som kan flyttes fra sparekontoen. <b>Har du fortsatt en buffer på 1–3 månedslønner etterpå?</b> Hvis ikke, flytt mindre, eller la sparekontoen her være bufferen din. " + '<button type="button" class="link-btn" data-flytt="' + (-diff) + '">Vis hva du kan kjøpe for ' + kr(-diff) + "</button>" + (mal.iBuffer ? " Mer enn det foreslår ikke siden: minst " + pct(BUFFER) + " skal stå på sparekonto som buffer." : "");
    const stMax = mal.kapp.map(id => { const i = ids.indexOf(id); return i < 0 ? 0 : amounts[i] / total; }).reduce((x, y) => Math.max(x, y), 0);
    const overEtter = id => !(kj && !kj.fraKonto) || kj.stopp.includes(id);
    if (kapp && stMax > AKSJE_MAKS + 0.005) { const st = stMax;
      t += mal.kapp.some(overEtter) ? " <b>Du har mye i én aksje:</b> " + (mal.kapp.length > 1 ? "den største er " : "den er ") + pct(st, st < AKSJE_MAKS + 0.02 ? 1 : 0) + " av pengene i dag, mot høyst " + pct(AKSJE_MAKS) + " i målet. Uten å selge kommer du dit bare ved at nye penger går til andre deler." + (kj && kj.anslagVist ? " Se anslaget under kjøpene." : "")
        : " Aksjen er " + pct(st, 1) + " av pengene i dag, men kommer under " + pct(AKSJE_MAKS) + " med pengene du setter inn nå."; }
    if (trygt0 < BUFFER - 0.005 && diff > 0) t += " Du har under " + pct(BUFFER) + " på sparekonto i dag, så bufferen fylles først.";
    li(t);
  }
  if (valgt && avk.has(valgt) && !(mal && mal.kurv && mal.retning === "opp" && /Merk:/.test(steg.join("")))) { const lav = [...avk].filter(([j, r]) => j < valgt && r >= avk.get(valgt) - 0.0005).sort((x, y) => y[1] - x[1])[0];
    if (lav) li("<b>Merk:</b> risiko " + lav[0] + " har gitt like mye eller mer i snitt (" + pct(lav[1], 1) + ") som " + valgt + " (" + pct(avk.get(valgt), 1) + "). Mer svingning gir altså ikke mer avkastning her, så et lavere tall kan være like bra."); }
  const stor = ids.map((id, i) => [id, amounts[i] / total]).filter(x => D.A.get(x[0]).t === "aksje" && x[1] > AKSJE_MAKS + 0.005).sort((x, y) => y[1] - x[1]);
  for (const [id, x] of stor) li(esc(nm(id)) + " er <b>" + pct(x, x < AKSJE_MAKS + 0.02 ? 1 : 0) + "</b> av pengene. Går det dårlig med det ene selskapet, merkes det godt. " + (kj && !kj.fraKonto && !kj.stopp.includes(id) ? "Med pengene du setter inn nå kommer den under " + pct(AKSJE_MAKS) + (kj.kanFaa(id) ? ", så den kan få litt av beløpet." : ".") : "Siden foreslår ikke å kjøpe mer av den så lenge den er over " + pct(AKSJE_MAKS) + "."));
  if (fSum === 0 && sSum > 0) li("Du har ingen brede indeksfond. Et globalt indeksfond sprer pengene på tusenvis av selskaper i mange land.");
  const no = ids.reduce((s, id, i) => s + (D.A.get(id).t === "aksje" || id === "NORGE" ? amounts[i] : 0), 0), inv = ids.reduce((s, id, i) => s + (D.A.get(id).t === "rente" ? 0 : amounts[i]), 0);
  if (inv > 0 && no / inv > 0.5) li("Omtrent <b>" + pct(no / inv) + "</b> av fond- og aksjepengene er i Norge. Går det dårlig her hjemme, kan det meste falle samtidig.");
  if (valgt && mal && mal.tgt && !mal.hold) li((kj && kj.iMal) || (valgt === naa.k && !mal.kapp.length) ? "Under står hvordan du kan fordele det du setter inn, så du holder deg der." : "Under står hva du kan kjøpe for å komme nærmere. Siden selger ingenting for deg.");
  const liste = '<ol class="steg' + (steg.length === 1 ? " en" : "") + '">' + steg.join("") + "</ol>", kort = nesteKort(mal, naa, ids, amounts, total, kj, stor, steg.join(""));
  const apen = !!$("#h-steg .hvorfor[open]");
  $("#h-steg").innerHTML = kort ? kort + '<details class="more hvorfor"' + (apen ? " open" : "") + "><summary>Hvorfor?</summary>" + liste + "</details>" : liste;
  // Knappene i forklaringen skal synes uten å åpne den
  if (kort) { const kn = $("#h-steg .raad-knapper"); $("#h-steg").querySelectorAll(".hvorfor button").forEach(b => kn.append(b)); if (!kn.children.length) kn.remove(); }
  $("#h-kjop-del").hidden = !(valgt && mal && mal.tgt);
  { const na = avk.get(naa.k); $("#h-avk-forklar").textContent = avk.size ? "Prosenten er et regneeksempel for hvert år fremover. Avkastningen lenger opp er det fordelingen din har gitt til nå" + (na != null ? ", så den er ikke lik de " + pct(na, 1) + " under " + naa.k : "") + "." : ""; }
  $("#h-steg").dataset.ny = mal && mal.ny ? mal.ny : "";   // risikotallet målet faktisk gir (brukes av testen)
}

// Det viktigste i rådet: hva, hvor mye og hvor lang tid. Resten står under «Hvorfor?».
// Kjøpsbeløpet i kortet. Betales alt fra sparekontoen, er det samme avrundede tall som det du tar derfra.
const cashAndel = (amounts, total) => total - amounts.reduce((x, y) => x + y, 0) > Math.max(...amounts);
// Uten penger fra sparekontoen er tiden den samme som i kjøpslisten
const nesteMnd = (mal, kj, nye, c) => kj && kj.naadd ? 1 : kj && kj.mnd > 0 && isFinite(kj.mnd) ? (mal.F < 100 ? kj.mnd : Math.min(kj.mnd, kj.mndF > 0 && isFinite(kj.mndF) ? kj.mndF : Math.ceil(nye / c - 1e-9))) : Math.ceil(nye / c - 1e-9);   // å ta noe fra sparekontoen gjør det aldri tregere
// Med aksjer kan hele aksjer flytte målet et par måneder, så fra fire måneder vises et spenn også der
const tidTekst = (m, aksjer) => aksjer && m >= 4 && m < 12 ? (m - 1) + "–" + (m + 2) + " måneder" : m < 12 ? (m === 1 ? "én måned" : m + " måneder") : aarSpenn(m);
// Lang tid er usikker (hele aksjer, og blandingen endrer seg underveis), så fra ett år og oppover vises et spenn
const aarSpenn = m => Math.max(1, Math.floor(m * 0.75 / 12)) + "–" + Math.ceil(m * 1.3 / 12) + " år";
function kjopKr(mal) { const fra = Math.floor(mal.F / 100) * 100; return mal.N < 50 && fra >= 100 ? fra : Math.round(mal.X / 100) * 100; }
function nesteKort(mal, naa, ids, amounts, total, kj, stor, tekst) {
  if (!H.risiko || !mal || !mal.tgt) return "";
  const r100 = x => Math.round(x / 100) * 100, rad = [], obs = [], maal = H.risiko, r = (t, v) => rad.push("<div><dt>" + t + "</dt><dd>" + v + "</dd></div>");
  let tittel = "Slik kommer du til risiko " + maal;
  if (mal.hold) { const lite = 1 - mal.a0 < BUFFER - 0.005, over = stor.length; tittel = "Du er der du vil være"; r("Nye penger", lite ? "Til sparekontoen først" : over >= ids.length && over && !bareFond(mal) ? "Til sparekontoen" : bareFond(mal) && ids.some(id => D.A.get(id).t === "aksje") ? "Til fond og sparekonto" : over ? "Til resten, ikke mer av " + esc(stor.map(x => nm(x[0])).join(", ").replace(/, ([^,]*)$/, " eller $1")) : ids.length ? "Som i dag, mest til " + (cashAndel(amounts, total) ? "sparekontoen" : esc(nm(ids[amounts.indexOf(Math.max(...amounts))]))) : "Til sparekontoen"); if (lite) obs.push("Du har under " + pct(BUFFER) + " på sparekonto. Det er lurt å ha en buffer."); if (kjopType() !== "fond") obs.push("Du har alt risikoen du valgte, så siden velger ikke nye aksjer. Den fortsetter med det du eier."); }
  else if (mal.opp || mal.kurv) {
    const buf = r100(mal.Xc), fra = Math.floor(mal.F / 100) * 100, nye = r100(mal.N), c = H.kilde === "konto" ? 0 : (H.mnd != null ? H.mnd : Math.round(lastMonthly != null ? lastMonthly : S.monthly)) || 0;
    if (buf >= 100) r("Sett på sparekonto", kr(buf));
    if (!mal.bareKonto) {
      const x = kjopKr(mal);
      if (mal.opp) r("Kjøp " + esc(nm(mal.fid)), kr(x));
      else { const fd = !mal.fond ? 0 : mal.planFond != null ? Math.min(x, r100(mal.planFond)) : r100(x / 2); if (fd >= 100) r("Kjøp " + esc(nm(mal.fond)), kr(fd)); if (x - fd >= 100) r("Kjøp aksjer (" + mal.aksjer.length + " selskaper)", kr(x - fd)); }
      if (fra >= 100) r("Av dette kan du ta fra sparekontoen", kr(fra));
    }
    const mnd = c > 0 ? nesteMnd(mal, kj, nye, c) : 0;
    r("Tid", H.kilde === "konto" && kj ? (kj.etter === mal.ny ? "Med en gang, med flyttingen under" : "Flyttingen under er ikke nok alene") : H.kilde === "konto" && H.flytt > 0 ? "Velg «Nye penger» under" : nye < 100 ? "Med en gang" : !(c > 0) ? "Skriv beløpet ditt under" : (mnd > 120 ? "Mer enn ti år" : "Omtrent " + tidTekst(Math.max(1, mnd), mal.kurv)) + " med " + kr(c) + " i måneden");
    if (nye > total) obs.push("Det er mye i forhold til det du har. Du kan også bli på risiko " + naa.k + ".");
    if (fra > (mal.opp ? 0.5 : 0.3) * total) obs.push("Pass på at du fortsatt har 1–3 månedslønner i buffer etterpå.");
    if (mal.kunFondet) obs.push("Med " + kr(mal.mndBelop) + " i måneden blir aksjedelen for liten til å spre på flere selskaper. Derfor foreslår siden bare fondet.");
    if (mal.kurv && !mal.bareKonto) obs.push("Dette er regning ut fra historien, ikke et råd om akkurat disse selskapene. Hver aksje kan falle mye.");
  } else {
    const t = 1 - mal.a, t0 = 1 - mal.a0, diff = r100((t - t0) * total), likt = !mal.trengs && Math.abs(diff) < Math.max(500, 0.01 * total) && !(t0 < BUFFER - 0.005 && t >= BUFFER - 0.005);
    if (maal === naa.k) tittel = mal.kapp.length ? "Du er på risiko " + maal + ". Slik sprer du pengene bedre" : likt ? "Du er der du vil være" : "Du er på risiko " + maal + (diff > 0 ? ". Det som mangler, er en buffer" : "");
    if (mal.kunKonto) obs.push("Med " + kr(mal.mndBelop) + " i måneden rekker det ikke til hele aksjer i alle selskapene. Sparekontoen er også den raskeste veien ned.");
    if (likt) { r("På sparekonto", "Som i dag, rundt " + pct(t0)); if (mal.ny < naa.k && bareFond(mal)) r("Uten å selge", "Sett nye penger på sparekontoen"); }
    else if (mal.trengs) { const c = H.kilde === "konto" ? 0 : (H.mnd != null ? H.mnd : Math.round(lastMonthly != null ? lastMonthly : S.monthly)) || 0, mnd = c > 0 ? nesteMnd({ F: 0 }, kj, mal.trengs, c) : 0;
      r("Sett på sparekonto", kr(mal.trengs)); r("Andel på sparekonto", (pct(t0) === pct(t) ? "Omtrent " + pct(t) + ", som i dag" : pct(t0) + " → " + pct(t))); r("Tid", H.kilde === "konto" ? "Velg «Nye penger» under" : !(c > 0) ? "Skriv beløpet ditt under" : (mnd > 120 ? "Mer enn ti år" : "Omtrent " + tidTekst(Math.max(1, mnd))) + " med " + kr(c) + " i måneden"); }
    else { r("På sparekonto i dag", pct(t0)); r("På sparekonto i målet", pct(t)); if (diff > 0) r("Uten å selge", "Sett nye penger på sparekontoen"); else { r("Kan flyttes fra sparekontoen", kr(-diff)); obs.push("Pass på at du fortsatt har 1–3 månedslønner i buffer etterpå."); } }
    if (mal.kapp.length) r("Høyst " + pct(AKSJE_MAKS) + " i én aksje", esc(mal.kapp.map(nm).join(", ").replace(/, ([^,]*)$/, " og $1")) + " er over i dag");
  }
  if (!mal.kapp.length) if (stor.length) obs.push(stor.map(([id, x]) => esc(nm(id)) + " (" + pct(x, x < AKSJE_MAKS + 0.02 ? 1 : 0) + ")").join(", ").replace(/, ([^,]*)$/, " og $1") + (stor.length === 1 ? " er en stor del" : " er store deler") + " av pengene. Går det dårlig med ett selskap, merkes det godt.");
  if (/Merk:/.test(tekst)) obs.push("Mer risiko gir ikke mer avkastning her. Et lavere tall kan være like bra.");
  return '<div class="raad"><h3>' + tittel + "</h3><dl>" + rad.join("") + "</dl>" + obs.map(o => '<p class="raad-obs">' + o + "</p>").join("") + '<div class="raad-knapper"></div></div>';
}

// «Se regnestykket» i «Hva bør du gjøre videre?»: de samme tallene som siden bruker, med det du eier
function renderNesteCalc(mal, naa, kj) {
  const box = $("#h-neste-mer"), el = $("#h-neste-calc"); if (!box) return;
  if (!mal || !mal.tgt || !kj) { box.hidden = true; el.innerHTML = ""; return; }
  box.hidden = false;
  const G = M.RISIKO_GRENSER, k = mal.ny, band = k === 1 ? "under " + pctTrim(G[0]) : k === 7 ? "over " + pctTrim(G[5]) : "mellom " + pctTrim(G[k - 2]) + " og " + pctTrim(G[k - 1]);
  const navn = id => id === "_KONTO" ? kontoNavn() : esc(nm(id)), keys = kj.keys.slice().sort((x, y) => (x === "_KONTO" ? -1 : y === "_KONTO" ? 1 : (kj.tgt.get(y) || 0) - (kj.tgt.get(x) || 0)));
  const altKonto = !kj.fraKonto && !kj.ett && kj.forst < kj.c - 0.5 && kj.rund[kj.keys.indexOf("_KONTO")] >= kj.c - 10;
  const kapp = mal.kapp.map(id => esc(nm(id))).join(", ").replace(/, ([^,]*)$/, " og $1");
  let h = "<h3>1. Risikoen din nå</h3>" + calcRow("Svingning per år med det du eier", pct(naa.vol, 1)) + calcRow("Det gir risikotall", naa.k + " av 7", true);
  h += "<h3 style=\"margin-top:14px\">2. Målet</h3><p>" + (mal.hold ? "Du er allerede på risiko " + k + ", så målet er fordelingen du har i dag" + (mal.a0 > 1 - BUFFER + 1e-9 ? ", men med " + pct(BUFFER) + " på sparekonto" : "") + ".</p>" : "") + (mal.opp || mal.kurv ? "Alt du eier, står som i dag. Siden prøver ulike beløp i " + (mal.opp ? esc(nm(mal.fid)) : (mal.fond ? esc(nm(mal.fond)) + " og " : "") + "aksjene " + mal.aksjer.map(id => esc(nm(id))).join(", ").replace(/, ([^,]*)$/, " og $1")) + " til svingningen havner " + band + ". Det er grensene for risiko " + k + ". Siden velger det minste beløpet som gir tallet, og legger seg litt innenfor grensen så tallet holder seg. " + (mal.plan ? "Beløpene under følger kjøpslisten måned for måned, som fyller det som mangler mest først. " : "") + (mal.opp ? "Fondet" : "Kjøpene") + " betales først med det som står på sparekonto over " + pct(BUFFER) + ", så med nye penger. Uten å selge trengs omtrent " + kr(kjopKr(mal)) + (mal.opp ? " i fondet" : mal.fond ? " i fondet og aksjene" : " i aksjene") + (mal.Xc >= 100 ? " og " + kr(Math.round(mal.Xc / 100) * 100) + " mer på sparekonto" : "") + (mal.F >= 100 ? ", hvorav " + kr(Math.floor(mal.F / 100) * 100) + " flyttes fra sparekontoen" : "") + ". Nye penger til sammen: " + kr(Math.round(mal.N / 100) * 100) + ", og totalen blir " + kr(Math.round(mal.Tmal / 100) * 100) + ".</p>" + '<table class="tb-n"><thead><tr><th>Del</th><th>I dag</th><th>I målet</th></tr></thead><tbody>' +
    keys.map(id => "<tr><td>" + navn(id) + "</td><td>" + pct((kj.have.get(id) || 0) / kj.total, 1) + "</td><td>" + pct(kj.tgt.get(id) || 0, 1) + "</td></tr>").join("") + "</tbody></table>" +
    calcRow("I fond og aksjer: i dag → i målet", pct(mal.a0) + " → " + pct(mal.a)) + calcRow("Svingning per år med målet", pct(mal.vol, 1)) + calcRow("Det gir risikotall", k + " av 7", true) : "") + (mal.opp || mal.kurv || mal.hold ? "" : (kapp ? "Fondene og aksjene dine beholdes, men " + kapp + " er satt ned til " + pct(AKSJE_MAKS) + " av pengene, og resten er lagt i globalt indeksfond." : "Fondene og aksjene dine beholdes i samme forhold.") +
    " Så prøver siden ulike andeler på sparekonto til svingningen havner " + band + ". Det er grensene for risiko " + k + ". " + (mal.trengs ? "Uten å selge trengs omtrent " + kr(mal.trengs) + " i nye penger på sparekontoen. Det er det minste beløpet som gir tallet." : "Siden velger den andelen som gir minst endring fra i dag, og legger seg litt innenfor grensen så tallet holder seg.") + " Den tar aldri sparekontoen under " + pct(BUFFER) + " av pengene.</p>" +
    '<table class="tb-n"><thead><tr><th>Del</th><th>I dag</th><th>I målet</th></tr></thead><tbody>' +
    keys.map(id => "<tr><td>" + navn(id) + "</td><td>" + pct((kj.have.get(id) || 0) / kj.total, 1) + "</td><td>" + pct(kj.tgt.get(id) || 0, 1) + "</td></tr>").join("") + "</tbody></table>" +
    calcRow("I fond og aksjer: i dag → i målet", pct(mal.a0) + " → " + pct(mal.a)) + calcRow("Svingning per år med målet", pct(mal.vol, 1)) + calcRow("Det gir risikotall", k + " av 7", true));
  { const r = malAvk(mal); if (r != null) h += calcRow("Avkastning i snitt per år med målet (regneeksempel, før skatt)", pct(r, 1)); }
  h += "<h3 style=\"margin-top:14px\">3. Denne måneden</h3><p>Du har " + kr(kj.total) + (kj.fraKonto ? " og flytter " + kr(kj.c) + " fra sparekontoen, så totalen er fortsatt " + kr(kj.T) + "." : " og setter inn " + kr(kj.c) + ", til sammen " + kr(kj.T) + ".") + " " + (mal.kurv || mal.opp || bareFond(mal) ? "Bare det siden har valgt for nye penger, og sparekontoen, får mer. " : "") + "For hver del regner siden: målet × " + kr(kj.T) + " minus det du har. Blir det mindre enn 0 kr, regnes det som 0 kr, for siden selger ikke.</p>" +
    '<p class="dra-hint">Dra tabellen sidelengs for å se alle kolonnene.</p><div class="tbl-wrap"><table class="tb-n"><thead><tr><th>Del</th><th>Målet × ' + kr(kj.T) + '</th><th>Har</th><th>Mangler</th><th>Kjøp</th></tr></thead><tbody>' +
    keys.map(id => { const i = kj.keys.indexOf(id); return "<tr><td>" + navn(id) + "</td><td>" + kr((kj.tgt.get(id) || 0) * kj.T) + "</td><td>" + kr(kj.have.get(id) || 0) + "</td><td>" + (kj.fraKonto && id === "_KONTO" ? "–" : kr(kj.def[i])) + "</td><td>" + (kj.fraKonto && id === "_KONTO" ? "−" + kr(Math.round(kj.c / 10) * 10) : kr(kj.rund[i])) + "</td></tr>"; }).join("") + "</tbody></table></div>" +
    calcRow("Mangler til sammen", kr(kj.sd)) + calcRow(kj.fraKonto ? "Du flytter fra sparekontoen" : "Du setter inn", kr(kj.c), true) +
    "<p>" + (altKonto ? kj.keys.some((id, i) => id !== "_KONTO" && kj.def[i] >= 1) ? (kj.forst > 0 ? "Først går " + kr(kj.forst) + " til sparekontoen, som er under " + pct(BUFFER) + " av pengene. Resten er for lite til en hel aksje, så det går også dit." : "Beløpet er for lite til hele aksjer nå, så alt går til sparekontoen denne måneden.") + " Neste måned regner siden på nytt." : "Hele beløpet går til sparekontoen" + (kj.forst > 0 ? ". Den er under " + pct(BUFFER) + " av pengene, og" : ", for") + " ingen av de andre delene skal ha mer nå." : (kj.forst > 0 && kj.ett !== "_KONTO" ? (kj.forst >= kj.c - 0.5 ? "Hele beløpet går til sparekontoen, fordi den er under " + pct(BUFFER) + " av pengene. " : "Først går " + kr(kj.forst) + " til sparekontoen, så den kommer opp til " + pct(BUFFER) + (kj.ett || kj.reserve ? ". " : ". Resten fordeles på de andre delene. ")) : "") + (kj.fraKonto ? "Pengene tas fra sparekontoen og deles mellom delene som mangler, etter hvor mye hver mangler." : kj.forst >= kj.c - 0.5 && kj.ett !== "_KONTO" ? "" : kj.ett ? (kj.ett === "_KONTO" ? "Risikoen skal ned, så hele beløpet går til sparekontoen. Det går raskest uten å selge." : (kj.forst > 0 ? "Resten går til " : "Hele beløpet går til ") + esc(nm(kj.ett)) + ". Det går raskest uten å selge.") : kj.iMal ? "Du står allerede omtrent som målet, så hver del får sin andel av beløpet." : Math.abs(kj.sd - kj.c) < Math.max(1, 0.02 * kj.c) ? "Beløpet dekker omtrent akkurat det som mangler."
      : kj.sd > kj.c ? (kj.def.filter(d => d > 0.5).length > 1 ? "Det mangler mer enn du setter inn, så beløpet deles etter hvor mye hver del mangler. Den som mangler dobbelt så mye, får dobbelt så mye." : "Det mangler mer enn du setter inn, så hele beløpet går til den ene delen som mangler.")
      : "Du setter inn mer enn det som mangler. Hver del får det den mangler, og resten deles slik målet er fordelt.")) + (kj.reserve ? " Du eier ingen fond, så det som skal til fond, går til " + esc(nm("GLOBAL")) + "." : "") +
    (kj.fraKonto ? "" : " Kortet over regner uten beløpet du setter inn nå. Derfor kan tallet der være litt annerledes enn «Mangler til sammen».") +
    (kj.stopp.length ? " " + kj.stopp.map(id => esc(nm(id))).join(" og ") + " er allerede over " + pct(AKSJE_MAKS) + " av pengene og får ingenting." : "") +
    (kj.pool > 0 && !altKonto ? " Beløp som er for lite til én hel aksje, " + (kj.igjen ? "blir stående på sparekontoen." : "er lagt i " + kj.poolNavn + ".") : "") + " Tallene er rundet av.</p>";
  el.innerHTML = h;
}
let sisteIds = null, muEndret = null;   // fondene og aksjene ved forrige tegning: endres de, må risikoen velges på nytt
function renderHold() {
  const rowsIn = new Map();
  for (const r of H.rows) if (r.kr > 0 && D.A.has(r.id)) rowsIn.set(r.id, (rowsIn.get(r.id) || 0) + r.kr);
  const cash = Math.max(0, H.cash || 0) + Math.max(0, H.kont || 0), ids = [...rowsIn.keys()], amounts = ids.map(id => rowsIn.get(id));
  { const key = ids.slice().sort().join(","); if (sisteIds != null && key !== sisteIds) { H.risiko = null; H.kilde = "ny"; $("#h-velg-msg").hidden = true; } sisteIds = key; }
  const risky = amounts.reduce((a, b) => a + b, 0), total = cash + risky;
  const title = $("#h-title"), sum = $("#h-summary"), pill = $("#h-profile"); $("#hold-results").classList.toggle("tom", total <= 0); if (total <= 0) leggLukket = false; leggVis(total, H.rows.reduce((s, r) => s + (r.kr > 0 && D.A.has(r.id) ? Math.max(1, (r.fond || []).length) : 0), 0));
  if (total <= 0) {
    if (!H.rows.length) res = null;   // alle radene er slettet: resultatet hører til filene, ikke til det du skriver inn nå
    title.textContent = "Her kommer resultatet"; pill.hidden = true; $("#h-kjop-del").hidden = true; $("#h-avk-forklar").textContent = ""; $("#hold-kort").hidden = true; renderBuy(0, new Map(), 0, null); $("#h-velg").innerHTML = $("#h-steg").innerHTML = ""; renderNesteCalc(null);
    sum.innerHTML = '<p class="empty">Legg inn det du eier, så ser du risikoen og hva du kan gjøre videre.</p>';
    hjNaa = null; $("#h-rc").innerHTML = $("#h-risk").innerHTML = ""; $("#h-crisis").innerHTML = ""; $("#h-crisis-lede").textContent = ""; $("#h-land").hidden = $("#h-tall").hidden = true; $("#h-tall-ut").innerHTML = $("#h-land-ut").innerHTML = ""; holdFilm([]); renderRes(); return;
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
  const mal0 = smaaBelop(holdMaal(ids, amounts, cash, total, naa), ids, amounts, cash, total, naa), mal = mal0 ? { ...mal0 } : mal0;
  // Mangler det under 100 kr, rundes det opp til 100, så siden ikke ber noen kjøpe for 0 kr
  if (mal && (mal.kurv || mal.opp) && mal.X + mal.Xc < 100) Object.assign(mal, mal.F > 0 ? { X: 100, Xc: 0, F: 100, N: 0, Tmal: total } : { X: 100, Xc: 0, F: 0, N: 100, Tmal: total + 100 });   // mal er en kopi: kjøpslisten fyller inn beløpene som passer til månedsbeløpet
  // Holder det å flytte fra sparekontoen, rundes beløpet opp så det faktisk holder, også med hele aksjer. Går det ut over bufferen, trengs litt nye penger.
  else if (mal && (mal.kurv || mal.opp) && mal.F >= 100 && mal.N < 100) {
    const maksF = Math.floor(Math.max(0, cash - BUFFER * total) / 100) * 100, holder = f => { const s = maanedSim(mal, rowsIn, cash, total, 0, 1, true, f); return omRt(new Map([...s.v].filter(([, x]) => x > 0)), s.kt).k >= mal.ny; };
    let f = Math.ceil((mal.F + mal.N) / 100 - 1e-6) * 100; if (mal.ny > mal.naa.k) for (let n = 0; n < 20 && f + 100 <= maksF && !holder(f); n++) f += 100;
    const F = Math.min(f, maksF); Object.assign(mal, F >= f ? { X: f, Xc: 0, F: f, N: 0, Tmal: total } : { X: f, Xc: 0, F, N: f - F, Tmal: total + f - F });
  }
  // Ned med bare sparekonto: finn det minste beløpet som gir tallet når ingenting selges, så kort, «Hvorfor?», liste og regnestykke bruker samme mål
  if (mal && mal.tgt && !mal.hold && mottaker(mal) === "_KONTO") {
    const nok = x => omRt(rowsIn, cash + x).k <= mal.ny; let hi = 100; while (hi < 30 * total && !nok(hi)) hi *= 1.5;
    if (nok(hi)) { let lo = 0; for (let n = 0; n < 30 && hi - lo > 1; n++) { const m = (lo + hi) / 2; if (nok(m)) hi = m; else lo = m; }
      const x = Math.max(100, Math.ceil(hi / 100) * 100), T = total + x, ut = new Map(ids.map(id => [id, rowsIn.get(id) / T])); ut.set("_KONTO", (cash + x) / T);
      Object.assign(mal, { trengs: x, kapp: [], tgt: ut, a: risky / T, vol: omRt(rowsIn, cash + x).vol }); }
  }
  const maksK = holdMaksEkte(ids, amounts, cash, total, naa);
  { const hk = $("#hold-kort"); hk.hidden = false; hk.innerHTML = "Risiko <b>" + naa.k + " av 7</b> (" + RT_ORD[naa.k - 1] + "), svinger " + pct(naa.vol, 1) + " i året. " + '<button type="button" class="btn" id="hold-kort-go" style="margin-top:10px;display:flex;width:fit-content">Se hva du bør gjøre videre ↓</button>'; }
  const bar = naaBar(ids, amounts, cash, total, naa);
  const kjop = renderBuy(cash, rowsIn, total, mal); renderNeste(mal, naa, ids, amounts, total, fSum, sSum, maksK, kjop, bar, cash); renderNesteCalc(mal, naa, kjop);
  renderMaal(ids, amounts, cash, total, naa, maksK, bar);
  renderOmlegg(ids, amounts, cash, total, naa);
  const ekte = ids.some(id => id !== "RENTE");
  hjNaa = { total, k: naa.k };
  sum.innerHTML = '<div class="kort-fortalt"><p><b>Kort fortalt:</b> Du har <b>' + kr(total) + "</b>. Risikoen er <b>" + naa.k + " av 7</b> (" + RT_ORD[naa.k - 1] + ")" + (naa.k === 1 && total * naa.vol < 500 ? ". Sparekonto svinger nesten ikke, men renten kan endre seg.</p>" : ". Et vanlig år kan verdien gå rundt <b>" + kr(Math.max(100, Math.round(total * naa.vol / 100) * 100)) + "</b> opp eller ned, i dårlige år mer.</p>") +
    '<p><b>Neste steg:</b> velg hvor mye risiko du vil ha, så sier siden hva du kan kjøpe.</p><button type="button" class="btn" data-ga="#h-neste">Gå til «Hva bør du gjøre videre?»</button></div>' + segBar([{ navn: kontoNavn(), c: "spare", v: cash / total, kr: cash }, { navn: "Rentefond", c: "rente", v: bSum / total, kr: bSum }, { navn: "Fond", c: "fond", v: fSum / total, kr: fSum }, { navn: "Enkeltaksjer", c: "aksje", v: sSum / total, kr: sSum }].filter(p => p.v > 0 || p.c !== "rente")) +
    '<p class="rt-h" id="h-periode">' + (fo ? "Fra du startet i " + mndNo(D.uker[f]) + ", det du faktisk har eid" : (fra.fil ? "Fra du startet i " + mndNo(D.uker[f]) : "De siste fem årene") + ", med fordelingen du har i dag") + "</p>" +
    '<div class="stats3' + (vis.verst ? " stats4" : "") + '" style="margin-top:6px">' +
    (din != null ? '<div class="stat"><div class="s-l">Din avkastning</div><div class="s-v">' + tegn(din) + '</div><div class="s-s">per år, ' + (res && res.egen > 0 ? "med totalen du skrev inn" : "fra filen") + '</div></div>'
      : '<div class="stat"><div class="s-l">Avkastning</div><div class="s-v">' + tegn(vis.uker >= 52 ? vis.avk : vis.total) + '</div><div class="s-s">' + (vis.uker >= 52 ? "per år" : "totalt") + (ekte ? ", med utbytte" : "") + "</div></div>") +
    '<div class="stat"><div class="s-l">Største fall</div><div class="s-v">' + minFall(vis.fall) + '</div><div class="s-s">' + (vis.fall > 0.0005 ? "rundt " + kr(Math.round(falKr / 100) * 100) + (fo ? ", fra " + mndNo(D.uker[ddE.peakT]) + " til " + mndNo(D.uker[ddE.troughT]) : " med det du har nå") : "ingen fall av betydning") + "</div></div>" +
    (vis.verst ? '<div class="stat"><div class="s-l">' + (vis.verst.r > 0 ? "Selv de dårligste 12 månedene gikk opp" : "Dårligste 12 måneder") + '</div><div class="s-v">' + tegn(vis.verst.r) + '</div><div class="s-s">fram til ' + mndNo(vis.verst.d) + "</div></div>" : "") + "</div>" +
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
// Teksten på en side, linje for linje. Stor avstand mellom ordene blir tab, så kolonnene i en tabell holdes fra hverandre.
function pdfLinjer(items) {
  const rad = [];
  for (const i of items) {
    if (!i.str || !i.str.trim() || !i.transform) continue; const x = i.transform[4], y = i.transform[5], h = Math.abs(i.transform[3]) || i.height || 10;
    let r = rad.find(r => Math.abs(r.y - y) <= h * 0.4); if (!r) rad.push(r = { y, d: [] }); r.d.push({ x, w: i.width || 0, s: i.str, h });
  }
  rad.sort((a, b) => b.y - a.y);
  return rad.map(r => { r.d.sort((a, b) => a.x - b.x); let ut = "", slutt = null; for (const d of r.d) { if (slutt !== null) { const gap = d.x - slutt; ut += gap > d.h * 1.2 ? "\t" : gap > d.h * 0.15 && !/\s$/.test(ut) && !/^\s/.test(d.s) ? " " : ""; } ut += d.s; slutt = d.x + d.w; } return ut; }).join("\n");
}
// Hele PDF-en → CSV-tekst i Nordnet-format. vis(n, av) viser hvor langt den har kommet.
async function pdfTilCsv(buf, vis) {
  const m = await pdfjs(), last = m.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false });
  try {
    const doc = await last.promise;
    if (doc.numPages > PDF_SIDER) throw new Error("sider");
    const rader = [], ukjent = [], linjer = []; let forsikring = false;
    for (let n = 1; n <= doc.numPages; n++) {
      const side = await doc.getPage(n), c = await side.getTextContent(), t = c.items.map(i => i.str + (i.hasEOL ? "\n" : " ")).join(""); side.cleanup(); if (linjer.length < 400) linjer.push(pdfLinjer(c.items));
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
    return { csv, sider: doc.numPages, lest: rader.length, ukjent, forsikring, saldo, tekst: linjer.join("\n") };
  } finally { last.destroy(); }
}
function impLes(valgte) {
  const nr = impNr; if (!impVent || impObs.nr !== nr) { impObs = []; impObs.nr = nr; impFeil(""); } if (!valgte.length) return;
  impVent++; impKo = impKo.then(() => nr === impNr ? impLesNå(valgte, nr, impObs) : 0).catch(() => impFeil("Filene kunne ikke leses.")).then(() => { impVent--; });
}
async function impLesNå(valgte, nr, feil) {
  const nye = [], andre = [];   // andre: filer som ikke er fra Nordnet. De leses som tekst med navn og beløp.
  for (const fil of valgte) {
    const navn = "«" + fil.name + "»";
    if (impFiler.length + nye.length >= IMP_MAKS) { feil.push("Du kan ha høyst " + IMP_MAKS + " filer. Resten er ikke med."); break; }
    const erPdf = /\.pdf$/i.test(fil.name) || fil.type === "application/pdf";
    if (/\.(xlsx?|numbers|ods)$/i.test(fil.name)) { feil.push(navn + " er et regneark og kan ikke leses. Er den fra Nordnet, velg CSV-filen (eller PDF-en). Er den fra en annen bank, åpne regnearket, merk alt, kopier og lim det inn under «Lim inn fra nettbanken»."); continue; }
    if (fil.size > (erPdf ? PDF_MAKS : 5e6)) { feil.push(navn + " er for stor. En " + (erPdf ? "PDF kan være på høyst 30 MB." : "fil kan være på høyst 5 MB.")); continue; }
    try {
      let tekst, pdf = null;
      if (erPdf) {
        impFeil("Leser PDF-en … Det kan ta litt tid."); $("#imp-err").classList.add("info");
        try { pdf = await pdfTilCsv(await fil.arrayBuffer(), (n, av) => { if (nr === impNr) impFeil("Leser PDF-en: side " + NF0.format(n) + " av " + NF0.format(av) + " …"); }); }
        catch (e) { if (nr !== impNr) return; feil.push(navn + (e.message === "sider" ? " har mer enn " + NF0.format(PDF_SIDER) + " sider. Bruk CSV-filen i stedet." : e && /import|module|fetch|load/i.test(String(e.message || e)) ? " kunne ikke leses, fordi PDF-leseren ikke ble lastet. Sjekk nettet og prøv igjen, eller bruk CSV-filen." : " kunne ikke leses som PDF. Er den fra Nordnet, bruk CSV-filen. Fra en annen bank kan du kopiere teksten og lime den inn under «Lim inn fra nettbanken».")); continue; }
        finally { $("#imp-err").classList.remove("info"); }
        if (nr !== impNr) return;
        if (!pdf.lest) { andre.push({ navn, tekst: pdf.tekst }); continue; }   // ikke Nordnet: let etter navn og beløp
        tekst = pdf.csv;
      } else tekst = filTekst(await fil.arrayBuffer());
      if (nr !== impNr) return;
      if (impFiler.concat(nye).some(x => x.tekst === tekst)) { feil.push(navn + " er lagt til fra før."); continue; }
      if (impFiler.concat(nye).reduce((a, x) => a + linjer(x.tekst), linjer(tekst)) > IMP_RADER) { feil.push(navn + " er ikke lagt til. Filene har til sammen mer enn " + IMP_RADER.toLocaleString("nb-NO") + " linjer."); continue; }
      let data; try { data = lesFil(tekst); } catch (e) { if (e.message !== "kolonner" || pdf) throw e; andre.push({ navn, tekst: (tekst.split(";").length > tekst.split("\t").length ? tekst.replace(/;/g, "\t") : tekst).replace(/"/g, "") }); continue; }
      if (pdf) { data.pdf = true; data.forsikring = pdf.forsikring; data.saldo = pdf.saldo; data.hoppet = pdf.ukjent; data.sider = pdf.sider; } else if (/PREMIE|FORSIKRING/i.test(tekst)) data.forsikring = true;
      nye.push({ navn: fil.name, tekst, data });
    } catch (e) { if (nr !== impNr) return; feil.push(navn + (e.message === "tom" ? " har ingen handler, aksjer eller fond." : e.message === "kolonner" ? " mangler kolonnene med navn og antall. Velg filen med transaksjoner fra Nordnet." : e.message === "rader" ? " har mer enn " + IMP_RADER.toLocaleString("nb-NO") + " linjer. Del den opp i flere filer." : e.message === "dato" ? " har datoer siden ikke kan lese. De må stå som 2024-06-03 eller 03.06.2024." : " kunne ikke leses. Velg en CSV-fil.")); }
  }
  if (nye.length) { const ok = impByggOpp(impFiler.concat(nye)); if (ok) feil.push(ok); else { $("#imp-t").focus({ preventScroll: true }); $("#imp").scrollIntoView({ block: "start" }); } }
  const navnA = andre.map(x => x.navn).join(" og ");
  if (andre.length && (nye.length || impFiler.length)) feil.push(navnA + " mangler kolonnene med navn og antall som Nordnet-filene har, og kan ikke regnes sammen med dem. Er " + (andre.length > 1 ? "de" : "den") + " fra en annen bank, legg " + (andre.length > 1 ? "dem" : "den") + " inn for seg.");
  else if (andre.length) {
    const r = limLes(andre.map(x => x.tekst).join("\n\n"), true);
    if (typeof r === "string") feil.push(navnA + " er ikke fra Nordnet, og siden fant ingen fond eller aksjer med beløp i " + (andre.length > 1 ? "dem" : "den") + ". Har du en annen bank? Kopier oversikten og lim den inn under «Lim inn fra nettbanken».");
    else { for (const x of r.rader) x.limFil = true; r.limFil = navnA; r.limObs.unshift("Beløpene er hentet fra " + navnA + ". Er filen gammel, for eksempel årsoppgaven, er verdien fra den datoen og ikke i dag. Skriv inn dagens verdi hvis du vet den."); imp = r; impFiler = []; renderImp(); $("#imp-t").focus({ preventScroll: true }); $("#imp").scrollIntoView({ block: "start" }); }
  }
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
  const H_ = { kurs: x => NF4.format(x.antall) + " stk. × " + NF2.format(x.pris) + " kr (siste kurs)", anslag: x => NF4.format(x.antall) + " andeler. Verdien er et anslag: prisen da du handlet sist (" + dateNo(x.dato) + "), justert med hvordan indeksen har gått siden.", gammel: x => NF4.format(x.antall) + " stk. til prisen du handlet for " + dateNo(x.dato) + ". Sjekk beløpet.", fil: x => (x.antall > 0 ? NF4.format(x.antall) + (x.lim && x.fond ? " andeler. " : " stk. ") : "") + (!x.lim ? "Verdien står i filen." : x.usikker ? "Det sto flere tall her. Siden tok det som ligner mest på verdien i dag. Sjekk beløpet." : x.limFil ? "Beløpet er fra filen." : "Beløpet er fra teksten du limte inn."), mangler: x => NF4.format(x.antall) + " stk. Fant ingen pris. Skriv inn beløpet." };
  const rad = (x, i) => {
    const feil = x.sjekk && !x.sjekk.ok, merke = feil ? ["avvik", "Sjekk denne"] : x.usikker ? ["avvik", "Sjekk beløpet"] : x.gjett ? ["", x.fond ? "Regnes som globalt fond" : "Regnes som annen aksje"] : x.egen2 ? ["ok", "Valgt av deg"] : x.fond ? ["", "Lignende fond"] : x.sjekk ? ["ok", "Navn og pris stemmer"] : ["ok", "Treff på navn"];
    return '<div class="imp-rad"><label class="switch" for="imp-med-' + i + '"><input type="checkbox" id="imp-med-' + i + '" data-med="' + i + '"' + (x.med ? " checked" : "") + '><b>' + esc(x.navn) + '</b><span class="imp-merke ' + merke[0] + '">' + merke[1] + '</span></label><small>' + esc(H_[x.hvordan](x)) + (feil ? '<span class="imp-adv">Du handlet til ' + NF2.format(x.betalt) + " kr " + esc(dateNo(x.dato)) + ". Kursen til " + esc(nm(x.id)) + " var rundt " + NF2.format(x.sjekk.pris) + ' kr da, justert for utbytte. Det kan være feil aksje.</span>' : '') + '</small>' +
      '<select data-valg="' + i + '" aria-label="' + esc(x.navn) + ' regnes som">' + holdOptions(x.id) + '</select><div class="money"><input data-kr="' + i + '" inputmode="numeric" autocomplete="off" aria-label="Verdi av ' + esc(x.navn) + '" value="' + tom(x.kr) + '"><span>kr</span></div></div>';
  };
  const gruppe = (navn, fond, txt) => { const l = imp.rader.map((x, i) => [x, i]).filter(y => y[0].fond === fond); return l.length ? '<section class="imp-gr"><h3>' + navn + " (" + l.length + ")</h3><p class=\"hint\">" + txt + "</p>" + l.map(y => rad(y[0], y[1])).join("") + "</section>" : ""; };
  $("#imp-rader").innerHTML = gruppe("Fond", true, "Siden har bare brede indeksfond. " + (imp.rader.filter(x => x.fond).length > 1 ? "Fondene dine regnes" : "Fondet ditt regnes") + " som det som ligner mest, så risikoen blir omtrentlig.") + gruppe("Aksjer", false, imp.lim ? "Beløpene er fra " + (imp.limFil ? "filen" : "teksten du limte inn") + ". Står en aksje som «Annen aksje», velg riktig aksje i listen hvis den finnes der." : "Aksjer siden kjenner, får siste kurs fra Oslo Børs. Prisen du handlet til, sammenlignes med kursen samme dag.") +
    (imp.spare ? '<div class="imp-rad"><label class="switch" for="imp-spare"><input type="checkbox" id="imp-spare"' + (imp.medSpare ? " checked" : "") + "><b>Sparekonto</b></label><small>" + (H.cash > 0 ? "Du har alt skrevet inn " + kr(H.cash) + " på sparekonto. Kryss av for å bruke dette i stedet." : "Legges inn som penger på sparekonto. Fjern krysset hvis beløpet er feil.") + '</small><span></span><b class="imp-sum">' + kr(imp.spare) + "</b></div>" : "") +
    (imp.kont ? '<div class="imp-rad"><label class="switch" for="imp-kont"><input type="checkbox" id="imp-kont"' + (imp.medKont ? " checked" : "") + '><b>Penger på kontoen</b></label><small>' + (imp.lim ? "Fra linjen med «Disponibelt», «Kontanter» eller «Saldo» i " + (imp.limFil ? "filen" : "teksten") + "." : "Saldoen etter siste transaksjon.") + ' Den legges inn som kontanter på investeringskontoen. Det du har skrevet om sparekontoen, beholdes.</small><span></span><b class="imp-sum">' + kr(imp.kont) + "</b></div>" : "");
  $("#imp-kort").hidden = !imp.kort;
  $("#imp-filer").innerHTML = impFiler.map((x, i) => '<li><span>' + esc(x.navn) + "</span><small>" + (x.data.handler ? NF0.format(x.data.handler.length) + (x.data.pdf ? (x.data.handler.length === 1 ? " hendelse" : " hendelser") : x.data.handler.length === 1 ? " linje" : " linjer") + ", " + esc(dateNo(x.data.handler[0].dato.slice(0, 10))) + " til " + esc(dateNo(x.data.handler[x.data.handler.length - 1].dato.slice(0, 10))) : "Liste med " + x.data.liste.length + (x.data.liste.length === 1 ? " papir" : " papirer")) + '</small><button type="button" class="x-btn" data-fil="' + i + '" aria-label="Fjern filen ' + esc(x.navn) + '">×</button></li>').join("");
  const obs = imp.lim ? imp.limObs.slice() : []; $("#imp-t").textContent = imp.limFil ? "Dette fant vi i " + imp.limFil : imp.lim ? "Dette fant vi i teksten" : "Dette fant vi i filene"; $("#imp-mer").parentNode.hidden = !!imp.lim; $("#imp-filer").hidden = !!imp.lim;
  for (const x of impFiler.filter(x => x.data.pdf)) {
    const h = x.data.hoppet || [], sider = h.length === 1 ? "Side " + h[0] + " er" : "Side " + h.slice(0, 5).join(", ").replace(/, ([^,]*)$/, " og $1") + (h.length > 5 ? " med flere" : "") + " er";
    obs.push("«" + x.navn + "» er lest fra PDF. " + (x.data.saldo != null ? "Saldoen står ikke i PDF-en, så siden har regnet den ut fra innskudd, kjøp, salg og kostnader. Stemmer den ikke med det banken viser, fjern krysset ved «Penger på kontoen»." : "Saldoen står ikke i PDF-en, og den kan ikke regnes ut fordi PDF-en ikke starter fra begynnelsen. Har du penger stående på kontoen, skriv dem inn under «Det du eier i dag».") + (h.length ? " " + sider + " hoppet over, fordi " + (h.length === 1 ? "den ikke er en handel, et innskudd eller en kostnad." : "de ikke er handler, innskudd eller kostnader.") : ""));
  }
  for (const x of impFiler.filter(x => x.data.forsikring)) obs.push("«" + x.navn + "» ser ut som en pensjons- eller forsikringskonto (med innbetalinger til pensjon). Risikotallet gjelder likt, men pengene er ofte bundet til pensjonsalder, og skatten i regneeksemplene er regnet som for aksjesparekonto. Den stemmer ikke for denne kontoen.");
  if (imp.dobbelt) obs.push((imp.dobbelt === 1 ? "Én linje" : NF0.format(imp.dobbelt) + " linjer") + " sto i flere filer og er bare telt én gang."); if (imp.utenKonto) obs.push("Filene sier ikke hvilken konto handlene hører til. " + (imp.utenKonto === "saldo" ? "Saldoen i den ene filen starter der den andre slutter" : "Noen linjer er like") + ", så filene er regnet som én konto. Er det to kontoer, blir tallene feil."); if (imp.toLister) obs.push("En liste over det du eier kan ikke kontrolleres mot de andre filene. Sjekk at ingenting står to ganger.");
  $("#imp-dobbelt").textContent = obs.join("\n\n"); $("#imp-dobbelt").hidden = !obs.length; $("#imp-mer").disabled = impFiler.length >= IMP_MAKS; impStatus();
}
function impStatus() {
  if (!imp) return; const med = imp.rader.filter(x => x.med), mangl = med.filter(x => !D.A.has(x.id) || !(x.kr > 0)).length, sum = med.reduce((a, x) => a + x.kr, 0) + (imp.medKont ? imp.kont : 0) + (imp.medSpare ? imp.spare || 0 : 0);
  $("#imp-txt").innerHTML = "Fant <b>" + imp.rader.length + (imp.rader.every(x => x.fond) ? " fond" : imp.rader.every(x => !x.fond) ? (imp.rader.length === 1 ? " aksje" : " aksjer") : imp.rader.length === 1 ? " fond eller aksje" : " fond og aksjer") + "</b> du eier" + (imp.siste ? ", etter transaksjoner til " + esc(dateNo(imp.siste)) : "") + ". Til sammen <b>" + kr(sum) + "</b>" + (imp.medSpare && imp.spare > 0 ? " med sparekontoen" : "") + (imp.medKont && imp.kont > 0 ? (imp.medSpare && imp.spare > 0 ? " og kontantene" : " med kontantene") : "") + ". Se over før du bruker dem.";
  $("#imp-mangler").textContent = mangl ? (mangl === 1 ? "Én rad" : mangl + " rader") + " mangler beløp eller valg. Fyll det inn, eller fjern krysset." : ""; $("#imp-mangler").hidden = !mangl;
  $("#imp-bruk").disabled = !!mangl || !(sum > 0); $("#imp-bruk").textContent = H.rows.some(r => r.kr > 0) ? "Bytt ut fondene og aksjene som står der" : "Bruk disse";
}
/* ---------- Lim inn fra nettbanken ---------- */
// Teksten leses bare her i nettleseren. Den lagres ikke og sendes ikke noe sted.
const LIM_MAKS = 200000, LIM_LINJER = 3000;
// Hva et ord over eller foran et tall betyr. Rekkefølgen teller: «kjøpskurs» er kjøp, ikke kurs.
const LIM_ETIKETT = [
  ["kjop", /kjøpsverdi|inngangsverdi|anskaffelse|kostpris|innskutt|investert|kjøpt for|snittkurs|kjøpskurs|kjøpspris|snittpris|\bgav\b/g],
  ["avk", /avkastning|endring|gevinst|urealisert|utvikling|hittil i år|siste år|i dag\b|\btap\b|\bresultat\b|\bgev\.?\/tap/g],
  ["antall", /antall|andeler|\bstk\b|\bmengde\b|\bbeholdning\b/g],
  ["andel", /fordeling|andel av|\bandel\b|\bvekt\b|\bprosentandel\b/g],
  ["verdi", /markedsverdi|nåverdi|dagens verdi|\bverdi\b/g],
  ["kurs", /siste kurs|\bkurs\b|\bpris\b|\bnav\b/g]
];
const LIM_SUM = /^(sum\b|totalt?\b|total ?verdi|samlet|til sammen|din portefølje|porteføljen din|(markeds)?verdi totalt|totalbeholdning|total markedsverdi|sum verdi)/i;
const LIM_KONT = /^(disponibelt|disponibel saldo|kontanter|kontantbeholdning|kontantsaldo|tilgjengelig for kjøp|kjøpekraft)/i;
// Vanlige bankkontoer og lån er ikke fond eller aksjer. Linjen og tallene under hoppes over.
const LIM_BANK = /^(brukskonto|sparekonto|lønnskonto|regningskonto|dagligkonto|høyrente\w*|bsu|boligsparing|felleskonto|kredittkort|boliglån|forbrukslån|billån|innskuddskonto|saldo|kontonummer|konto ?nr)\b|\b(brukskonto|sparekonto|lønnskonto|felleskonto|regningskonto)\b|(?<![a-zæøå])(?!aksjespar|investering|fond|verdipapir|depot|vps)[a-zæøå]+konto\b|\b\d{4}[. ]\d{2}[. ]\d{5}\b/i;
const limBanknavn = n => { const x = navnNorm(n); return !/indeks|fond|aksje|rente|global|obligasjon|kreditt/.test(x) && /^(dnb|nordea|sparebank 1( \w+)?|sparebanken \w+|handelsbanken|danske bank|sbanken|storebrand|klp|eika|nordnet|skandiabanken|bulder|landkreditt|sbanken)$/.test(x) || BANKER.some(b => navnNorm(b.n) === x); };
const LIM_FYLL = /^(fond|rentefond|aksjefond|indeksfond|kombinasjonsfond|pengemarkedsfond|obligasjonsfond|aksjer?|egenkapitalbevis|mine (fond|aksjer|investeringer)|investeringer|portefølje|oversikt|beholdning|sparing|spareavtaler?|kjøp|selg|bytt|kjøp selg|detaljer|vis (mer|alle|detaljer)|les mer|handle|meny|logg (inn|ut)|hjem|konto(er)?|aksjesparekonto|ask|fondskonto|ips|verdipapirkonto|nok|kr|navn|verdipapir|papir|produkt|type|norge|global|utland)$/i;
const LIM_STOY = /oppdatert|velkommen|logg (inn|ut)|innstillinger|kontakt oss|søk\b|hjelp\b|personvern|informasjonskapsler|cookies/i;
// Ord som kan stå i en overskrift uten å være et navn
const LIM_HODEORD = /\b(i|nok|kr|per|siste|dag|år|mnd|måneder|og|av|din|ditt|dine|totalt?|prosent|navn|verdipapir|verdipapirnavn|fond|fondsnavn|fondet|aksje|aksjer|aksjenavn|papir|papirnavn|produkt|produktnavn|instrument|investering|type|konto|beløp|dato|valuta|ticker|isin|marked|handel|sum|portefølje|porteføljen)\b|%|[()]/g;
const limErEtikett = n => limEtiketter(n).length > 0 && limBokst(LIM_ETIKETT.reduce((t, [, re]) => t.replace(re, " "), n.toLowerCase()).replace(LIM_HODEORD, " ")) < 3;
const LIM_ENHET = /^(kr|nok|sek|dkk|usd|eur|stk|andeler|andel|%|pp|i dag|\(|\)|[-+−–:|*•·]+)$/i;
// Tall slik norske banker skriver dem: 12 345,67  1.234,5  -1 234  +5,2 %
const LIM_TALL = /(^|[^0-9A-Za-zÆØÅæøå.,&])([-+−–]\s?)?(\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?|\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)(?![\d.,]*\d)(\s?(%|prosent|andeler|stk))?/g;
function limTall(s) {
  const ut = []; s = s.replace(/\b\d{1,2}\.\d{1,2}\.(\d{4}|\d{2})\b/g, " ").replace(/\b[A-Z]{2}[A-Z0-9]{9}\d\b/g, " ").replace(/\b\d{1,2}:\d{2}\b/g, " ");
  for (const m of s.matchAll(LIM_TALL)) {
    let t = m[3].replace(/[ \u00a0\u202f]/g, "");
    t = /\.\d{3}(\.|,|$)/.test(t) && !/^\d+\.\d{3}$/.test(t) || /^\d{1,3}(\.\d{3})+,/.test(t) ? t.replace(/\./g, "").replace(",", ".") : /^\d{1,3}\.\d{3}$/.test(t) ? t.replace(".", "") : t.replace(",", ".");
    const v = +t; if (!isFinite(v)) continue; const e = (m[5] || "").toLowerCase();
    ut.push({ v, tegn: !!m[2], neg: !!m[2] && m[2].trim() !== "+", pst: e === "%" || e === "prosent", tag: e === "andeler" || e === "stk" ? "antall" : "" });
  }
  return ut;
}
// Etikettene i en tekst, i den rekkefølgen de står
function limEtiketter(s) {
  const l = s.toLowerCase(), treff = [];
  for (const [tag, re] of LIM_ETIKETT) for (const m of l.matchAll(re)) treff.push([m.index, m.index + m[0].length, tag]);
  treff.sort((a, b) => a[0] - b[0] || b[1] - a[1]); const ut = []; let slutt = -1;
  for (const t of treff) if (t[0] >= slutt) { ut.push(t[2]); slutt = t[1]; }
  return ut;
}
const limBokst = s => (s.match(/[A-Za-zÆØÅæøåÄÖÜäöüÉé]/g) || []).length;
// Deler en celle i navn foran og tall bak. Tall inne i navnet («S&P 500», «Pensjon 2050») blir del av navnet.
function limCelle(c) {
  const ord = c.trim().split(/\s+/); let i = ord.length;
  while (i > 0) { const w = ord[i - 1]; if (i === 1 && /^(andeler|stk)$/i.test(w)) break; if (LIM_ENHET.test(w) || !limBokst(w) || /^[-+−–]?\d[\d.,]*%?$/.test(w)) i--; else break; }
  if (!/\d/.test(ord.slice(i).join(""))) i = ord.length;                  // «Avkastning %» er en overskrift, ikke et tall
  const hale = ord.slice(i).join(" ");
  return { navn: ord.slice(0, i).join(" ").replace(/[\s:|*•·-]+$/, "").trim(), tall: limTallValg(hale) };
}
function limLinje(linje) {
  const celler = linje.split(/\t| {2,}|\s\|\s/).map(x => x.trim()).filter(Boolean), navn = [], tall = [];
  for (const c of celler) { const d = limCelle(c); if (d.navn && limBokst(d.navn) >= 2) navn.push(d.navn); tall.push(...d.tall); }
  return { navn: navn.join(" ").replace(/\s+/g, " ").trim(), tall };
}
// Er dette et kjent fond eller en kjent aksje?
function limKjent(n, kode) {
  const nn = navnNorm(n); if (!nn) return null;
  const f = FOND_LISTE.find(x => navnNorm(x.navn) === nn) || FOND_LISTE.find(x => nn.startsWith(navnNorm(x.navn) + " "));
  if (f) return { id: f.id, fond: true, fondNavn: f.navn };
  for (const a of D.A.values()) if (a.t !== "aksje" && !a.syntetisk && navnNorm(a.navn) === nn) return { id: a.id, fond: true };
  const p = finnPapir(n, kode, ""); if (p.id && D.A.has(p.id)) return { id: p.id, fond: p.fond };
  return null;
}
function limFinn(navner, kode) {
  for (const n of navner) { const k = limKjent(n, kode); if (k) return Object.assign({ navn: n, gjett: false }, k); }
  if (navner.length > 1) { const k = limKjent(navner.join(" "), kode); if (k) return Object.assign({ navn: navner.join(" "), gjett: false }, k); }
  for (const n of navner) for (const t of n.match(/\b[A-Z][A-Z0-9]{1,5}\b/g) || []) { const a = D.A.get(t); if (a && a.t === "aksje" && !a.syntetisk && n.trim().split(/\s+/).length <= 2) return { navn: n, id: t, fond: false, gjett: false }; }
  for (const n of navner) { const p = finnPapir(n, kode, ""); if (p.fond) return { navn: n, id: p.id && D.A.has(p.id) ? p.id : "GLOBAL", fond: true, gjett: true }; }
  return { navn: navner[0], id: "ANNEN", fond: false, gjett: true };
}
// «40 278,50 11 140,00» kan være 40 278,50 og 11 140, eller 40, 278,50 og 11 140. Siden prøver måtene mellomrommene kan bety,
// og velger den som gir antall × kurs = verdi. Gir ingen det, brukes den vanlige (mellomrom som tusenskille).
function limTallValg(hale) {
  const t1 = limTall(hale), d = hale.split(/\s+/), kan = [];
  for (let i = 0; i + 1 < d.length; i++) if (/^[-+−–]?\d{1,3}$/.test(d[i]) && /^\d{3}([.,]\d+)?$/.test(d[i + 1])) kan.push(i);
  if (!kan.length || kan.length > 6 || limTrippel(t1)) return t1;
  const valg = []; for (let m = 0; m < 1 << kan.length; m++) valg.push(m);
  valg.sort((a, b) => pop(b) - pop(a)); function pop(m) { let n = 0; for (; m; m >>= 1) n += m & 1; return n; }
  for (const m of valg) { const skjot = new Set(kan.filter((_, j) => m >> j & 1)); const t = limTall(d.map((x, i) => x + (i + 1 < d.length ? (skjot.has(i) ? " " : "  ") : "")).join("")); if (limTrippel(t)) return t; }
  return t1;
}
const LIM_MAKSTALL = 40, LIM_LINJETEGN = 2000;   // et fond har aldri så mange tall, og en linje er aldri så lang: hindrer at en rar fil fryser siden
const limTrippel = tall => { const p = tall.filter(x => !x.pst && !x.tegn && x.v > 1).slice(0, LIM_MAKSTALL); return p.some(c => p.some(a => a !== c && p.some(b => b !== a && b !== c && Math.abs(a.v * b.v - c.v) <= 0.015 * c.v + 1))); };
// Hvilket tall er verdien i dag?
function limVerdi(tall) {
  const pos = tall.filter(x => !x.pst && !x.tegn && x.v >= 1 && x.v < 1e10);
  const tagget = pos.find(x => x.tag === "verdi"), antall = (pos.find(x => x.tag === "antall") || {}).v || 0;
  if (tagget) return { v: tagget.v, antall, usikker: false };
  // antall × kurs = verdi
  const faa = pos.slice(0, LIM_MAKSTALL);
  for (const c of faa) for (const a of faa) for (const b of faa) if (a !== b && a !== c && b !== c && c.tag !== "kjop" && Math.abs(a.v * b.v - c.v) <= 0.015 * c.v + 1) {
    if (a.v === 1 || b.v === 1) continue; return { v: c.v, antall: a.tag === "antall" ? a.v : b.tag === "antall" ? b.v : 0, usikker: false };
  }
  const igjen = pos.filter(x => (!x.tag || x.tag === "verdi") && x.v >= 50);   // et lite tall alene (som i «SpareBank 1») er ikke en verdi
  if (!igjen.length) return null;
  const v = Math.max(...igjen.map(x => x.v)); return { v, antall, usikker: igjen.length > 1 };
}
function limLes(tekst, fil) {
  tekst = String(tekst || "").slice(0, LIM_MAKS).replace(/\r\n?/g, "\n");
  if (!tekst.trim()) return "Lim inn teksten fra nettbanken først.";
  const linjer = tekst.split("\n").slice(0, LIM_LINJER), poster = [], sum = [], kont = [], spare = []; let hoppet = false, hode = null, cur = null, etikett = "";
  const leggTil = (liste, tall, tag) => { for (const t of tall) { if (tag && !t.tag) t.tag = tag; liste.push(t); } };
  for (const raa of linjer) {
    const l = raa.slice(0, LIM_LINJETEGN).trim(); if (!l || /^(kontonummer:?|konto ?nr\.?:?)?\s*\d{4}[. ]?\d{2}[. ]?\d{5}$/i.test(l)) continue;   // et kontonummer er ikke penger
    const { navn, tall } = limLinje(l), et = navn && limErEtikett(navn) ? limEtiketter(navn) : [];
    if (navn && !et.length && (navn.split(/\s+/).length > 9 || LIM_STOY.test(navn))) continue;   // setninger, menyer og forklaringer
    if (navn && (LIM_BANK.test(navn) || limBanknavn(navn))) { if (/^saldo\b/i.test(navn) && cur && cur.bank) { cur.tall.push(...tall); continue; } cur = { spes: true, tall: [] }; etikett = ""; const erKonto = LIM_BANK.test(navn) && !/^(saldo|konto)/i.test(navn); cur.bank = erKonto; if (!/\b(sparekonto|bufferkonto|høyrente\w*)\b/i.test(navn)) { if (erKonto) hoppet = true; } else { cur.spare = true; spare.push(cur.tall); cur.tall.push(...limLinje(l.replace(/\b\d{4}[. ]?\d{2}[. ]?\d{5}\b/g, " ")).tall); } continue; }   // bankkonto eller banknavn: ikke et fond
    if (navn && cur && cur.bank && /^(disponibel|tilgjengelig)/i.test(navn)) { cur = { spes: true, tall: [] }; continue; }   // de samme pengene som saldoen på kontoen
    if (navn && (LIM_SUM.test(navn) || LIM_KONT.test(navn))) { const liste = LIM_SUM.test(navn) ? sum : kont; cur = null; if (tall.length) liste.push(tall); else { cur = { spes: true, tall: [] }; liste.push(cur.tall); } continue; }   // tallet kan stå på linjen under
    if (et.length && !limKjent(navn, "")) {
      if (!tall.length && et.length >= 2) { hode = et; continue; }        // overskriftene i en tabell
      if (cur) { if (tall.length) leggTil(cur.tall, tall, et[0]); else etikett = et[0]; }
      continue;
    }
    if (navn && LIM_FYLL.test(navn)) continue;   // overskrifter som «Fond» eller «Aksjesparekonto 2»: tallene der hører ikke til fondet over
    if (navn && /^[A-Z][A-Z0-9]{1,5}(\.OL)?$/.test(navn) && cur && !cur.spes && !cur.tall.length) { cur.kode = navn; continue; }   // tickeren på egen linje
    if (navn && limBokst(navn) >= 3) {
      if (cur && !cur.spes && !cur.tall.length) { if (limKjent(navn, "") && !cur.navner.some(n => limKjent(n, cur.kode))) cur.navner = [navn]; else cur.navner.push(navn); }   // navnet går over flere linjer
      else { cur = { navner: [navn], kode: "", tall: [] }; poster.push(cur); }
      etikett = ""; leggTil(cur.tall, tall, ""); cur.paLinja = tall.length; continue;
    }
    if (tall.length && cur) { leggTil(cur.tall, tall, etikett); etikett = ""; }
  }
  // Står tallene i samme rekkefølge som overskriftene, får de navn derfra
  if (hode) for (const p of poster) if (p.tall.length === hode.length && p.tall.every(t => !t.tag)) p.tall.forEach((t, i) => { t.tag = hode[i]; });
  const rader = [], sett = new Map(); let dobbelt = 0;
  for (const p of poster) {
    const v = limVerdi(p.tall); if (!v) continue;
    const f = limFinn(p.navner, p.kode), key = navnNorm(f.navn) + "|" + Math.round(v.v);
    // Står det antall ved en aksje siden kjenner, skal antall × siste kurs ligne på beløpet
    const a = D.A.get(f.id); if (!v.usikker && v.antall > 0 && a && a.t === "aksje" && !a.syntetisk) { const k = D.Nd ? M.priceDay(D, f.id, D.Nd - 1) : M.priceWeek(D, f.id, D.N - 1); if (k > 0) { const q = v.antall * k / v.v; if (q < 0.6 || q > 1.6) v.usikker = true; } }
    if (sett.has(key)) { dobbelt++; continue; } sett.set(key, 1);
    rader.push(impVerdi({ key: "lim" + rader.length, navn: f.navn.slice(0, 80), antall: v.antall, id: f.id, fond: f.fond, gjett: f.gjett, fondNavn: f.fondNavn, filKr: v.v, med: true, lim: true, usikker: v.usikker }));
  }
  const kontKr = kont.reduce((a, t) => { const v = limVerdi(t); return a + (v ? v.v : 0); }, 0);
  const spareKr = spare.reduce((a, t) => { const v = limVerdi(t); return a + (v ? v.v : 0); }, 0);
  if (!rader.length && spareKr > 0) return "Fant bare en sparekonto, og ingen fond eller aksjer med beløp. Velg «Skriv inn selv» for å legge inn sparekontoen.";
  if (!rader.length) return "Fant ingen fond eller aksjer med beløp i teksten. Sjekk at du kopierte siden som viser navn og verdi på fondene og aksjene. Du kan også legge dem inn steg for steg.";
  const obs = [], total = sum.map(t => limVerdi(t)).filter(Boolean).map(x => x.v), funnet = rader.reduce((a, x) => a + x.kr, 0);
  if (total.length) {
    const naer = total.some(t => Math.abs(t - funnet) <= Math.max(2, 0.005 * t) || [kontKr, spareKr, kontKr + spareKr].some(x => Math.abs(t - funnet - x) <= Math.max(2, 0.005 * t)));
    const iT = fil ? "i filen" : "i teksten"; obs.push(naer ? "Summen " + iT + " stemmer med det siden fant." : (fil ? "I filen" : "I teksten") + " står det en sum på " + kr(Math.max(...total)) + ", men siden fant " + kr(funnet + kontKr + spareKr) + ". Sjekk at alle fondene og aksjene er med, og at beløpene er verdien i dag.");
  }
  if (hoppet) obs.push("Brukskonto, BSU og andre bankkontoer er ikke tatt med. Skal noe av det regnes som sparing, legg det til under «På sparekonto» etterpå.");
  if (dobbelt) obs.push((dobbelt === 1 ? "Én linje" : NF0.format(dobbelt) + " linjer") + " sto to ganger med samme navn og beløp og er bare telt én gang.");
  rader.sort((a, b) => b.kr - a.kr);
  return { lim: true, forlop: null, rader, kont: Math.round(kontKr), spare: Math.round(spareKr), medSpare: !(H.cash > 0), medKont: true, kort: false, siste: null, kontRa: kontKr, strom: null, dobbelt: 0, utenKonto: false, toLister: false, limObs: obs };
}
function limStart() {
  const r = limLes($("#lim-tekst").value), e = $("#lim-err");
  if (typeof r === "string") { if (imp && imp.lim) impLukk(); e.textContent = r; e.hidden = false; return; }   // gammelt resultat skal ikke stå igjen
  e.textContent = ""; e.hidden = true; impNr++; impFiler = []; impFeil(""); imp = r; renderImp();
  $("#imp-t").focus({ preventScroll: true }); $("#imp").scrollIntoView({ block: "start" });
}
function impBruk() {
  const m = new Map(), fn = new Map(); for (const x of imp.rader) if (x.med && D.A.has(x.id) && x.kr > 0) { m.set(x.id, (m.get(x.id) || 0) + x.kr); if (x.fondNavn) fn.set(x.id, (fn.get(x.id) || []).concat(x.fondNavn)); }
  if (imp.lim) $("#lim-tekst").value = "";
  const mnd = H.mnd, risiko = H.risiko, spare = imp.spare > 0 && imp.medSpare ? imp.spare : H.cash, kilde = H.kilde, mKr = H.maalKr, mAr = H.maalAr, kjp = H.kjop; H = copy(EMPTY_HOLD); H.kjop = kjp; H.mnd = mnd; H.risiko = risiko; H.cash = spare; H.kilde = kilde; H.maalKr = mKr; H.maalAr = mAr; H.rows = [...m].map(([id, v]) => fondNavn({ id, kr: v }, { fond: fn.get(id) })); H.kont = imp.medKont ? Math.max(0, imp.kont) : 0;
  res = lagRes(imp); $("#h-res-v").value = ""; hfilmStart = true;
  impLukk(); impFeil(""); leggFerdig(); renderHoldInputs(); schedule(); tilResultat();   // etter at tittelen er oppdatert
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
  for (const k of M.KRISER) { const t = Math.max(0, M.weekIndex(D, k.fra) - 2); h += '<option value="' + D.uker[t] + '"' + (L.startSel === D.uker[t] ? " selected" : "") + ">" + esc(k.navn) + " (" + esc(mndNo(D.uker[t])) + ")</option>"; }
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
// Hvor mye nye penger som trengs for å nå målet når ingenting flyttes fra sparekontoen. null: det går ikke på den måten.
// Hvor mange måneder det tar å nå risikotallet med «Bare fond»: siden kjøper måned for måned etter samme regler som kjøpslisten,
// uten at verdiene endrer seg. tak: måneden da ingen aksje lenger er over taket. Infinity: mer enn ti år.
function maanedSim(mal, rowsIn, cash, total, c, maks = 120, hele = false, flytt = 0) {
  let kjopt = 0, bilde = null; const rund = hele && mal.kurv && mal.ny < mal.naa.k, kurs = id => { const p = D.A.get(id); return p.t === "aksje" && p.d && D.Nd ? p.d[D.Nd - 1] : 0; };
  const kunFond = bareFond(mal), v = new Map(rowsIn), ned = mal.ny < mal.naa.k, samme = mal.ny === mal.naa.k; for (const id of mal.tgt.keys()) if (id !== "_KONTO" && !v.has(id)) v.set(id, 0);
  const aksjer = [...v.keys()].filter(id => D.A.get(id).t === "aksje"); let kt = cash, T = total, risk = samme ? 0 : Infinity, tak = Infinity;
  const mott = mottaker(mal);
  const ta = () => { let fond = 0, aks = 0; for (const [id, x] of v) { const d = x - (rowsIn.get(id) || 0); if (D.A.get(id).t === "aksje") aks += d; else fond += d; } return { konto: kt - cash + flytt, fond, aksjer: aks }; };
  // Flyttes noe fra sparekontoen først, fordeles det som listen gjør: til det som mangler mest
  if (flytt > 0) { const ids = mal.opp ? [mal.fid] : [...mal.w.keys()], w = id => mal.opp ? 1 : mal.w.get(id), md = ids.map(id => Math.max(0, (mal.tgt.get(id) || 0) * T - (v.get(id) || 0))), s = md.reduce((x, y) => x + y, 0); ids.forEach((id, i) => v.set(id, (v.get(id) || 0) + (s > flytt ? flytt * md[i] / s : md[i] + (flytt - s) * w(id)))); kt -= flytt; }
  for (let m = 1; m <= maks && (risk === Infinity || tak === Infinity && !mal.kurv); m++) {
    T += c; let rest = c; const b = Math.min(rest, Math.max(0, Math.min(BUFFER, mal.tgt.get("_KONTO") || 0) * T - kt)); kt += b; rest -= b;
    if (mott) { if (mott === "_KONTO") kt += rest; else v.set(mott, (v.get(mott) || 0) + rest); rest = 0; }
    const mangler = [["_KONTO", mott ? 0 : Math.max(0, (mal.tgt.get("_KONTO") || 0) * T - kt)], ...[...v].map(([id, x]) => [id, mott || mal.kurv && !mal.w.has(id) || aksjer.includes(id) && (kunFond || x / T > AKSJE_MAKS) ? 0 : Math.max(0, (mal.tgt.get(id) || 0) * T - x)])], sd = mangler.reduce((s, x) => s + x[1], 0),
      gir = id => id === "_KONTO" || !(mal.opp && id !== mal.fid || mal.kurv && !mal.w.has(id) || aksjer.includes(id) && (kunFond || v.get(id) / (T - c) > AKSJE_MAKS)), gs = mangler.reduce((s, [id]) => s + (gir(id) ? mal.tgt.get(id) || 0 : 0), 0) || 1;
    let over = 0; for (const [id, d] of mangler) { let x = sd > rest ? rest * d / sd : d + (rest - sd) * (gir(id) ? mal.tgt.get(id) || 0 : 0) / gs; const p = rund && id !== "_KONTO" ? kurs(id) : 0; if (p > 0) { const h = Math.floor(x / p) * p; over += x - h; x = h; kjopt += h; } if (id === "_KONTO") kt += x; else v.set(id, v.get(id) + x); }
    if (over > 0) { const r = ned ? mal.tgt.get("RENTE") || 0 : 0, k = mal.tgt.get("_KONTO") || 0, f = ned ? (v.has("RENTE") ? "RENTE" : null) : mal.fond, del = !f ? 0 : ned ? r / Math.max(r + k, 1e-9) : 1; if (f) v.set(f, (v.get(f) || 0) + over * del); kt += over * (1 - del); }
    if (tak === Infinity && aksjer.every(id => v.get(id) / T <= AKSJE_MAKS)) tak = m;
    if (risk === Infinity) { const p = omRt(v, kt); if (ned ? p.k <= mal.ny : p.k >= mal.ny && (!mal.kurv || p.k > mal.ny || p.vol >= M.RISIKO_GRENSER[mal.ny - 2] * 1.005)) { risk = m; bilde = ta(); } /* litt margin: hele aksjer treffer ikke helt */ }
  }
  return { risk, tak, kjopt, bilde: bilde || ta(), v, kt };
}
// Spiller planen slik den blir brukt: kjøp en måned, velg på nytt ut fra det du da eier, og kjøp igjen. Aksjevalget blir ofte bedre underveis.
let spillMinne = { n: "", r: null };
function spillPlan(mal, rowsIn, cash, total, c, flytt = 0) {
  const n = JSON.stringify([kjopType(), mal.ny, mal.naa.k, [...rowsIn], cash, total, c, flytt, S.cap]); if (spillMinne.n === n) return spillMinne.r;
  let v = new Map(rowsIn), kt = cash, T = total, m = 0, best = Infinity, bilde = null, cur = mal;
  const ta = (v2, kt2) => { let fond = 0, aks = 0; for (const [id, x] of v2) { const d = x - (rowsIn.get(id) || 0); if (D.A.get(id).t === "aksje") aks += d; else fond += d; } return { konto: kt2 - cash + flytt, fond, aksjer: aks }; };
  const naaDer = p => mal.ny < mal.naa.k ? p.k <= mal.ny : p.k >= mal.ny, velg = () => { const r = new Map([...v].filter(([, x]) => x >= 1)), ids = [...r.keys()], am = [...r.values()], p = omRt(r, kt); if (naaDer(p)) return null; const x = smaaBelop(holdMaal(ids, am, kt, T, p), ids, am, kt, T, p); return x && x.tgt && !x.hold ? x : undefined; };
  if (flytt > 0) { const s = maanedSim(mal, v, kt, T, 0, 1, true, flytt); v = s.v; kt = s.kt; cur = velg(); if (cur === null) { const r = { mnd: 0, bilde: ta(v, kt) }; spillMinne = { n, r }; return r; } }
  for (let i = 0; i < SPILL_MND && cur; i++) {
    const hel = maanedSim(cur, v, kt, T, c, 120, true); if (m + hel.risk < best) { best = m + hel.risk; bilde = ta(hel.v, hel.kt); }
    const s = maanedSim(cur, v, kt, T, c, 1, true); v = s.v; kt = s.kt; T += c; m++; if (m >= best) break;
    const neste = velg(); if (neste === null) { if (m < best) { best = m; bilde = ta(v, kt); } break; } if (neste === undefined) break; cur = neste;
  }
  const r = { mnd: best, bilde }; spillMinne = { n, r }; return r;
}
const SPILL_MND = 24;
// «Bare fond» har én fast mottaker for nye penger, så planen er den samme hver måned: opp til fondet, ned til sparekontoen
const mottaker = mal => mal.opp ? mal.fid : bareFond(mal) && !mal.hold && mal.ny < mal.naa.k ? "_KONTO" : null;
const bareFond = mal => (kjopType() === "fond" || mal.kunKonto) && !mal.kurv && !mal.opp;
const kurvVei = (r, ids, amounts, cash, total) => { const n = kurvNye(r, new Map(ids.map((id, i) => [id, amounts[i]])), cash, total); 
  // Listen fyller det som mangler mest først, og det går ofte fortere enn å dele likt. Det raskeste av de to teller.
  const c = total / 20, s = c > 0 ? maanedSim(r, new Map(ids.map((id, i) => [id, amounts[i]])), cash, total, c, 60).risk * c : Infinity;
  return Math.min(n == null ? Infinity : n, s); };
function kurvNye(mal, rowsIn, cash, total) {
  if (mal.F < 100) return Math.round((mal.X + mal.Xc) / 100) * 100;
  if (mal.nyePenger !== undefined) return mal.nyePenger;
  const ids = [...rowsIn.keys()], am = ids.map(id => rowsIn.get(id)), P = X => kurvPort(X, mal.w, false, ids, am, cash, total), nok = p => p.k >= mal.k;
  let lo = 0, hi = null; for (let x = Math.max(mal.X, 100); x <= 12 * total; x *= 1.3) { if (nok(P(x))) { hi = x; break; } lo = x; }
  if (hi == null) return (mal.nyePenger = null);
  for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (nok(P(m))) hi = m; else lo = m; }
  const p = P(hi); return (mal.nyePenger = Math.round(p.N / 100) * 100);
}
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
  // Holder du risikoen du har, men mangler buffer, har målet bufferen med, slik kortet over sier
  const k0 = mal.tgt.get("_KONTO") || 0, hev = mal.hold && k0 < BUFFER - 1e-9;
  const tgt = hev ? new Map([...mal.tgt].map(([id, w]) => [id, id === "_KONTO" ? BUFFER : w * (1 - BUFFER) / (1 - k0)])) : mal.tgt;
  const malet = "målet", ledig = Math.max(0, cash - (tgt.get("_KONTO") || 0) * total), cBruk = fraKonto ? Math.min(c, ledig) : c;
  if (fraKonto && ledig < 1) { el.innerHTML = '<p class="empty">' + (cash < BUFFER * total - 1 ? "Sparekontoen er under " + pct(BUFFER) + " av pengene, så den bør stå som buffer. Velg «Nye penger»." : (tgt.get("_KONTO") || 0) * total > cash + 1 ? "Målet ditt har mer på sparekonto enn i dag. " + (mal.ny >= mal.naa.k ? "Velg «Nye penger»." : "For å senke risikoen setter du nye penger på sparekontoen, så velg «Nye penger». Å flytte fra sparekontoen ville gjort risikoen høyere.") : "Sparekontoen er allerede der målet sier, så det er ingenting å flytte. Velg «Nye penger».") + "</p>"; return null; }
  const have = new Map([["_KONTO", cash]]); for (const [id, v] of rowsIn) have.set(id, v);
  const T = fraKonto ? total : total + c, keys = [...new Set([...tgt.keys(), ...have.keys()])];
  // Aksjer som allerede er over taket, får ingenting (som teksten over sier)
  const stopp = keys.filter(k => k !== "_KONTO" && D.A.get(k).t === "aksje" && T > 0 && (have.get(k) || 0) / T > AKSJE_MAKS);
  // Flytter du fra sparekontoen, er det ingen vits i å «sette på sparekonto»
  // «Bare fond» kjøper aldri aksjer. Eier du ingen fond, brukes et globalt indeksfond (men ikke når risikoen skal ned).
  const kunFond = bareFond(mal), ned = mal.ny < mal.naa.k, reserve = kunFond && !ned && !keys.some(k => k !== "_KONTO" && D.A.get(k).t !== "aksje" && (tgt.get(k) || 0) > 1e-6);
  if (reserve && !keys.includes("GLOBAL")) keys.push("GLOBAL");
  // Skal risikoen opp, går nye penger bare til det siden har valgt (og sparekontoen), ikke til det du har fra før
  const iKurv = k => k === "_KONTO" || mal.w.has(k), ute = k => stopp.includes(k) || (fraKonto && k === "_KONTO") || (mal.kurv && !iKurv(k)) || (mal.opp && k !== "_KONTO" && k !== mal.fid) || (kunFond && k !== "_KONTO" && D.A.get(k).t === "aksje");
  // Står det under bufferen på sparekonto, går nye penger dit først
  const forst = fraKonto ? 0 : Math.min(cBruk, Math.max(0, (mal.hold ? BUFFER : Math.min(BUFFER, tgt.get("_KONTO") || 0)) * T - cash)), cRest = cBruk - forst;
  const haveB = k => (have.get(k) || 0) + (k === "_KONTO" ? forst : 0);
  const def = keys.map(k => ute(k) ? 0 : Math.max(0, (tgt.get(k) || 0) * T - haveB(k)));
  const sd = def.reduce((a, b) => a + b, 0), restW = keys.map(k => reserve && k === "GLOBAL" ? 1 - (tgt.get("_KONTO") || 0) : ute(k) ? 0 : (tgt.get(k) || 0)); if (!fraKonto && !restW.some(x => x > 0)) restW[keys.indexOf("_KONTO")] = 1;   // bare aksjer over taket: pengene går til sparekontoen
  const sw = restW.reduce((a, b) => a + b, 0) || 1;
  const buy = sd <= cRest ? keys.map((k, i) => def[i] + (cRest - sd) * restW[i] / sw) : def.map(d => sd > 0 ? cRest * d / sd : 0);
  if (forst > 0) buy[keys.indexOf("_KONTO")] += forst;
  // Hele beløpet (utover bufferen) går til den faste mottakeren, så lenge det ikke gir mer endring enn du ba om
  const mott = fraKonto ? null : mottaker(mal); let ett = false;
  if (mott) { const m = new Map(rowsIn), kt = cash + (mott === "_KONTO" ? cBruk : forst); if (mott !== "_KONTO") m.set(mott, (m.get(mott) || 0) + cRest); const k = omRt(m, kt).k;
    if (mal.opp ? k <= mal.ny : k >= mal.ny) { ett = true; keys.forEach((id, i) => { buy[i] = (id === "_KONTO" ? forst : 0) + (id === mott ? cRest : 0); }); } }
  const have0 = new Map(have); if (fraKonto) have.set("_KONTO", cash - cBruk);
  // Aksjer kjøpes i hele aksjer: beløp under én aksje flyttes til fond (eller sparekonto) i stedet
  const pxOf = k => { const a = k === "_KONTO" ? null : D.A.get(k); return a && a.t === "aksje" && a.d && D.Nd ? a.d[D.Nd - 1] : 0; };
  let pool = 0, moved = [];
  let brokRest = 0;
  keys.forEach((k, i) => { const px = pxOf(k); if (!(px > 0 && buy[i] >= 1)) return; if (buy[i] < px) { pool += buy[i]; moved.push(k); buy[i] = 0; return; }
    const hel = Math.floor(buy[i] / px) * px, r = buy[i] - hel; if (r > 0) { pool += r; brokRest += r; buy[i] = hel; } });
  // Ved lavere risiko går det som blir til overs til det trygge (sparekonto og rentefond), ikke til aksjefond
  const tilTrygt = !!(mal && mal.naa && mal.ny < mal.naa.k);
  // «Bare aksjer»: rekker ikke beløpet til alle, kjøpes hele aksjer i dem som mangler mest. Bare det som ikke rekker til én aksje, blir til overs.
  let ikkeAlle = false; const bareAksjer = !!(mal.kurv && !mal.fond && !tilTrygt);
  const samle = bareAksjer || !!(mal.kurv && mal.fond && !tilTrygt);   // aksjedelen samles til hele aksjer
  if (samle && pool > 0) {
    for (let n = 0; n < 500; n++) {
      let best = -1, bm = -Infinity; keys.forEach((k, i) => { const px = pxOf(k); if (!(px > 0) || ute(k) || px > pool + 1e-9 || ((have.get(k) || 0) + buy[i] + px) / T > AKSJE_MAKS) return; const m = (tgt.get(k) || 0) * T - (have.get(k) || 0) - buy[i]; if (m > bm) { bm = m; best = i; } });
      if (best < 0) break; const px = pxOf(keys[best]); buy[best] += px; pool -= px;
    }
    // Holder ikke kjøpene helt til målet, brukes litt av det som skulle på sparekontoen (utover bufferen) til en aksje til
    if (bareAksjer && !fraKonto) { const ik = keys.indexOf("_KONTO"), risk = () => { const m = new Map(); keys.forEach((k, i) => { const v = (have.get(k) || 0) + buy[i]; if (k !== "_KONTO" && v > 0) m.set(k, v); }); return omRt(m, cash + buy[ik] + pool).k; };
      for (let n = 0; n < 60 && buy[ik] + pool > forst && risk() < mal.ny; n++) {
        let best = -1, bm = Infinity; keys.forEach((k, i) => { const px = pxOf(k); if (!(px > 0) || ute(k) || px > buy[ik] - forst + pool || ((have.get(k) || 0) + buy[i] + px) / T > AKSJE_MAKS) return; const v = (have.get(k) || 0) + buy[i]; if (v < bm) { bm = v; best = i; } });
        if (best < 0) break; const px = pxOf(keys[best]); buy[best] += px; const p = Math.min(pool, px); pool -= p; buy[ik] -= px - p;
      } }
    ikkeAlle = mal.aksjer.some(id => !ute(id) && !(buy[keys.indexOf(id)] >= 1)); moved = []; brokRest = pool;
  }
  // Flytter du fra sparekontoen til bare aksjer, blir resten stående der i stedet for å flyttes fram og tilbake
  let tatt = cBruk; const igjen = fraKonto && pool > 0 && (bareAksjer || !keys.some(k => k !== "_KONTO" && ["fond", "rente"].includes(D.A.get(k).t) && (tgt.get(k) || 0) > 0 && !ute(k)));
  if (igjen) { tatt = cBruk - pool; have.set("_KONTO", cash - tatt); }
  if (pool > 0 && !igjen) {
    let to = bareAksjer ? keys.map(k => k === "_KONTO" ? 1 : 0) : !tilTrygt && mal && mal.kurv && mal.fond && keys.includes(mal.fond) ? keys.map(k => k === mal.fond ? 1 : 0) : tilTrygt ? keys.map(k => k === "_KONTO" ? Math.max(tgt.get(k) || 0, 1e-6) : D.A.get(k).t === "rente" ? (tgt.get(k) || 0) : 0) : keys.map((k, i) => (k !== "_KONTO" && ["fond", "rente"].includes(D.A.get(k).t) ? (tgt.get(k) || 0) : 0));
    if (!to.some(x => x > 0)) to = keys.map(k => (k === "_KONTO" ? 1 : 0));
    const st = to.reduce((a, b) => a + b, 0); keys.forEach((k, i) => { buy[i] += pool * to[i] / st; });
  }
  // Fond- og sparekontorader på noen få kroner er bare støy. Aksjerader rør vi ikke: én billig aksje kan koste under 50 kr.
  { let stor = -1; keys.forEach((k, i) => { const a = k === "_KONTO" ? null : D.A.get(k); if (!(a && a.t === "aksje") && buy[i] > 0 && (stor < 0 || buy[i] > buy[stor])) stor = i; }); if (stor >= 0) keys.forEach((k, i) => { const a = k === "_KONTO" ? null : D.A.get(k); if (i !== stor && buy[i] > 0 && buy[i] < 50 && !(a && a.t === "aksje")) { buy[stor] += buy[i]; buy[i] = 0; } }); }
  // Flytter du fra sparekontoen, vises bare det som faktisk går ut derfra
  { const ik = keys.indexOf("_KONTO"); if (fraKonto && ik >= 0 && buy[ik] > 0) { tatt -= buy[ik]; buy[ik] = 0; have.set("_KONTO", cash - tatt); } }
  const off = (val, tot) => tot > 0 ? keys.reduce((s, k, i) => s + Math.abs(val(k, i) / tot - (tgt.get(k) || 0)), 0) / 2 : 1;
  const before = off(k => have0.get(k) || 0, total), after = off((k, i) => (have.get(k) || 0) + buy[i], T);
  // Hvor lenge det tar med bare nye penger, uten at verdiene endrer seg
  let mndIgjen = 0;
  let mndF = 0; if (!fraKonto && (mal.kurv || mal.opp) && mal.F >= 100 && mal.N >= 100) mndF = maanedSim(mal, rowsIn, cash, total, c, 120, true, mal.F).risk;
  let mndTak = 0; if (!fraKonto && !mal.kurv && !mal.hold) { const s = maanedSim(mal, rowsIn, cash, total, c); mndTak = mal.kapp && mal.kapp.length ? s.tak : 0; mndIgjen = mal.ny === mal.naa.k ? mndTak : s.risk; }
  const fraSp = !!(mal.kurv || mal.opp) && mal.F >= 100;
  if (!fraKonto && mal.kurv) { const n = kurvNye(mal, rowsIn, cash, total); const likt = n == null ? Infinity : Math.ceil(n / c - 1e-9), spilt = maanedSim(mal, rowsIn, cash, total, c, 120, true).risk;
    mndIgjen = mal.ny < mal.naa.k && spilt < Infinity ? spilt : Math.min(spilt, Math.ceil((mal.fond ? 1.1 : 1) * likt)); }   // listen spilt måned for måned treffer best, men er for treg når aksjer når taket og siden velger nye underveis
  // Planen spilt med nytt valg hver måned er det nærmeste vi kommer det som faktisk skjer
  let spP = null, spF = null;
  if (!fraKonto && mal.kurv) { spP = spillPlan(mal, rowsIn, cash, total, c); if (isFinite(spP.mnd) && spP.mnd > 0) mndIgjen = spP.mnd > SPILL_MND ? Math.min(spP.mnd, mndIgjen) : spP.mnd;
    if (mal.F >= 100 && mal.N >= 100) { spF = spillPlan(mal, rowsIn, cash, total, c, mal.F); if (isFinite(spF.mnd)) mndF = Math.max(1, spF.mnd > SPILL_MND && mndF > 0 ? Math.min(spF.mnd, mndF) : spF.mnd); } }
  // Risikotallet etter kjøpene i listen, så siden ikke sier «i mål» for tidlig
  const etter = (() => { if (mal.hold) return 0; const m = new Map(); keys.forEach((k, i) => { const v = (have.get(k) || 0) + buy[i]; if (k !== "_KONTO" && v > 0) m.set(k, v); }); return omRt(m, (have.get("_KONTO") || 0) + Math.max(0, buy[keys.indexOf("_KONTO")])).k; })();
  // Beløpene i kortet følger listen måned for måned, så beløp og tid alltid passer sammen
  if (!fraKonto && (mal.kurv || mal.opp) && mal.N >= 100) {
    const med = mal.F >= 100, naa1 = etter === mal.ny && mal.ny !== mal.naa.k, md = naa1 ? 1 : med && mndF > 0 && isFinite(mndF) && mndF <= mndIgjen ? mndF : mndIgjen;
    if (md > 0 && md <= 120 && !(mal.N <= c * md * 1.02 && mal.N > c * (md - 1)) || naa1 && med) {
      const F = med && !naa1 && md === mndF ? mal.F : 0;
      const s = naa1 ? keys.reduce((o, k, i) => { const x = Math.max(0, buy[i]); if (k === "_KONTO") o.konto += x; else if (D.A.get(k).t === "aksje") o.aksjer += x; else o.fond += x; return o; }, { konto: 0, fond: 0, aksjer: 0 }) : F && spF && spF.mnd === md && spF.bilde ? spF.bilde : !F && spP && spP.mnd === md && spP.bilde ? spP.bilde : maanedSim(mal, rowsIn, cash, total, c, md, true, F).bilde;
      Object.assign(mal, { X: s.fond + s.aksjer, Xc: Math.max(0, s.konto), F, N: c * md, Tmal: total + c * md, planFond: s.fond, bareKonto: s.fond + s.aksjer < 100, plan: true });
    }
  }
  const name = k => k === "_KONTO" ? "Sparekonto" : nm(k);
  const order = keys.map((k, i) => i).filter(i => buy[i] >= 1).sort((x, y) => forst > 0 && keys[x] === "_KONTO" ? -1 : forst > 0 && keys[y] === "_KONTO" ? 1 : buy[y] - buy[x]);
  const ingenFond = rowsIn.size === 0, fondTekst = kunFond && !mal.kunKonto && [...rowsIn.keys()].some(id => D.A.get(id).t === "aksje") ? "Du har valgt «Bare fond», så nye penger går til fond og sparekonto, ikke til aksjer. " : "";
  const kontoKjop = !fraKonto && buy[keys.indexOf("_KONTO")] >= 1;
  let h = '<p class="hero-sub">' + (mal.hold ? "Målet er å holde risiko " + mal.ny + ": nye penger fordeles omtrent som det du har i dag" + ". " + fondTekst + (forst > 0 ? "Sparekontoen fylles opp til " + pct(BUFFER) + " først. " : "") + (stopp.length ? "Aksjer som er over " + pct(AKSJE_MAKS) + " av pengene, får ikke mer. " : "") : mal.kurv ? "Målet er risiko " + mal.ny + ": alt du eier står som før, og nye penger går til " + (mal.fond ? esc(nm(mal.fond)) + " og " : "") + "aksjene siden har valgt" + (kontoKjop ? ", og til sparekontoen" : "") + ". " : mal.opp && !ingenFond ? "Målet er risiko " + mal.ny + ": alt du eier står som før, og nye penger går til " + esc(nm(mal.fid)) + (kontoKjop ? " og sparekontoen" : "") + " til fondet er rundt " + pct(mal.tgt.get(mal.fid) || 0) + " av pengene. " : ingenFond ? "Målet er risiko " + mal.ny + ". Du eier ingen fond ennå, så siden regner med et globalt indeksfond som eksempel" + (kontoKjop ? ", og resten på sparekonto" : "") + ". Vil du velge fond selv, bruk <a href=\"#plan\">Lag en plan</a>. "
      : "Målet er risiko " + mal.ny + (mal.ny !== mal.k ? " (du valgte " + mal.k + ", men taket på enkeltaksjer senker det)" : "") + " med det du eier: " + (mal.kapp && mal.kapp.length ? "samme fond og aksjer, men " + esc(mal.kapp.map(nm).join(" og ")) + " får høyst " + pct(AKSJE_MAKS) + " og resten går til globalt indeksfond," : "samme fond og aksjer i samme forhold,") + " og minst " + pct(BUFFER) + " på sparekonto. " + (ett ? (mal.kunKonto ? "Beløpet er for lite til å kjøpe aksjer i alle selskapene. " : "") + "Risikoen skal ned, så nye penger går til sparekontoen. " : fondTekst)) +
    (fraKonto ? "Pengene tas fra sparekontoen, så totalen er den samme. " : "") + (ett ? "" : "Du kjøper bare det som ligger under " + malet + ". ") + "Siden foreslår ikke salg, så du betaler ingen skatt på gevinst nå.</p><div class=\"buy-list\">" +
    (fraKonto ? '<div class="buy-row"><span>Ta fra sparekontoen</span><b>' + kr(Math.round(tatt / 10) * 10) + "</b>" + (cBruk < c ? "<small>Mer enn dette vil ta sparekontoen under målet.</small>" : "") + "</div>" : "");
  const sumB = buy.reduce((x, y) => x + Math.max(0, y), 0), rund = sumB > 0 ? fordelKr(Math.round(sumB / 10), buy.map(b => Math.max(0, b) / sumB)).map(x => x * 10) : buy.map(() => 0);
  { const andre = order.filter(i => { const a = keys[i] === "_KONTO" ? null : D.A.get(keys[i]); return !(a && a.t === "aksje") && rund[i] > 0; }), stor = andre.length ? andre.reduce((x, y) => rund[y] > rund[x] ? y : x) : -1;
    if (stor >= 0) for (const i of order) { const a = keys[i] === "_KONTO" ? null : D.A.get(keys[i]); if (a && a.t === "aksje" && buy[i] > 0) { const d = Math.round(buy[i]) - rund[i]; if (rund[stor] - d >= 0) { rund[i] += d; rund[stor] -= d; } } } }   // aksjer i hele aksjer: vis hva de faktisk koster
  for (const i of order) {
    if (!(rund[i] > 0) || rund[i] < 10 && c >= 100 && !(keys[i] !== "_KONTO" && D.A.get(keys[i]).t === "aksje")) continue;   // noen kroner til overs vises ikke som et kjøp
    const k = keys[i], amt = rund[i], a = k === "_KONTO" ? null : D.A.get(k);
    let sub = "";
    if (a && a.t === "aksje" && a.d && D.Nd) { const px = a.d[D.Nd - 1]; if (px > 0) { const n = Math.floor(buy[i] / px); const hele = Math.max(1, Math.round(buy[i] / px)); sub = hele + " aksje" + (hele > 1 ? "r" : "") + " à ca. " + (px < 20 ? NF2.format(px) + " kr" : kr(px)) + " (siste kurs " + dateNo(D.dager[D.Nd - 1]) + ")"; } }
    else if (k === "_KONTO") sub = "Den trygge delen av " + malet;
    else if (a) sub = (a.t === "rente" ? "Rentefond" : "Indeksfond") + ". Fond kan kjøpes for små beløp.";
    h += '<div class="buy-row"><span>' + (k === "_KONTO" ? "Sett på " : "Kjøp ") + esc(name(k).toLowerCase() === "sparekonto" ? "sparekonto" : name(k)) + "</span><b>" + kr(amt) + "</b>" + (sub ? "<small>" + esc(sub) + "</small>" : "") + "</div>";
  }
  h += "</div>";
  const nFond = keys.filter(k => k !== "_KONTO" && ["fond", "rente"].includes(D.A.get(k).t) && (tgt.get(k) || 0) > 0).length;
  const rFond = keys.some(k => k !== "_KONTO" && D.A.get(k).t === "rente" && (tgt.get(k) || 0) > 0);
  const poolNavn = bareAksjer ? "sparekontoen" : !tilTrygt && mal && mal.kurv && mal.fond && keys.includes(mal.fond) ? esc(nm(mal.fond)) : tilTrygt ? (rFond ? "sparekontoen og rentefondet" : "sparekontoen") : nFond > 1 ? "fondene" : nFond === 1 ? "fondet" : "sparekontoen";
  if (brokRest >= 1) h += '<p class="plain-note">Aksjer kjøpes i hele aksjer. Det som ble til overs, rundt ' + kr(brokRest < 10 ? brokRest : Math.round(brokRest / 10) * 10) + (igjen ? ", blir stående på sparekontoen.</p>" : ", er lagt i " + poolNavn + " i stedet.</p>");
  if (ikkeAlle) h += '<p class="plain-note">Beløpet rekker ikke til alle aksjene denne måneden, så listen starter med dem som mangler mest. Neste måned kan det bli andre.</p>';
  if (moved.length) h += '<p class="plain-note">' + moved.map(k => esc(nm(k))).join(", ") + (moved.length > 1 ? " fikk" : " fikk") + " for lite til én hel aksje denne måneden, så de omtrent " + kr(Math.round((pool - brokRest) / 10) * 10) + (igjen ? " blir stående på sparekontoen" : " er lagt i " + poolNavn + " i stedet") + ". Med større beløp eller senere måneder blir det aksjer igjen.</p>";
  if (mal && mal.kurv && !fraKonto && !moved.length && !(brokRest >= 10) && order.every(i => !(rund[i] > 0) || keys[i] === "_KONTO") && mal.aksjer.length && !mal.bareKonto) h += '<p class="plain-note">Denne måneden går alt til sparekontoen, så du har en buffer. Aksjene kjøpes når bufferen er fylt.</p>';
  if (mal && mal.kurv && (!(pool >= 1) || tilTrygt || (mal.fond && keys.includes(mal.fond)))) { const ogsa = order.filter(i => rund[i] > 0 && keys[i] !== "_KONTO" && keys[i] !== mal.fond && !mal.aksjer.includes(keys[i])).map(i => keys[i]); if (ogsa.length) h += '<p class="plain-note">' + ogsa.map(k => esc(nm(k))).join(", ").replace(/, ([^,]*)$/, " og $1") + " får også penger. Målet gjelder hele blandingen, også det du eier fra før, så penger utover det de nye kjøpene trenger, fordeles på alt.</p>"; }
  const extra = [...have.keys()].filter(k => k !== "_KONTO" && !tgt.has(k) && have.get(k) > 0);
  if (extra.length) h += '<p class="plain-note">Ikke med i ' + malet + ": " + extra.map(k => esc(nm(k))).join(", ") + ". Siden foreslår ikke å kjøpe mer av dette, men du trenger ikke selge.</p>";
  if (!fraKonto && (mal.opp || mal.kurv) && !mal.bareKonto && mal.Xc >= 100 && !(rund[keys.indexOf("_KONTO")] > 0)) h += '<p class="plain-note">Sparekontoen får ikke noe denne måneden, for den er over ' + pct(BUFFER) + " av pengene. Den fylles på når den kommer under.</p>";
  const anslag = !fraKonto && after >= 0.01;
  h += '<p class="plain-note">' + (before < 0.01 && mal.naa.k === mal.ny ? "Du er i praksis på målet" + (after < 0.01 ? ", og kjøpene holder deg der." : mal.hold ? "." : ". Etter disse kjøpene står <b>" + pct(after) + "</b> av pengene et annet sted enn målet sier.") : ((mal.kurv || mal.opp) && !fraKonto ? "For å nå målet trenger du omtrent <b>" + kr(kjopKr(mal) + Math.round(mal.Xc / 100) * 100) + "</b> " + (mal.bareKonto ? "på sparekonto" : "i nye kjøp") + ", som i «Hva bør du gjøre videre?»." + (mal.F >= 100 && c > 0 ? (() => { const m0 = mndF > 0 && isFinite(mndF) ? mndF : Math.ceil(Math.round(mal.N / 100) * 100 / c - 1e-9), m = etter === mal.ny && mal.ny !== mal.naa.k ? Math.min(1, m0) : mndIgjen > 0 ? Math.min(mndIgjen, m0) : m0; return " Tar du " + kr(Math.floor(mal.F / 100) * 100) + " fra sparekontoen, slik kortet foreslår, " + (Math.round(mal.N / 100) * 100 < 100 ? "kan du gjøre det med en gang." : "tar det " + (m <= 1 ? "omtrent én måned" : m > 120 ? "mer enn ti år" : "omtrent " + tidTekst(m, mal.kurv)) + "."); })() : "") : "Hvor langt unna målet du er: <b>" + pct(before) + "</b> av pengene, omtrent " + kr(Math.round(before * total / 100) * 100) + ", står et annet sted enn målet sier. Etter disse kjøpene står <b>" + pct(after) + "</b> et annet sted.")) + (mal.hold ? "" : etter === mal.ny && mal.ny !== mal.naa.k ? " Etter kjøpene denne måneden er du på risiko " + mal.ny + "." : fraKonto ? "" : after < 0.01 && !(mal.opp || mal.kurv) ? "" : mndIgjen <= 0 ? "" : mndIgjen <= 1 ? " Etter denne måneden er du nesten der." : mndIgjen <= 120 ? " Med " + kr(c) + " i måneden og bare nye penger" + (fraSp ? " (sparekontoen står som i dag og holder risikoen nede)" : "") + " tar det omtrent " + tidTekst(mndIgjen, mal.kurv) + (mal.ny !== mal.naa.k ? " å komme til risiko " + mal.ny : " til " + mal.kapp.map(id => esc(nm(id))).join(" og ") + " er under " + pct(AKSJE_MAKS) + " av pengene") + ", uten å regne med at verdiene endrer seg." : " Med bare nye penger tar det mer enn ti år. Vil du dit raskere, " + (fraSp && Math.ceil(Math.round(mal.N / 100) * 100 / c - 1e-9) <= 120 ? "ta fra sparekontoen, sett inn mer eller selg noe." : "må du sette inn mer eller selge noe.")) +
(mndTak > 1 && mal.ny !== mal.naa.k ? " " + mal.kapp.map(id => esc(nm(id))).join(" og ") + " kommer under " + pct(AKSJE_MAKS) + " av pengene etter " + (mndTak > 120 ? "mer enn ti år" : "omtrent " + tidTekst(mndTak)) + "." : "") + "</p>";
  el.innerHTML = h;
  const defV = def.map((d, i) => keys[i] === "_KONTO" ? d + forst : d), anslagVist = typeof anslag !== "undefined" && anslag;
  return { keys, tgt, have: have0, T, c: tatt, total, def: defV, sd: sd + forst, forst, buy, pool, name, stopp, fraKonto, iMal: before < 0.01 && mal.naa.k === mal.ny, ingenFond, anslagVist, rund, igjen, poolNavn, reserve: reserve && rund[keys.indexOf("GLOBAL")] > 0, etter, kanFaa: id => !ute(id), ett: ett ? mott : null, mnd: mndIgjen, mndF, naadd: !fraKonto && etter === mal.ny && mal.ny !== mal.naa.k };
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
  if (m.opp || m.kurv) { if (m.opp) v.set(m.fid, m.X); else for (const [id, x] of m.w) v.set(id, m.X * x); if (m.Xc > 0) v.set("_KONTO", m.Xc); }
  // Over år følger nye penger målet, men ingenting som allerede er over målet (som aksjer over taket) får mer
  else { const have = new Map([["_KONTO", cash]]); ids.forEach((id, i) => have.set(id, (have.get(id) || 0) + amounts[i])); for (const [id, g] of m.tgt) if (g > 1e-6 && !(bareFond(m) && id !== "_KONTO" && D.A.get(id).t === "aksje") && (have.get(id) || 0) <= g * total + 1) v.set(id, g); }
  let s = [...v.values()].reduce((a, b) => a + b, 0); if (s < 1) { v = new Map(m.tgt); s = 1; }
  for (const [id, x] of v) v.set(id, x / s);
  return v;
}
const MAAL_SIKKER = [0.5, 0.75, 0.9];
/* ---------- Legge om alt nå: hva det koster ---------- */
const SKATT_GEVINST = 0.3784;   // 22 % × 1,72 (oppjusteringsfaktor 2026, Skatteetaten)
function omRt(m, konto) {
  const I = [...m.keys()].filter(id => m.get(id) > 0.5), inv = I.reduce((s, id) => s + m.get(id), 0);
  if (inv <= 0) return { k: 1, vol: 0 };
  return M.risikotall(D, M.planIndex(D, M.mixReturns(D, I, I.map(i => m.get(i) / inv)), inv / (inv + konto), D.cashW));
}
// Samme mål som kortet over: like innenfor grensen på den siden du kommer fra
const omTv = (k, ned) => { const G = M.RISIKO_GRENSER, mid = k === 1 ? G[0] / 2 : (G[k - 2] + G[k - 1]) / 2; return ned ? Math.max(G[k - 1] * 0.92, mid) : Math.min(G[k - 2] * 1.01, mid); };
// Kostnad for én handel: aksjer etter kurtasjen (fast eller prosent, det som er høyest), fond etter fast pris. Salg kan gi skatt.
function omKost(handler, gevAndel) {
  let kurt = 0, skatt = 0;
  for (const h of handler) { if (h.kr < 100) continue; kurt += D.A.get(h.id).t === "aksje" ? Math.max(H.omKr, H.omPst / 100 * h.kr) : H.omFond; if (h.selg) skatt += SKATT_GEVINST * gevAndel * h.kr; }
  return { kurt, skatt, sum: kurt + skatt, n: handler.filter(h => h.kr >= 100).length, salg: handler.filter(h => h.selg && h.kr >= 100).length };
}
function omHandler(fra, til) {
  const ut = [], I = new Set([...fra.keys(), ...til.keys()]);
  for (const id of I) { const d = (til.get(id) || 0) - (fra.get(id) || 0); if (Math.abs(d) >= 100) ut.push({ id, kr: Math.abs(d), selg: d < 0 }); }
  return ut.sort((a, b) => (b.selg - a.selg) || (b.kr - a.kr));
}
// Vei 1: selg alt som ikke passer, og kjøp en ny blanding med riktig andel på sparekonto
function omAlt(k, fra, cash, total, ned, type) {
  type = type || kjopType(); const aMax = 1 - BUFFER, tv = omTv(k, ned);
  const kurver = type === "fond" ? [{ w: new Map([["GLOBAL", 1]]), fond: "GLOBAL" }] : [...(k < 5 ? [lagKurv(type, false, k, [], [], 1)] : []), ...(k >= 3 ? [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5].map(tr => lagKurv(type, true, k, [], [], tr)) : [])];   // først de roligste, så mer svingende, slik kortet også gjør
  for (const kv of kurver) { const w = kv.w;
    const rt = a => omRt(new Map([...w].map(([id, x]) => [id, x * a * total])), (1 - a) * total);
    if (rt(aMax).k < k) continue;
    let lo = 0, hi = aMax; for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (rt(mid).vol < tv) lo = mid; else hi = mid; }
    let a = hi; if (rt(a).k !== k) { const t2 = M.RISIKO_GRENSER[k - 2] * 1.002; lo = 0; hi = aMax; for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (rt(mid).vol < t2) lo = mid; else hi = mid; } a = hi; }
    if (rt(a).k !== k) continue;
    const til = new Map([...w].map(([id, x]) => [id, x * a * total]));
    return { til, konto: (1 - a) * total, handler: omHandler(fra, til), a, k: rt(a).k, fond: kv.fond };
  }
  return null;
}
// Vei 2: lavere risiko ved å selge litt av det som svinger mest (færrest handler), høyere ved å flytte fra sparekontoen til et bredt fond
function omLitt(k, naa, fra, cash, total, ids, amounts) {
  const tv = omTv(k, k < naa.k);
  if (k < naa.k) {
    const rek = [...fra.keys()].sort((x, y) => papirVol(y) - papirVol(x)), inv = total - cash;
    const selg = s => { const m = new Map(fra); let r = s; for (const id of rek) { const t = Math.min(r, m.get(id)); m.set(id, m.get(id) - t); r -= t; if (r <= 0) break; } return m; };
    const ok = s => omRt(selg(s), cash + s).vol <= tv;
    if (!ok(inv)) return null;
    let lo = 0, hi = inv; for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid; }
    const til = selg(hi), r = omRt(til, cash + hi); if (r.k !== k && r.k > k) return null;
    return { til, konto: cash + hi, handler: omHandler(fra, til), k: r.k, selgKr: hi, ned: true };
  }
  const fid = oppFond(ids, amounts), P = X => oppPort(X, fid, ids, amounts, cash, total), maksX = Math.max(0, cash - (total - cash) * BUFFER / (1 - BUFFER));
  if (maksX < 100 || P(maksX).vol < Math.min(tv, M.RISIKO_GRENSER[k - 2] * 1.002) || P(maksX).k < k) return null;
  const mal = P(maksX).k === k && P(maksX).vol >= tv ? tv : M.RISIKO_GRENSER[k - 2] * 1.002;
  let lo = 0, hi = maksX; for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (P(mid).vol >= mal) hi = mid; else lo = mid; }
  const p = P(hi); if (p.k !== k) return null;
  const til = new Map(fra); til.set(fid, (til.get(fid) || 0) + hi);
  return { til, konto: cash - hi, handler: [{ id: fid, kr: hi, selg: false }], k: p.k, fid, kjopKr: hi, opp: true };
}
// Går tallet hvis du selger? Først med kjøpstypen du har valgt, så med de andre.
function omSalgTekst(k) {
  if (k > 6 || !nesteArgs || nesteArgs[3] <= 0) return k > 6 ? "" : " Det går heller ikke om du selger.";
  const [ids, amounts, cash, total, naa] = nesteArgs, fra = new Map(ids.map((id, i) => [id, amounts[i]])), ned = k < naa.k;
  const typer = [kjopType(), ...Object.keys(KJOP_TYPER).filter(t => t !== kjopType())], t = typer.find(ty => omAlt(k, fra, cash, total, ned, ty));
  if (!t) return " Det går heller ikke om du selger.";
  return ' <span class="kjop-bytt">Det går hvis du selger' + (t === kjopType() ? "" : " og velger «" + KJOP_TYPER[t] + "»") + ': <button type="button" class="btn-2" data-om-gaa="' + k + '"' + (t === kjopType() ? "" : ' data-om-type="' + t + '"') + ">Se hva det koster ↓</button></span>";
}
function renderOmlegg(ids, amounts, cash, total, naa) {
  const el = $("#h-om"); if (!el) return;
  for (const [f, v] of [["#h-om-kr", H.omKr], ["#h-om-pst", H.omPst], ["#h-om-fond", H.omFond], ["#h-om-gev", H.omGev]]) if (document.activeElement !== $(f)) $(f).value = v > 0 ? new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 3 }).format(v) : "";
  const k = H.omRisiko || (H.risiko <= 6 ? H.risiko : null), inv = total - cash, velg = $("#h-om-velg");
  let vb = ""; for (let i = 1; i <= 6; i++) vb += '<button type="button" data-om-risiko="' + i + '" aria-pressed="' + (k === i) + '"' + (i === naa.k ? ' class="na" aria-label="Risiko ' + i + ', der du er nå"' : "") + ">" + i + "</button>";
  velg.innerHTML = vb;
  if (total <= 0) { el.innerHTML = '<p class="hint">Legg inn det du eier først.</p>'; return; }
  if (!k) { el.innerHTML = '<p class="hint">Velg risikoen du vil ha, så regner siden ut hva det koster å komme dit med en gang. Streken viser hvor du er nå.</p>'; return; }
  if (k === naa.k) { el.innerHTML = "<p>Du er allerede på risiko <b>" + k + "</b>, så du trenger ikke legge om. Velg et annet tall over for å se hva det koster.</p>"; return; }
  if (k === 7) { el.innerHTML = "<p>Siden lager ikke et mål for risiko 7.</p>"; return; }
  const fra = new Map(); ids.forEach((id, i) => fra.set(id, (fra.get(id) || 0) + amounts[i]));
  const gevAndel = inv > 0 ? Math.min(1, H.omGev / inv) : 0, prisKjent = H.omKr > 0 || H.omPst > 0 || H.omFond > 0;
  const veier = [];
  const alt = omAlt(k, fra, cash, total, k < naa.k), litt = omLitt(k, naa, fra, cash, total, ids, amounts);
  if (litt) veier.push({ navn: litt.ned ? "Selg det som svinger mest" : "Flytt fra sparekontoen til " + esc(nm(litt.fid)), v: litt, tekst: litt.ned ? "Du selger for omtrent <b>" + kr(Math.round(litt.selgKr / 100) * 100) + "</b>, og pengene settes på sparekonto. Resten står som før. Beløpet kan avvike litt fra kortet over, som regner som om alt flyttes likt." : "Du kjøper " + esc(nm(litt.fid)) + " for omtrent <b>" + kr(Math.round(litt.kjopKr / 100) * 100) + "</b> fra sparekontoen. Du selger ingenting, og har fortsatt minst " + pct(BUFFER) + " der." + (kjopType() !== "fond" ? " Et bredt fond er billigst her, selv om du valgte «" + KJOP_TYPER[kjopType()] + "»." : "") });
  const like = (x, y) => x.handler.length === y.handler.length && x.handler.every(t => y.handler.some(u => u.id === t.id && u.selg === t.selg && Math.abs(u.kr - t.kr) <= Math.max(100, 0.02 * t.kr)));
  if (alt && !(litt && like(alt, litt))) veier.push({ navn: fra.size ? "Legg om til en ny blanding" : "Kjøp en ny blanding", v: alt, tekst: (fra.size ? "Du selger det som ikke passer, og kjøper nytt. " : "") + "Ny blanding: <b>" + pct(1 - alt.a) + "</b> på sparekonto og <b>" + pct(alt.a) + "</b> i " + (kjopType() === "fond" ? esc(nm("GLOBAL")) : kjopType() === "aksje" ? "aksjer siden velger" : esc(nm(alt.fond || "GLOBAL")) + " og aksjer siden velger") + "." });
  let h = "";
  if (!prisKjent) h += '<p class="hint">Skriv inn hva banken tar per handel over, så regner siden ut kostnaden. Står feltene tomme, regnes handlene som gratis.</p>';
  if (!veier.length && naaBar(ids, amounts, cash, total, naa).has(k)) h += "<p>Siden fant ingen ny blanding som gir risiko " + k + " med en gang. Du kommer dit uten å selge, slik rådet over viser.</p>";
  else if (!veier.length) h += "<p><b>Det går ikke:</b> risiko " + k + " kan du ikke nå med «" + KJOP_TYPER[kjopType()] + "», selv om du legger om alt. Velg et annet tall eller en annen kjøpstype over.</p>";
  const kost = veier.map(x => omKost(x.v.handler, gevAndel));
  veier.forEach((x, i) => {
    const c = kost[i], hl = x.v.handler;
    h += '<div class="om-vei"><h4>' + (i + 1) + ". " + x.navn + "</h4><p>" + x.tekst + " Det gir risiko <b>" + x.v.k + "</b>.</p>";
    h += '<div class="calc">' + calcRow("Handler", c.n + (c.salg ? " (" + c.salg + " salg, " + (c.n - c.salg) + " kjøp)" : " kjøp")) + calcRow("Kurtasje og handelskostnad", kr(c.kurt)) + (gevAndel > 0 && c.salg ? calcRow("Skatt på gevinst (37,84 %)", kr(c.skatt)) : "") + calcRow("Koster til sammen", kr(c.sum), true) + calcRow("Det er av pengene dine", pct(c.sum / total, 2)) + "</div>";
    h += '<details class="more"><summary>Se handlene</summary><ul class="om-liste">' + hl.map(t => "<li>" + (t.selg ? "Selg " : "Kjøp ") + esc(nm(t.id)) + " for " + kr(Math.round(t.kr / 100) * 100) + "</li>").join("") + "</ul></details></div>";
  });
  if (alt && litt && like(alt, litt) && fra.size) h += '<p class="hint">Her er det samme å selge litt og å legge om alt, fordi du bare har ' + (fra.size === 1 ? "ett fond eller én aksje" : "få ting") + ".</p>";
  if (veier.length > 1) { const b = kost[0].sum <= kost[1].sum ? 0 : 1; h += '<p class="om-tips"><b>Tips:</b> «' + veier[b].navn + "» er billigst" + (Math.abs(kost[0].sum - kost[1].sum) >= 1 ? ", omtrent " + kr(Math.abs(kost[0].sum - kost[1].sum)) + " mindre" : "") + ". " + (b === 0 ? "Du trenger ikke selge alt for å endre risikoen." : "") + "</p>"; }
  else if (veier.length === 1 && veier[0].v === alt && k < naa.k) h += '<p class="om-tips">Å selge bare litt holder ikke for å komme helt ned til ' + k + ".</p>";
  h += '<p class="hint">' + (litt && litt.opp ? "" : !naaBar(ids, amounts, cash, total, naa).has(k) ? "Uten å selge kommer du ikke til " + k + " med «" + KJOP_TYPER[kjopType()] + "». " : k < naa.k ? "Billigst av alt er å la det du har stå og sette nye penger på sparekonto, men da tar det tid. " : "Uten å selge kan du nå målet med nye penger, slik rådet over viser når du velger " + k + " der. Det koster bare kurtasje på kjøpene. ") + "Skatt betaler du bare av gevinst på det du selger utenfor aksjesparekonto (ASK). Siden fordeler gevinsten du skrev inn likt på alt du eier. Kostnadene kommer i tillegg, så det blir litt mindre igjen. Fond kan også ha en liten forskjell mellom kjøps- og salgspris. Dette er et regneeksempel, ikke et råd.</p>";
  el.innerHTML = h;
}
function renderMaal(ids, amounts, cash, total, naa, maksK, bar) {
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
  const valgt = H.risiko && bar.has(H.risiko) ? H.risiko : null, r = rad(valgt) || rad(null);
  const c = H.kilde === "konto" ? 0 : H.mnd != null ? H.mnd : 0;
  const hva = valgt ? "med risiko " + valgt + " for de nye pengene" : "hvis nye penger fordeles slik du har det i dag";
  let h = '<div class="answer">' + (r.t[1] <= 0 ? "<strong>Det du har, holder trolig</strong>" + kr(total) + " blir i midten rundt " + kr(Math.round(uten / 1000) * 1000) + " om " + ar + " år uten mer sparing. Det når " + kr(goal) + " i minst 3 av 4 forløp."
    : "Du må spare omtrent<strong>" + kr(r.t[1]) + " i måneden</strong>for å nå " + kr(goal) + " om " + ar + " år i 3 av 4 forløp, " + hva + ".") + "</div>";
  h += '<p class="plain-note">' + "Siden regner med det du eier i dag, " + kr(total) + ", og selger ingenting. Uten mer sparing blir det i midten rundt " + kr(Math.round(uten / 1000) * 1000) + ". " +
    (r.t[1] > 0 ? "Vil du være sikrere (9 av 10 forløp), trengs " + kr(r.t[2]) + " i måneden. Holder halvparten av forløpene, trengs " + kr(r.t[0]) + ". " : "") +
    (c > 0 ? "Med " + kr(c) + " i måneden, som du har skrevet over, når du målet i <b>" + probText(sjanse(r.b.B, c)).replace(/^Over/, "over").replace(/^Under/, "under") + "</b> av forløpene. " : "") +
    (valgt ? "" : "Velg et risikotall over for å se hva det gir. ") + "Tallene er før skatt og prisstigning, og er et regneeksempel ut fra ekte uker fra 2008 til i dag, ikke et løfte.</p>";
  el.innerHTML = h; alle.hidden = false;
  if (!alle.open) { tab.innerHTML = ""; return; }
  const rader = [rad(null)]; for (const k of [...bar].sort((x, y) => x - y)) { if (k > 6) continue; const x = rad(k); if (x) rader.push(x); }
  tab.innerHTML = "<p>Trengs i måneden for å nå " + kr(goal) + " om " + ar + " år. Kolonnene viser hvor mange av forløpene som skal nå målet. Det du eier, står som før i alle radene. Bare de nye pengene følger risikotallet. Trykk på et tall for å velge det.</p>" +
    '<div class="tbl-wrap"><table class="tb-n maal-tab"><thead><tr><th>Nye penger</th><th>5 av 10</th><th>3 av 4</th><th>9 av 10</th></tr></thead><tbody>' +
    rader.map(x => "<tr" + (x.k === valgt ? ' class="valgt"' : "") + "><td>" + (x.k ? '<button type="button" class="link-btn" data-maal-risiko="' + x.k + '">Risiko ' + x.k + "</button>" : "Som i dag") + "</td>" + x.t.map(t => "<td>" + (t <= 0 ? "0 kr" : kr(t)) + "</td>").join("") + "</tr>").join("") + "</tbody></table></div>";
}

/* ---------- Hjelp: ferdige svar (ingen AI, ingenting sendes) ---------- */
// Bankene: stegene er skrevet generelt der menyene ikke er sjekket. Menyene i bankene endrer seg.
const HJ_SKRIV = "Skriv av to ting for hvert fond og hver aksje: <b>navnet</b> og <b>hva det er verdt nå</b>. Ofte står det «verdi», «markedsverdi» eller «beholdning». Det du betalte, og antall andeler, trenger du ikke.";
const BANKER = [
  { n: "DNB", app: "Spare-appen fra DNB (eller DNB-appen)", steg: ["Åpne Spare-appen fra DNB og logg inn med BankID. Har du ikke den, bruk DNB-appen.", "Oversikten viser hva du har i fond og aksjer. Trykk på hvert fond for å se navnet og verdien.", "På PC: logg inn i nettbanken og velg fanen «Sparing og investering»."] },
  { n: "Nordea", app: "Nordea-appen", ord: "«Sparing» eller «Investeringer»", merk: "Appen fikk nytt utseende i april 2026, så menyene kan hete litt annerledes. Var du kunde i Danske Bank, ligger fondene dine nå i Nordea." },
  { n: "Danske Bank", steg: ["Danske Banks kunder i Norge ble flyttet til Nordea 18. november 2024. Fondene dine ligger derfor hos Nordea nå.", "Logg inn i Nordea-appen med BankID og se etter «Sparing» eller «Investeringer»."] },
  { n: "SpareBank 1", app: "SpareBank 1-appen (Mobilbank)", ord: "«Sparing» eller «Fond»", merk: "Gjelder alle SpareBank 1-bankene. Aksjer ligger ofte i en egen app som heter «Aksjehandel». Der ser du aksjene dine." },
  { n: "Sparebanken Norge", app: "appen til Sparebanken Norge", ord: "«Sparing» eller «Fond»", merk: "Sparebanken Vest og Sparebanken Sør ble slått sammen til Sparebanken Norge i mai 2025." },
  { n: "Sbanken", app: "Sbanken-appen", ord: "«Sparing», «Fond» eller «Aksjer»", merk: "Sbanken eies av DNB." },
  { n: "Handelsbanken", app: "Handelsbanken-appen eller nettbanken", ord: "«Sparing» eller «Fond og aksjer»" },
  { n: "Eika-bankene (lokale sparebanker)", app: "appen til den lokale banken din", ord: "«Sparing» eller «Fond»", merk: "Mange lokale sparebanker er med i Eika og har like apper." },
  { n: "Storebrand", app: "Storebrand-appen eller «Min side» på nettsiden", ord: "«Sparing» eller «Fond»", merk: "Storebrand har også pensjon. Pensjon fra jobben kan du la være, den kan du ikke ta ut før du blir pensjonist." },
  { n: "KLP", app: "«Min side» hos KLP", ord: "«Fond» eller «Sparing»", merk: "KLP har også pensjon. Pensjon fra jobben kan du la være." },
  { n: "Nordnet", app: "Nordnet-appen", ord: "kontoene dine på forsiden", merk: "Her kan siden hente alt fra en fil. Last ned transaksjonene som CSV (eller PDF) og bruk «Velg filer» under «Hent fra en fil».", fil: true },
  { n: "Kron", app: "Kron-appen", ord: "oversikten over fondene dine" },
  { n: "SKAGEN", app: "«Min side» hos SKAGEN", ord: "oversikten over fondene dine" },
  { n: "ODIN", app: "«Min side» hos ODIN", ord: "oversikten over fondene dine" },
  { n: "Pareto", app: "«Min side» hos Pareto", ord: "«Beholdning» eller «Portefølje»" },
  { n: "Sparebanken Møre", app: "appen til Sparebanken Møre", ord: "«Sparing» eller «Fond»" },
  { n: "Fana Sparebank", app: "appen til Fana Sparebank", ord: "«Sparing» eller «Fond»" },
  { n: "Bulder", app: "Bulder-appen", ord: "«Sparing» eller «Fond»" },
  { n: "Landkreditt Bank", app: "nettbanken til Landkreditt", ord: "«Sparing» eller «Fond»" },
  { n: "Annen bank eller fondshus", app: "appen eller nettbanken", ord: "«Sparing», «Investering», «Fond», «Aksjer» eller «Portefølje»" }
];
const HJ_FELLES = "<p><b>Virker for alle banker:</b></p><ol class=\"steg\"><li><b>Årsoppgaven.</b> Hver januar lager banken en årsoppgave med alle fond og aksjer du har der, og verdien 31. desember. Den ligger i nettbanken, ofte under «Dokumenter» eller «Arkiv».</li>" +
  "<li><b>Skattemeldingen.</b> Logg inn på skatteetaten.no med BankID. Under «Finans» står fond og aksjer med verdien 31. desember. Har du aksjesparekonto, står bare totalen for den kontoen.</li>" +
  "<li><b>Spør banken.</b> Alle banker kan sende deg en oversikt over hva du eier.</li></ol><p class=\"hint\">Verdien fra 31. desember er et greit utgangspunkt. Dagens verdi fra appen er bedre hvis du finner den.</p>";
function bankSvar(i) {
  const b = BANKER[i]; if (!b) return "";
  const steg = b.steg || ["Logg inn i " + b.app + " med BankID.", "Se etter " + b.ord + ".", "Der står hvert fond og hver aksje med navn og verdi."];
  return "<p><b>" + esc(b.n) + "</b></p><ol class=\"steg\">" + steg.map(s => "<li>" + esc(s) + "</li>").join("") + "</ol>" + (b.merk ? "<p class=\"hint\">" + esc(b.merk) + "</p>" : "") +
    "<p>" + HJ_SKRIV + "</p>" + (b.fil ? "" : "<p><b>Enklere på PC:</b> kopier hele oversikten i nettbanken og lim den inn under «Lim inn fra nettbanken». I bankappen på mobilen går det ofte ikke an å kopiere. Har du årsoppgaven som PDF, kan du også velge den under «Velg filer».</p>") + HJ_FELLES + "<p class=\"hint\">Menyene i bankene endrer seg. Står det noe annet hos deg, se etter ord som «Sparing», «Fond», «Aksjer» eller «Portefølje».</p>";
}
// Temaene. valg: [tekst, handling]. Handling: t:tema, b:bank, steg, fil, vis:#id
const HJ_TEMA = {
  start: { h: "Hei! Hva lurer du på? Trykk på et av valgene, eller skriv spørsmålet ditt nederst.", v: [["Hvor ser jeg hva jeg eier?", "t:finn"], ["Jeg finner ikke fondet mitt", "t:fond"], ["Hvordan fyller jeg ut siden?", "t:skjema"], ["Hva betyr resultatet?", "t:resultat"], ["Kan jeg hente fra en fil?", "t:fil"], ["Hva koster det å selge?", "t:selge"], ["Hva betyr ordene?", "t:ord"], ["Er tallene mine trygge?", "t:trygt"]] },
  finn: { h: "Hvilken bank har du fondene eller aksjene i? Har du flere, ta én om gangen.", bank: true },
  senke: { h: "<p>Velg et lavere tall under «Hva bør du gjøre videre?». Da ser du hva nye penger bør gå til.</p><p>Med «Bare fond» går alt nytt til sparekontoen til du er der. Med de to andre valgene kan noe også gå til rolige aksjer eller rentefond.</p><p>Vil du ned med en gang, må du selge noe. «Vil du heller endre alt nå?» viser hva det koster.</p>", v: [["Vis meg «Hva bør du gjøre videre?»", "vis:#h-neste"], ["Hva koster det å selge?", "t:selge"]] },
  oke: { h: "<p>Velg et høyere tall under «Hva bør du gjøre videre?». Da ser du hva du kan kjøpe, for hvor mye og omtrent hvor lang tid det tar.</p><p>Med høyere risiko går verdien mer opp og ned, og du kan tape mer i dårlige år. Ha 1–3 månedslønner i buffer først.</p>", v: [["Vis meg «Hva bør du gjøre videre?»", "vis:#h-neste"], ["Hva betyr risikotallet?", "t:resultat"]] },
  leke: { h: "<p>Lekepenger er liksompenger. Du kan prøve å kjøpe og selge fond og aksjer med ekte kurser, uten å bruke egne penger.</p><p>Trykk på «Lekepenger» i menyen øverst. Du kan starte i dag, eller på en dato bakover i tid.</p>", v: [["Kan jeg tape penger?", "t:tape"]] },
  plan: { h: "<p>Trykk på «Lag en plan» i menyen øverst. Der skriver du hvor mye du vil tjene i året, hvor mye du sparer og hvor lenge. Siden viser hvordan pengene kan fordeles, og hvor mye det kunne falt.</p><p>Har du fond eller aksjer allerede, passer «Sjekk det du eier» bedre.</p>", v: [["Hvordan fyller jeg ut siden?", "t:skjema"]] },
  ingenaksjer: { h: "<p>Det kan være flere grunner til at listen ikke har aksjer, eller bare har sparekonto:</p><ul><li>Du har valgt «Bare fond».</li><li>Beløpet i måneden er for lite til å kjøpe aksjer i flere selskaper.</li><li>Sparekontoen er under 10 % og fylles først.</li><li>Risikoen skal ned, og da går nye penger til sparekontoen.</li><li>Du er allerede på risikoen du har valgt.</li></ul>", v: [["Vis meg «Hva bør du gjøre videre?»", "vis:#h-neste"]] },
  antall: { h: "<p>Ett bredt indeksfond holder for mange, for det eier allerede mange selskaper.</p><p>Kjøper du enkeltaksjer, sprer flere selskaper i ulike bransjer risikoen. Siden foreslår fem til sju og høyst 15 % av pengene i hver.</p>", v: [["Hva er et fond?", "t:ord"], ["Vis meg «Hva bør du gjøre videre?»", "vis:#h-neste"]] },
  gratis: { h: "<p>Det koster ikke noe å bruke siden, og du trenger ingen konto. Banken kan ta betalt når du kjøper og selger.</p>", v: [["Hva koster det å selge?", "t:selge"]] },
  dele: { h: "<p>Trykk på «Hjem» i menyen øverst. Under «Del siden med andre» kopierer du adressen og sender den til den du vil. Tallene dine blir ikke med.</p><p>Vil du vise noen planen din, bruker du «Del planen» nederst under «Lag en plan».</p>", v: [["Hvor lagres tallene mine?", "t:trygt"]] },
  kjope: { h: "<p>Du kjøper fond og aksjer i nettbanken eller appen til banken din, ikke her. Siden regner bare ut hva du kan kjøpe for å komme til risikoen du vil ha.</p><p>Banken kan ta kurtasje når du handler aksjer. Hva det koster, står i prislisten til banken.</p>", v: [["Vis meg «Hva bør du gjøre videre?»", "vis:#h-neste"], ["Er dette råd?", "t:raad"]] },
  slette: { h: "<p>Gå til «Sjekk det du eier». Har du lagt inn tall, trykker du «Endre eller legg til» først. Så trykker du «Tøm alt».</p><p>Lekepengene sletter du med «Slett porteføljen» nederst på den siden.</p>", v: [["Hvor lagres tallene mine?", "t:trygt"]] },
  kurs: { h: "<p>Kursene oppdateres på kvelden etter børsdager. Har du siden åpen, laster du den på nytt for å få de nyeste.</p><p>I helger og på helligdager er børsen stengt, så da kommer det ingen nye.</p>", v: [["Hva betyr resultatet?", "t:resultat"]] },
  renter: { h: "<p>Det vet ikke denne siden. Bankene endrer rentene ofte. Finansportalen fra Forbrukerrådet sammenligner sparekontoer i norske banker.</p>", v: [] },
  konto: { h: "<p>En sparekonto er en vanlig konto i banken der du får rente. Verdien svinger ikke, og du kan ta ut pengene når du trenger dem. På denne siden er den det tryggeste stedet for pengene.</p>", v: [["Hva er en buffer?", "t:buffer"]] },
  utseende: { h: "<p>Siden følger innstillingen på mobilen eller PC-en din. Bytter du til lys eller mørk modus der, bytter siden også. Det finnes ingen egen knapp på siden.</p>", v: [] },
  tape: { h: "<p>Verdien av fond og aksjer kan falle, og du kan få igjen mindre enn du satte inn. Én enkelt aksje kan falle mye mer enn et bredt fond.</p><p>På denne siden bruker du ingen penger. Den regner bare, og du kjøper og selger selv i banken din.</p>", v: [["Hva er en buffer?", "t:buffer"], ["Hva betyr risikotallet?", "t:resultat"]] },
  raad: { h: "<p>Nei, dette er ikke personlig rådgivning. Siden regner ut fra tallene du skriver, risikoen du velger og kurser fra før. Den vet ikke hva du tjener, skylder eller trenger pengene til.</p><p>Er du usikker, kan du snakke med en rådgiver i banken før du kjøper eller selger.</p>", v: [["Kan jeg tape penger?", "t:tape"]] },
  maal: { h: "<p>Under «Har du et sparemål?» skriver du beløpet du vil ha og når. Da ser du hvor mye du må spare i måneden med risikoen du har valgt.</p><p>Det er et regneeksempel, ikke et løfte.</p>", v: [["Vis meg sparemålet", "vis:#h-maal-d"]] },
  flytte: { h: "<p>Under «Hva du kan kjøpe denne måneden» velger du «Flytt fra sparekontoen» og skriver beløpet. Da ser du hva du kan kjøpe for det.</p><p>Siden lar alltid minst 10 % av pengene bli stående på sparekontoen. Ha også 1–3 månedslønner i buffer.</p>", v: [["Vis meg «Hva bør du gjøre videre?»", "vis:#h-neste"]] },
  tid: { h: "<p>Under «Hva bør du gjøre videre?» velger du risikoen du vil ha og skriver hvor mye du setter inn i måneden. Da ser du omtrent hvor lang tid det tar.</p><p>Tiden er et anslag. Siden regner med at verdiene ikke endrer seg underveis, og det gjør de alltid. Derfor vises lang tid som et spenn, for eksempel «1–3 år». Med aksjer vises det fra fire måneder, fordi du må kjøpe hele aksjer.</p><p>Har du et beløp du vil nå, bruker du «Har du et sparemål?» på samme sted.</p>", v: [["Vis meg «Hva bør du gjøre videre?»", "vis:#h-neste"], ["Hva betyr resultatet?", "t:resultat"]] },
  fond: { h: "Siden har ikke hvert eneste fond med navn. Den regner fond etter hva de eier, med et bredt indeksfond som ligner. Skriv navnet på fondet ditt, så ser du hva det regnes som:<div class=\"hj-sok\"><label class=\"vh\" for=\"hj-fondsok\">Navnet på fondet</label><input id=\"hj-fondsok\" type=\"search\" autocomplete=\"off\" placeholder=\"For eksempel Nordea Kapital\"><div id=\"hj-fondsvar\" role=\"status\"></div></div><p class=\"hint\">Er det et kombinasjonsfond (både aksjer og renter), del beløpet: aksjedelen som «Globalt indeksfond» og resten som «Rentefond».</p>", v: [["Legg inn steg for steg", "steg"], ["Hvor ser jeg hva jeg eier?", "t:finn"]] },
  skjema: { h: "<ol class=\"steg\"><li>Velg «Skriv inn selv» under Sjekk det du eier.</li><li>Skriv hvor mye du har på <b>sparekonto</b>.</li><li>Trykk «+ Velg fond og aksjer», søk opp det du eier og huk av.</li><li>Skriv <b>hva hvert fond og hver aksje er verdt nå</b>.</li><li>Les resultatet til høyre (på mobil: lenger ned).</li></ol><p>Vil du heller at siden spør om én ting om gangen? Velg «Legg inn steg for steg».</p>", v: [["Legg inn steg for steg", "steg"], ["Vis meg sparekonto-feltet", "vis:#hold-cash"], ["Hvor ser jeg hva jeg eier?", "t:finn"]] },
  resultat: { h: "<p><b>Risikotallet (1 til 7)</b> sier hvor mye verdien går opp og ned. 1 er sparekonto, 4 er et globalt indeksfond, 6 er ofte én enkelt aksje.</p><p><b>Svingning</b> er hvor mye verdien typisk går opp og ned i løpet av et år. Er den 15 %, kan 100 000 kr fort bli 85 000 kr eller 115 000 kr.</p><p><b>Avkastning i snitt per år</b> er et regneeksempel ut fra historien, ikke et løfte.</p><p><b>Hva bør du gjøre videre?</b> Velg risikotallet du vil ha. Siden sier hva du kan kjøpe for nye penger, uten å selge noe.</p><p><b>Sparemål:</b> skriv hvor mye du vil ha og når, så regner siden ut hvor mye du må spare i måneden.</p>", v: [["Vis meg «Hva bør du gjøre videre?»", "vis:#h-neste"], ["Er det farlig med høyt tall?", "t:risiko"]] },
  risiko: { h: "Nei, høyt tall er ikke farlig i seg selv, men verdien kan falle mye underveis. Trenger du pengene om få år, bør tallet være lavt. Skal pengene stå i mange år, tåler de oftere et høyere tall. Siden gir regning, ikke personlig rådgivning.", v: [["Hva betyr resultatet?", "t:resultat"]] },
  fil: { h: "Har du konto hos Nordnet, kan siden lese transaksjonsfilen (CSV eller PDF). Da fyller den ut alt selv. Har du en annen bank, kan siden prøve å lese en PDF- eller CSV-fil med oversikten over det du eier, for eksempel årsoppgaven. Du kan også kopiere oversikten i nettbanken og lime den inn, eller skrive inn det du eier steg for steg.", v: [["Vis meg «Velg filer»", "fil"], ["Lim inn fra nettbanken", "vis:#lim-tekst"], ["Legg inn steg for steg", "steg"]] },
  selge: { h: "<p><b>Vil du endre risikoen med en gang</b>, må du selge noe. Under «Hva bør du gjøre videre?» finner du «Vil du heller endre alt nå?». Der skriver du hva banken tar per handel (kurtasje), og siden regner ut hva det koster.</p><p><b>Kurtasje</b> er det banken tar hver gang du kjøper eller selger en aksje. Det står i prislisten til banken. Fond i nettbanken koster ofte 0 kr.</p><p><b>Skatt:</b> Selger du med gevinst utenfor aksjesparekonto (ASK), betaler du 37,84 % skatt av gevinsten. På ASK betaler du ikke skatt før du tar pengene ut.</p><p>Billigst er ofte å ikke selge, men la nye penger gå dit siden foreslår. Det tar bare lengre tid.</p>", v: [["Vis meg kalkulatoren", "vis:#h-om-t"], ["Hva betyr resultatet?", "t:resultat"]] },
  buffer: { h: "<p><b>Buffer</b> er penger på sparekonto som du kan bruke hvis noe uventet skjer, som en ødelagt bil eller tannlegen. Mange sier 1–3 månedslønner.</p><p>Forslagene under «Hva bør du gjøre videre?» holder alltid minst 10 % av pengene på sparekonto. Har du ikke en buffer i tillegg, bør du bygge den før du kjøper fond eller aksjer.</p>", v: [["Hva betyr resultatet?", "t:resultat"]] },
  pensjon: { h: "<p>Siden regner <b>ikke</b> på pensjonen din fra jobb eller NAV. Den regner bare på det du selv har spart på sparekonto, i fond og i aksjer.</p><p>Vil du vite hvor mye du får i pensjon, logg inn på Norsk Pensjon eller NAV.</p>", v: [["Hva betyr ordene?", "t:ord"]] },
  ord: { h: "<p><b>Fond:</b> en pott der mange sparer sammen. Fondet kjøper mange aksjer, så du eier litt av mange selskaper.</p><p><b>Indeksfond:</b> et fond som bare kjøper alle selskapene i en liste (en indeks), for eksempel hele verden. Det er billig og sprer pengene mye.</p><p><b>Rentefond:</b> et fond som låner ut penger til stater og bedrifter. Det svinger mindre enn aksjer, men gir ofte mindre.</p><p><b>Aksje:</b> en liten bit av ett selskap. Én aksje svinger mer enn et fond.</p><p><b>Aksjesparekonto (ASK):</b> en konto for aksjer og aksjefond der du ikke betaler skatt av gevinst før du tar pengene ut.</p><p><b>Pensjon:</b> siden regner ikke på pensjonen din. Den regner bare på det du selv har spart.</p>", v: [["Hvordan fyller jeg ut siden?", "t:skjema"], ["Hva betyr resultatet?", "t:resultat"]] },
  trygt: { h: "Tallene dine sendes ikke noe sted. Siden regner alt i nettleseren din. Den husker dem bare på denne enheten, og bare hvis du huker av for det. Deler du adressen med andre, blir tallene dine ikke med.", v: [["Hvor ser jeg hva jeg eier?", "t:finn"]] }
};
const HJ_ORD = { senke: ["senke risiko", "senker jeg risiko", "senke risikoen", "lavere risiko", "mindre risiko", "ned i risiko", "for høy risiko"], flytte: ["flytt fra sparekonto", "flytte fra sparekonto", "flytter fra sparekonto", "flytte penger", "ta fra sparekonto", "bruke av sparekonto"], tid: ["hvor lang tid", "hvor lenge", "lang tid", "når når jeg", "når er jeg i mål", "hvor mange måneder", "hvor mange år"], finn: ["hvor", "finne", "finner", "ser jeg", "bank", "app", "eier", "beholdning", "verdi", "oversikt", "årsoppgave", "skattemelding"], fond: ["fond", "finner ikke", "mangler", "listen", "søk", "kombinasjon"], skjema: ["fylle", "skrive", "skriv", "legge inn", "legg inn", "skjema", "hvordan", "sparekonto", "beløp"], resultat: ["betyr", "resultat", "risikotall", "risiko", "svingning", "svinger", "avkastning", "forstå", "tall"], fil: ["fil", "csv", "pdf", "laste", "eksport", "hente", "lim inn", "lime", "kopier", "kopiere", "årsoppgave pdf"], trygt: ["trygt", "trygg", "sikker", "personvern", "sendes", "lagres", "deler", "data"], selge: ["selge", "selg", "legge om", "kurtasje", "koster", "kostnad", "skatt", "gevinst", " ask ", "aksjesparekonto", "flytte alt", "endre alt"], ord: ["hva er et fond", "hva er fond", "hva er en aksje", "hva er aksje", "indeksfond", "hva betyr ordet", "ordene"], buffer: ["buffer", "uforutsett", "nødfond", "reserve"], pensjon: ["pensjon", "nav", "alderspensjon"] };
function hjSvar(tekst) {
  const t = " " + String(tekst).slice(0, 300).toLowerCase().replace(/\s+/g, " ") + " ";   // en svært lang tekst skal ikke fryse siden
  // Hele navnet først (Sparebanken Norge, Sparebanken Møre), så første ord når det bare finnes i én bank
  const navn = BANKER.slice(0, -1).map(x => x.n.toLowerCase().replace(/ \(.*\)/, "")), forst = navn.map(n => n.split(/[ -]/)[0]), ordet = w => new RegExp("(^|[^a-zæøå0-9])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^a-zæøå0-9]|$)").test(t);
  let b = navn.findIndex(n => ordet(n)); if (b < 0) b = forst.findIndex((w, i) => forst.indexOf(w) === forst.lastIndexOf(w) && w.length > 2 && ordet(w)); if (b >= 0) return "b:" + b;
  if (/(lys|mørk)[et]* (modus|utseende|tema|bakgrunn|skjerm)|dark mode/.test(t)) return "t:utseende";
  if (/tiden? (er |vises |står )?.*(spenn|anslag|unøyaktig)|\d ?[–-] ?\d+ (måned|år)|et spenn/.test(t)) return "t:tid";
  if (/(best|høyest|beste|høyeste|god) (spare)?rente|(best|beste)[^.?]* sparekonto|sparekonto[^.?]* (best|beste)\b/.test(t)) return "t:renter";
  if (/hva (er|betyr) (en |ei )?(sparekonto|bankkonto|høyrentekonto)/.test(t)) return "t:konto";
  // Spørsmål om å gjøre noe med risikoen eller sparekontoen kan stilles på mange måter
  if (/(flytt|overfør|\bta |\btar |bruk)[^.?]* (fra|av) [^.?]*spar/.test(t)) return "t:flytte";
  if (/risiko/.test(t) && !/betyr/.test(t)) {
    if (/senk|lavere|mindre|reduser|\bned\b|for høy|for stor|for mye|tryggere/.test(t)) return "t:senke";
    if (/ øk|høyere|større|\bmer risiko|\bopp\b|for lav|for liten/.test(t)) return "t:oke";
  }
  if (/sparemål|nå et mål|nå målet|(mye|må jeg|bør jeg) (må jeg |bør jeg )?spare/.test(t)) return "t:maal";
  if (/(deler|selger|lagrer|lagres|ser|får|samler) (dere|siden|du|noen|andre|banken) .*(tall|data|opplysning|info)/.test(t)) return "t:trygt";
  if (/gratis|koster det (noe )?å bruke/.test(t)) return "t:gratis";
  if (/\bdele(r)?\b|\bdel (siden|planen)|send(e|er)? (siden|lenken|adressen|planen)/.test(t)) return "t:dele";
  if (/(hvor|hvordan) (kan jeg |kjøper |skal jeg )(jeg )?(kjøpe )?(aksjer?|fond)|(kan|skal|hvordan) (jeg |man )?kjøpe|koster det (noe )?å kjøpe|(mye|hva) (bør|skal|må|kan) (jeg |man )kjøpe/.test(t)) return "t:kjope";
  if (/(ingen|ikke) (\S+ )?aksjer|(får|foreslår|kjøper) (\S+ ){0,2}bare fond/.test(t)) return "t:ingenaksjer";
  if (/hvor mange (ulike |forskjellige )?(aksjer|selskaper|fond)/.test(t)) return "t:antall";
  if (/lekepenge|lekeport/.test(t)) return "t:leke";
  if (/lag(e|er)?( jeg| man)? en plan|lag en plan/.test(t)) return "t:plan";
  if (/slett|tømme|tømmer|begynne på nytt|start(e|er)?( jeg| man)? på nytt/.test(t)) return "t:slette";
  if (/oppdater|kurser|kursene|ferske|gamle tall/.test(t)) return "t:kurs";
  if (/bare sparekonto/.test(t)) return "t:ingenaksjer";
  if (/fond .*(enn|eller) aksje|aksje.* (enn|eller) fond/.test(t)) return "t:ord";
  if (/\bfalt\b|\bfaller\b|gått ned|\btape|\btaper|miste|\bkrakk/.test(t)) return "t:tape";
  if (/rådgiv|\bråd\b|anbefal|stole på/.test(t)) return "t:raad";
  if (/(10|ti) ?(%|prosent)/.test(t)) return "t:buffer";
  if (/forskjell(en)? (på|mellom)|hva er (et |en )?(rentefond|aksjefond|indeksfond|fond|aksje)/.test(t)) return "t:ord";
  let best = "", bp = 0; for (const [k, l] of Object.entries(HJ_ORD)) { const p = l.reduce((s, w) => s + (t.includes(w) ? w.length : 0), 0); if (p > bp) { best = k; bp = p; } }
  return best ? "t:" + best : "";
}
function hjMelding(html, du) { const d = document.createElement("div"); d.className = "hj-msg " + (du ? "du" : "bot"); if (du) d.textContent = html; else d.innerHTML = html; $("#hjelp-logg").appendChild(d); return d; }
function hjValg(v) { if (!v || !v.length) return; const d = document.createElement("div"); d.className = "hj-valg"; d.innerHTML = v.map(([t, h]) => '<button type="button" class="btn-2" data-hj="' + esc(h) + '">' + esc(t) + "</button>").join(""); $("#hjelp-logg").appendChild(d); }
function hjVis(handling) {
  const [type, arg] = [handling.split(":")[0], handling.slice(handling.indexOf(":") + 1)];
  if (type === "t" && HJ_TEMA[arg]) {
    const x = HJ_TEMA[arg]; const m = hjMelding((arg === "resultat" && hjNaa ? "<p><b>For deg:</b> Du har " + kr(hjNaa.total) + ", og risikoen din er <b>" + hjNaa.k + " av 7</b> (" + RT_ORD[hjNaa.k - 1] + ").</p>" : "") + x.h);
    if (x.bank) { const d = document.createElement("div"); d.className = "hj-valg hj-banker"; d.innerHTML = BANKER.map((b, i) => '<button type="button" class="btn-2" data-hj="b:' + i + '">' + esc(b.n) + "</button>").join(""); $("#hjelp-logg").appendChild(d); }
    hjValg(x.v); if (arg === "fond") { const i = m.querySelector("#hj-fondsok"); if (i) setTimeout(() => i.focus(), 50); }
  } else if (type === "b") { const b = BANKER[+arg]; hjMelding(bankSvar(+arg)); hjValg(b && b.fil ? [["Vis meg «Velg filer»", "fil"], ["En annen bank", "t:finn"]] : [["Lim inn fra nettbanken", "vis:#lim-tekst"], ["Legg inn steg for steg", "steg"], ["En annen bank", "t:finn"], ["Jeg finner ikke fondet mitt", "t:fond"]]); }
  else if (type === "steg") { $("#hjelp").close(); if (!$("#steg").open) stegStart(); return; }
  else if (type === "fil" || type === "vis") { $("#hjelp").close(); if ($("#steg").open) $("#steg").close(); const sel = type === "fil" ? "#imp-velg" : arg; if (location.hash !== "#sjekk") location.hash = "#sjekk"; setTimeout(() => { let e = $(sel); if (!e) return; if (e.closest("#hold-results.tom")) { e = $("#legg-valg").parentNode; $("#legg-obs").hidden = false; } { const s = e.closest("#legg-lim,#legg-fil,#legg-skriv"); if (s) leggApne(s.id.slice(5)); for (let d = e.closest("details"); d; d = d.parentNode.closest("details")) d.open = true; } e.scrollIntoView({ block: e.getBoundingClientRect().height > innerHeight * 0.4 ? "start" : "center", behavior: "smooth" }); e.classList.remove("pek"); void e.offsetWidth; e.classList.add("pek"); if (e.tagName === "INPUT" || e.tagName === "TEXTAREA") e.focus({ preventScroll: true }); }, 120); return; }
  const l = $("#hjelp-logg"); l.scrollTop = l.scrollHeight;
}
function hjelpApne(tema) {
  const d = $("#hjelp"); if (!$("#hjelp-logg").children.length) { hjMelding(HJ_TEMA.start.h); hjValg(HJ_TEMA.start.v); }
  if (!d.open) d.showModal(); if (tema) hjVis("t:" + tema);
}
function hjFondSok(q) {
  const s = q.trim().toLowerCase(), el = $("#hj-fondsvar"); if (!el) return; if (s.length < 2) { el.innerHTML = ""; return; }
  const ord = s.split(/\s+/).map(w => w === "index" ? "indeks" : w), treff = FOND_LISTE.filter(f => ord.every(w => (f.navn + " fond").toLowerCase().includes(w))).slice(0, 6);
  if (treff.length) { el.innerHTML = "<ul class=\"hj-treff\">" + treff.map(f => "<li><b>" + esc(f.navn) + "</b> regnes " + (f.omtr ? "omtrent " : "") + "som " + esc(nm(f.id)) + "</li>").join("") + "</ul><p class=\"hint\">Velg det i «+ Velg fond og aksjer», eller legg det inn steg for steg.</p>"; return; }
  const f = s.length >= 3 ? finnPapir(q, "", "") : null;
  el.innerHTML = f && f.fond ? (f.kombi ? "<p>Det ser ut som et kombinasjonsfond. Del beløpet: aksjedelen som <b>Globalt indeksfond</b> og resten som <b>Rentefond</b>.</p>" : f.id && D.A.has(f.id) ? "<p>Står ikke med navn, men ligner mest på <b>" + esc(nm(f.id)) + "</b>.</p>" : "<p>Står ikke med navn. Velg typen fondet ligner mest på: globale, norske eller amerikanske aksjer, eller renter. Typen står i banken, ofte under «Om fondet».</p>")
    : "<p>Ingen treff ennå. Skriv gjerne «fond» etter navnet.</p>";
}

/* ---------- Legg inn steg for steg ---------- */
// Én ting om gangen: sparekonto, fond, aksjer, sjekk. Skrives til «Det du eier i dag» først når du trykker «Vis resultatet».
let G = null;
const STEG_N = ["Sparekonto", "Fond", "Aksjer", "Sjekk"];
function stegStart() {
  G = { s: 0, intro: true, konto: H.cash || 0, ting: H.rows.filter(r => r.id && D.A.has(r.id) && r.kr > 0).map(r => ({ id: r.id, kr: r.kr, navn: r.fond && r.fond.length ? r.fond.join(", ") : nm(r.id), fond: r.fond && r.fond.length ? r.fond.slice() : null })), sok: "", valgt: null };
  const d = $("#steg"); if (!d.open) d.showModal(); stegVis();
}
const stegFond = id => ["fond", "rente"].includes(D.A.get(id).t);
function stegKandidater(q, fond) {
  const s = q.trim().toLowerCase(); if (!s) return [];
  const ord = s.split(/\s+/).map(w => w === "index" ? "indeks" : w === "fund" || w === "fondet" ? "fond" : w), passer = n => ord.every(w => n.toLowerCase().includes(w)), ut = [];
  if (fond) {
    for (const f of FOND_LISTE) if (passer(f.navn + " fond")) ut.push({ id: f.id, navn: f.navn, fond: [f.navn], sub: "Regnes " + (f.omtr ? "omtrent " : "") + "som " + nm(f.id) });
    for (const a of [...assetsOf("fond"), ...assetsOf("rente")]) if (passer(a.navn + " fond")) ut.push({ id: a.id, navn: a.navn, fond: null, sub: "" });
  } else {
    for (const a of assetsOf("aksje")) if (passer(a.navn + " " + a.id)) ut.push({ id: a.id, navn: a.navn, fond: null, sub: a.id });
  }
  return ut.slice(0, 8);
}
function stegVis() {
  const b = $("#steg-body"); if (!G || !b) return; const s = G.s;
  if (G.intro) {
    b.innerHTML = '<h3 class="steg-sp">Slik går det til</h3><ol class="steg stor-liste"><li>Siden spør om <b>tre ting</b>, én om gangen: sparekonto, fond og aksjer. Det fjerde steget er en liste over alt.</li><li>Ha <b>bank-appen eller nettbanken</b> åpen ved siden av, så du ser hva du eier.</li><li>Du skriver <b>navnet</b> og <b>hva det er verdt nå</b>. Ikke det du betalte.</li><li>Til slutt ser du alt i en liste før du trykker «Vis resultatet».</li></ol>' +
      '<p class="hint">Det tar rundt fem minutter. Du kan gå tilbake når som helst. Ingenting sendes noe sted.</p><div class="steg-knapper"><button type="button" class="btn" data-steg="start">Start</button><button type="button" class="btn-2" data-steg="hjelp">Hvor ser jeg hva jeg eier?</button></div>';
    return;
  }
  let h = '<p class="steg-nr">Steg ' + (s + 1) + " av 4: " + STEG_N[s] + '</p><div class="steg-bar" aria-hidden="true"><i style="width:' + ((s + 1) * 25) + '%"></i></div>';
  const hvor = '<button type="button" class="link-btn" data-steg="hjelp">Hvor finner jeg dette i banken min?</button>';
  if (s === 0) {
    h += '<h3 class="steg-sp">Hvor mye har du på sparekonto?</h3><p class="hint">Penger du sparer i banken. Ikke brukskontoen du betaler regninger fra. Har du ingen, skriv 0.</p>' +
      '<div class="money stor"><label class="vh" for="steg-konto">Sparekonto</label><input id="steg-konto" inputmode="numeric" autocomplete="off" value="' + tom(G.konto) + '"><span>kr</span></div>' +
      '<div class="steg-knapper"><button type="button" class="btn" data-steg="neste">Neste</button></div>' + hvor;
  } else if (s === 1 || s === 2) {
    const fond = s === 1, mine = G.ting.map((t, i) => [t, i]).filter(([t]) => stegFond(t.id) === fond), ord = fond ? "fond" : "aksje";
    if (G.valgt) {
      h += '<h3 class="steg-sp">Hva er «' + esc(G.valgt.navn) + '» verdt nå?</h3><p class="hint">Se etter «verdi» eller «markedsverdi» i banken. Ikke det du betalte.' + (G.valgt.sub && /\s/.test(G.valgt.sub) ? " " + esc(G.valgt.sub) + "." : "") + "</p>" +
        '<div class="money stor"><label class="vh" for="steg-kr">Verdi</label><input id="steg-kr" inputmode="numeric" autocomplete="off"><span>kr</span></div>' +
        '<div class="steg-knapper"><button type="button" class="btn" data-steg="legg" disabled>Legg til</button><button type="button" class="btn-2" data-steg="avbryt">Tilbake</button></div>' + hvor;
    } else {
      h += '<h3 class="steg-sp">' + (fond ? "Har du fond?" : "Har du aksjer?") + "</h3>" +
        (mine.length ? '<ul class="steg-liste">' + mine.map(([t, i]) => "<li><span>" + esc(t.navn) + "</span><b>" + kr(t.kr) + '</b><button type="button" class="x-btn" data-fjern="' + i + '" aria-label="Fjern ' + esc(t.navn) + '">×</button></li>').join("") + "</ul>" : "") +
        '<p class="hint">' + (mine.length ? "Har du flere? Skriv navnet på det neste." : fond ? "Skriv navnet på fondet, slik det står i banken. Har du ingen fond, trykk «Neste»." : "Skriv navnet på aksjen eller selskapet. Har du ingen aksjer, trykk «Neste».") + "</p>" +
        '<label class="lbl" for="steg-sok">Navnet på ' + (fond ? "fondet" : "aksjen") + '</label><input id="steg-sok" class="steg-sok" type="search" autocomplete="off" placeholder="' + (fond ? "For eksempel DNB Global Indeks" : "For eksempel Equinor") + '" value="' + esc(G.sok) + '">' +
        '<div id="steg-treff"></div><div class="steg-knapper"><button type="button" class="btn" data-steg="neste">' + (mine.length ? "Neste" : "Neste, jeg har ingen") + '</button><button type="button" class="btn-2" data-steg="tilbake">Tilbake</button></div>' + hvor;
    }
  } else {
    const sum = G.konto + G.ting.reduce((a, t) => a + t.kr, 0);
    h += '<h3 class="steg-sp">Ser dette riktig ut?</h3><ul class="steg-liste"><li><span>Sparekonto</span><b>' + kr(G.konto) + "</b></li>" + G.ting.map((t, i) => "<li><span>" + esc(t.navn) + "</span><b>" + kr(t.kr) + '</b><button type="button" class="x-btn" data-fjern="' + i + '" aria-label="Fjern ' + esc(t.navn) + '">×</button></li>').join("") + '<li class="sum"><span>Til sammen</span><b>' + kr(sum) + "</b></li></ul>" +
      (sum > 0 ? "" : '<p class="feil">Du har ikke skrevet inn noe ennå. Gå tilbake og legg inn det du eier.</p>') +
      '<p class="hint">Når du trykker «Vis resultatet», fylles «Det du eier i dag» ut, og du ser risikoen og hva du bør gjøre videre.</p>' +
      '<div class="steg-knapper"><button type="button" class="btn" data-steg="bruk"' + (sum > 0 ? "" : " disabled") + '>Vis resultatet</button><button type="button" class="btn-2" data-steg="tilbake">Tilbake</button></div>';
  }
  b.innerHTML = h; stegTreff();
  const f = b.querySelector("#steg-kr, #steg-sok, #steg-konto"); if (f) setTimeout(() => f.focus(), 30);
}
function stegTreff() {
  const el = $("#steg-treff"); if (!el || !G || G.valgt) return; const fond = G.s === 1, q = G.sok.trim();
  if (q.length < 2) { el.innerHTML = ""; return; }
  const l = stegKandidater(q, fond); let h = l.length ? '<div class="steg-treff">' + l.map((k, i) => '<button type="button" class="steg-valg" data-kand="' + i + '"><b>' + esc(k.navn) + "</b>" + (k.sub ? "<small>" + esc(k.sub) + "</small>" : "") + "</button>").join("") + "</div>" : "";
  if (fond) {
    const p = q.length >= 3 ? finnPapir(q, "", "") : null;
    if (p && p.kombi) h += '<p class="hint">Det ser ut som et kombinasjonsfond. Del beløpet: aksjedelen som «Globale aksjer» og resten som «Renter».</p>';
    h += '<p class="hint">' + (l.length ? "Står ikke fondet ditt her? Velg hva det ligner mest på:" : "Fondet står ikke med navn. Velg hva det ligner mest på (står i banken, ofte under «Om fondet»):") + '</p><div class="steg-treff">' + FOND_TYPER.map(([id, t]) => '<button type="button" class="steg-valg" data-type="' + id + '"><b>' + esc(t) + "</b><small>Regnes som " + esc(nm(id)) + "</small></button>").join("") + "</div>";
  } else h += (l.length ? "" : '<p class="hint">Ingen treff.</p>') + '<div class="steg-treff"><button type="button" class="steg-valg" data-annen="1"><b>Annen aksje på Oslo Børs</b><small>Står ikke aksjen her? Da regnes den som det norske markedet.</small></button></div>';
  el.innerHTML = h; el._k = l;
}
function stegBruk() {
  const m = new Map(); for (const t of G.ting) { if (!D.A.has(t.id) || !(t.kr > 0)) continue; const r = m.get(t.id) || { id: t.id, kr: 0 }; r.kr += t.kr; if (t.fond) r.fond = [...new Set([...(r.fond || []), ...t.fond])]; m.set(t.id, r); }
  H.cash = Math.max(0, G.konto || 0); H.example = false; H.rows = [...m.values()].map(r => fondNavn({ id: r.id, kr: Math.round(r.kr) }, r)); if (!H.rows.length) H.rows = [{ id: "", kr: 0 }];
  $("#steg").close(); G = null; if (location.hash !== "#sjekk") location.hash = "#sjekk";
  leggFerdig(); renderHoldInputs(); schedule(); setTimeout(tilResultat, 250);
}
function hjelpBind() {
  const knapp = $("#hjelp-knapp"), bar = $("#bottombar");
  const flytt = () => { knapp.style.bottom = bar && !bar.hidden ? (bar.offsetHeight + 12) + "px" : ""; };
  if (bar) { new MutationObserver(flytt).observe(bar, { attributes: true, attributeFilter: ["hidden"] }); addEventListener("resize", flytt); flytt(); }
  knapp.addEventListener("click", () => hjelpApne());
  document.addEventListener("click", e => { const b = e.target.closest("[data-hjelp]"); if (b) { e.preventDefault(); hjelpApne(b.dataset.hjelp); } });
  document.querySelectorAll("dialog.panel").forEach(d => { d.addEventListener("click", e => { if (e.target.closest("[data-lukk]") || e.target === d) d.close(); }); });
  const send = () => { const i = $("#hjelp-sp"), t = i.value.trim(); if (!t) return; i.value = ""; hjMelding(t, true); const h = hjSvar(t); if (h) hjVis(h); else { hjMelding("Jeg fant ikke et ferdig svar på det. Velg et av temaene under, eller spør banken din."); hjValg(HJ_TEMA.start.v); const l = $("#hjelp-logg"); l.scrollTop = l.scrollHeight; } };
  $("#hjelp-send").addEventListener("click", send);
  $("#hjelp-sp").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); send(); } });
  $("#hjelp-logg").addEventListener("click", e => { const b = e.target.closest("[data-hj]"); if (!b) return; hjMelding(b.textContent, true); hjVis(b.dataset.hj); });
  $("#hjelp-logg").addEventListener("input", e => { if (e.target.id === "hj-fondsok") hjFondSok(e.target.value); });
  $("#steg-start").addEventListener("click", stegStart);
  $("#legg-valg").addEventListener("click", e => { const b = e.target.closest("[data-legg]"); if (!b) return; const m = b.dataset.legg; if (leggMate === m) { leggMate = ""; leggVis(); return; } leggApne(m); const s = $("#legg-" + m); if (matchMedia("(max-width:920px)").matches) s.scrollIntoView({ block: "start", behavior: rolig() }); s.focus({ preventScroll: true }); });
  $("#legg-endre").addEventListener("click", () => { leggApne("skriv"); $("#legg-skriv").focus({ preventScroll: true }); if (matchMedia("(max-width:920px)").matches) $("#legg-skriv").scrollIntoView({ block: "start", behavior: rolig() }); });
  $("#hs-steg").addEventListener("click", () => { if (location.hash !== "#sjekk") location.hash = "#sjekk"; setTimeout(stegStart, 60); });
  document.addEventListener("click", e => { const b = e.target.closest("[data-ga]"); if (!b) return; const t = $(b.dataset.ga); if (t && t.tagName === "DETAILS") t.open = true; if (t) t.scrollIntoView({ block: "start", behavior: "smooth" }); });
  const sb = $("#steg-body");
  sb.addEventListener("input", e => {
    if (!G) return;
    if (e.target.id === "steg-konto") G.konto = parseKr(e.target.value);
    else if (e.target.id === "steg-sok") { G.sok = e.target.value; const fe = $("#steg-feil"); if (fe) fe.remove(); stegTreff(); }
    else if (e.target.id === "steg-kr") { const l = sb.querySelector('[data-steg="legg"]'); if (l) l.disabled = !(parseKr(e.target.value) > 0); }
  });
  sb.addEventListener("keydown", e => { if (e.key !== "Enter" || !G) return; const k = e.target.id === "steg-kr" ? sb.querySelector('[data-steg="legg"]') : e.target.id === "steg-konto" ? sb.querySelector('[data-steg="neste"]') : null; if (k && !k.disabled) { e.preventDefault(); k.click(); } });
  sb.addEventListener("click", e => {
    if (!G) return; const t = e.target.closest("button"); if (!t) return;
    if (t.dataset.kand != null) { const k = ($("#steg-treff")._k || [])[+t.dataset.kand]; if (k) { G.valgt = k; stegVis(); } return; }
    if (t.dataset.type) { G.valgt = { id: t.dataset.type, navn: G.sok.trim() || nm(t.dataset.type), fond: null, sub: "Regnes som " + nm(t.dataset.type) }; stegVis(); return; }
    if (t.dataset.annen) { G.valgt = { id: "ANNEN", navn: G.sok.trim() || nm("ANNEN"), fond: null, sub: "Regnes som det norske markedet" }; stegVis(); return; }
    if (t.dataset.fjern != null) { G.ting.splice(+t.dataset.fjern, 1); stegVis(); return; }
    const a = t.dataset.steg;
    if (a === "start") { G.intro = false; stegVis(); }
    else if (a === "neste") {
      if ((G.s === 1 || G.s === 2) && !G.valgt && G.sok.trim()) { const tr = $("#steg-treff"); if (tr && !$("#steg-feil")) tr.insertAdjacentHTML("beforebegin", '<p class="feil" id="steg-feil" role="alert">Du har skrevet «' + esc(G.sok.trim()) + '», men ikke valgt det ennå. Trykk på riktig navn i listen under, så kommer det med. Vil du hoppe over det, tøm feltet og trykk «Neste».</p>'); return; }
      G.s = Math.min(3, G.s + 1); G.sok = ""; G.valgt = null; stegVis(); }
    else if (a === "tilbake") { G.s = Math.max(0, G.s - 1); G.sok = ""; G.valgt = null; stegVis(); }
    else if (a === "avbryt") { G.valgt = null; stegVis(); }
    else if (a === "legg") { const v = parseKr($("#steg-kr").value); if (!(v > 0)) return; G.ting.push({ id: G.valgt.id, kr: v, navn: G.valgt.navn, fond: G.valgt.fond }); G.valgt = null; G.sok = ""; stegVis(); }
    else if (a === "bruk") stegBruk();
    else if (a === "hjelp") hjelpApne("finn");
  });
  $("#steg").addEventListener("close", () => { G = null; });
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
  hjelpBind();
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
  document.addEventListener("click", e => { const b = e.target.closest("[data-kilde-bytt]"); if (!b) return; H.kilde = "konto"; H.flytt = Math.max(0, +b.dataset.kr || 0); $("#hold-mnd").value = tom(H.flytt); schedule(); setTimeout(() => $("#h-buy-title").scrollIntoView({ behavior: "smooth", block: "start" }), 60); });
  $("#hold-kilde").addEventListener("click", e => { const b = e.target.closest("[data-kilde]"); if (!b) return; H.kilde = b.dataset.kilde; $("#hold-mnd").value = ""; schedule(); });
  $("#h-steg").addEventListener("click", e => { const b = e.target.closest("[data-flytt]"); if (!b) return; H.kilde = "konto"; H.flytt = +b.dataset.flytt; $("#hold-mnd").value = tom(H.flytt); schedule(); $("#h-buy-title").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
  $("#hold-kort").addEventListener("click", e => { if (e.target.id === "hold-kort-go") { leggFerdig(); $("#h-neste").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); $("#h-neste-t").setAttribute("tabindex", "-1"); $("#h-neste-t").focus({ preventScroll: true }); } });
  $("#hold-kont").addEventListener("click", e => { if (e.target.id === "hold-kont-x") { H.kont = 0; renderHoldInputs(); schedule(); } });
  $("#hold-rows").addEventListener("input", e => { const i = e.target.dataset.i; if (i == null || e.target.tagName !== "INPUT") return; H.rows[+i].kr = parseKr(e.target.value); scheduleSoon(); });
  $("#hold-rows").addEventListener("change", e => { const i = e.target.dataset.i; if (i == null || e.target.tagName !== "SELECT") return; H.rows[+i].id = e.target.value; if (!$("#hold-velg").hidden) { velg.delete(e.target.value); renderVelger(); } schedule(); });
  $("#hold-rows").addEventListener("focusout", e => { const i = e.target.dataset.i; if (i != null && e.target.tagName === "INPUT" && H.rows[+i]) e.target.value = tom(H.rows[+i].kr); });
  $("#hold-rows").addEventListener("click", e => { const b = e.target.closest("[data-del]"); if (!b) return; H.rows.splice(+b.dataset.del, 1); H.example = false; renderHoldInputs(); schedule(); });
  for (const id of ["#imp-velg", "#imp-mer"]) $(id).addEventListener("click", () => { $("#imp-fil").value = ""; $("#imp-fil").click(); });
  $("#imp-filer").addEventListener("click", e => { const b = e.target.closest("[data-fil]"); if (!b) return; const f = impByggOpp(impFiler.filter((x, i) => i !== +b.dataset.fil)); impFeil(f); (imp ? $("#imp-mer") : $("#imp-velg")).focus(); });
  $("#imp-fil").addEventListener("change", e => { if (D) impLes([...e.target.files]); });
  $("#imp-avbryt").addEventListener("click", () => { const lim = imp && imp.lim; impLukk(); impFeil(""); leggApne(lim ? "lim" : "fil"); $(lim ? "#lim-tekst" : "#imp-velg").focus(); });
  $("#lim-les").addEventListener("click", limStart);
  $("#lim-tekst").addEventListener("paste", () => setTimeout(() => { if ($("#lim-tekst").value.trim()) limStart(); }, 0));
  $("#lim-tekst").addEventListener("input", () => { $("#lim-err").hidden = true; });
  $("#imp-bruk").addEventListener("click", () => { if (imp) impBruk(); });
  $("#imp-rader").addEventListener("input", e => { const i = e.target.dataset.kr; if (imp && i != null) { imp.rader[+i].kr = parseKr(e.target.value); imp.rader[+i].egen = true; impStatus(); } });
  $("#imp-rader").addEventListener("change", e => { if (!imp) return; const d = e.target.dataset; if (d.med != null) imp.rader[+d.med].med = e.target.checked; else if (d.valg != null) { const x = imp.rader[+d.valg]; x.id = e.target.value; x.gjett = false; x.egen2 = D.A.has(x.id); x.sjekk = prisSjekk(x); if (x.egen2) x.fond = D.A.get(x.id).t !== "aksje"; if (!x.egen) { impVerdi(x); } renderImp(); { const n = +d.valg, s = $('#imp-rader [data-valg="' + n + '"]'); if (s) s.focus(); } } else if (e.target.id === "imp-spare") { imp.medSpare = e.target.checked; impStatus(); } else if (e.target.id === "imp-kont") imp.medKont = e.target.checked; impStatus(); });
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
    const t = L.find(x => x[1] >= r - 0.0005), topp = L.reduce((a, b) => b[1] > a[1] + 0.0005 ? b : a), bunn = L.reduce((a, b) => b[1] < a[1] ? b : a);
    if (topp[1] - bunn[1] < 0.002) { H.risiko = topp[0]; msg.innerHTML = "Med «" + KJOP_TYPER[kjopType()] + "» gir siden rundt <b>" + pct(topp[1], 1) + "</b> i snitt per år uansett her" + (kjopType() !== "fond" ? ". Velg «Bare fond» for å se andre tall." : "."); msg.hidden = false; schedule(); return; }
    if (!t) { H.risiko = topp[0]; msg.innerHTML = "<b>Så mye gir ikke siden med «" + KJOP_TYPER[kjopType()] + "».</b> Det høyeste er rundt " + pct(topp[1], 1) + " i snitt per år, med risiko " + topp[0] + "."; }
    else { H.risiko = t[0]; const lavest = L.reduce((a, b) => b[1] < a[1] ? b : a); msg.innerHTML = (t === lavest && t[1] > r + 0.005 ? "<b>Så lite gir ikke siden med «" + KJOP_TYPER[kjopType()] + "».</b> Det laveste er rundt <b>" + pct(t[1], 1) + "</b> i snitt per år, med risiko <b>" + t[0] + "</b>." : "Rundt <b>" + pct(t[1], 1) + "</b> i snitt per år gir risiko <b>" + t[0] + "</b>.") + " Det er et regneeksempel ut fra historien, ikke et løfte."; }
    msg.hidden = false; schedule();
  };
  $("#h-avk-go").addEventListener("click", avkVelg);
  // Hva nye penger går til
  $("#h-kjop").addEventListener("click", e => { const b = e.target.closest("[data-kjop]"); if (!b) return; H.kjop = b.dataset.kjop; $("#h-velg-msg").hidden = true; schedule(); });
  $("#h-velg-msg").addEventListener("click", e => { const b = e.target.closest("[data-kjop-bytt]"); if (!b) return; H.kjop = b.dataset.kjopBytt; H.risiko = +b.dataset.k; $("#h-velg-msg").hidden = true; schedule(); });
  // Sparemål med det du eier
  $("#h-maal-kr").addEventListener("input", e => { H.maalKr = parseKr(e.target.value); scheduleSoon(); });
  // Legge om alt nå
  const omTall = (s, maks) => { const n = Number(String(s).replace(/\s/g, "").replace(",", ".").replace(/[^\d.]/g, "")); return isFinite(n) ? clamp(n, 0, maks) : 0; };
  // «Se hva det koster»: åpner kalkulatoren med riktig tall
  document.addEventListener("click", e => { const b = e.target.closest("[data-om-gaa]"); if (!b) return; H.omRisiko = +b.dataset.omGaa; if (KJOP_TYPER[b.dataset.omType]) H.kjop = b.dataset.omType; $("#h-velg-msg").hidden = true; $("#h-om-d").open = true; schedule(); setTimeout(() => $("#h-om-t").scrollIntoView({ behavior: "smooth", block: "start" }), 60); });
  $("#h-om-velg").addEventListener("click", e => { const b = e.target.closest("[data-om-risiko]"); if (!b) return; const k = +b.dataset.omRisiko; H.omRisiko = H.omRisiko === k ? null : k; schedule(); });
  for (const [f, key, maks] of [["#h-om-kr", "omKr", 1e5], ["#h-om-pst", "omPst", 5], ["#h-om-fond", "omFond", 1e5], ["#h-om-gev", "omGev", 1e9]]) $(f).addEventListener("input", e => { H[key] = key === "omGev" ? parseKr(e.target.value) : omTall(e.target.value, maks); scheduleSoon(); });
  $("#h-maal-ar").addEventListener("input", e => { H.maalAr = clamp(Math.round(parseKr(e.target.value)), 0, 50); scheduleSoon(); });
  $("#h-maal-kr").addEventListener("blur", e => { e.target.value = tom(H.maalKr); });
  $("#h-maal-ar").addEventListener("blur", e => { e.target.value = tom(H.maalAr); });
  $("#h-maal-alle").addEventListener("toggle", () => schedule());
  $("#h-maal-tab").addEventListener("click", e => { const b = e.target.closest("[data-maal-risiko]"); if (!b) return; H.risiko = +b.dataset.maalRisiko; $("#h-velg-msg").hidden = true; schedule(); $("#h-neste").scrollIntoView({ block: "start", behavior: "smooth" }); });
  $("#h-avk").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); avkVelg(); } });
  $("#h-velg").addEventListener("click", e => {
    const b = e.target.closest("[data-risiko]"); if (!b) return; const k = +b.dataset.risiko, msg = $("#h-velg-msg");
    if (b.getAttribute("aria-disabled") === "true") { msg.hidden = false; const an = k > 6 || !nesteArgs ? [] : Object.keys(KJOP_TYPER).filter(t => t !== kjopType() && naaBar(...nesteArgs, t).has(k));
      msg.innerHTML = "<b>Det går ikke: " + k + " kan du ikke nå med det du eier og «" + KJOP_TYPER[kjopType()] + "».</b> " + esc((b.dataset.hvorfor || "").replace(/ Velg «Bare aksjer» eller «Fond og aksjer» over for å se om det går\./, an.length ? "$&" : " Det går ikke med «Bare aksjer» eller «Fond og aksjer» heller.")) + (an.length ? ' <span class="kjop-bytt">Det går med: ' + an.map(t => '<button type="button" class="btn-2" data-kjop-bytt="' + t + '" data-k="' + k + '">' + esc(KJOP_TYPER[t]) + "</button>").join(" ") + "</span>" : "") + omSalgTekst(k);
      document.querySelectorAll("#h-steg .gra-tips").forEach(x => x.hidden = true); if (H.risiko != null) { H.risiko = null; schedule(); } return; }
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
    shareMsg("Planen fra koden er lagt inn" + (SHARE_AMT.some(k => k in o) ? ", med beløpene." : ". Beløpene dine er ikke endret.") + " Trykk «Lag plan» for å se den.");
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
  } else { remember = false; forget(); privacyStatus("Tallene huskes ikke lenger. Det som var lagret, er slettet." + (mpWhere === "lokal" && MP ? " Lekepengene fra i dag har egen lagring og står til du trykker «Slett porteføljen» eller «Slett alt fra denne enheten»." : "")); }
  document.querySelectorAll("[data-remember]").forEach(c => { c.checked = remember; });
});
document.addEventListener("click", e => {
  if (e.target.closest("[data-wipe]")) {
    const minLokal = mpWhere === "lokal" && !!MP; forget(true); remember = false; if (minLokal && D) renderMin();
    S = copy(DEFAULTS); H = copy(EMPTY_HOLD); L = copy(LDEF); testAns = []; res = null; impLukk(); impFeil("");
    if (D) { sanitize(); syncInputs(); renderHoldInputs(); if (!$("#risktest").hidden) renderTest(); }
    renderPrivacy(); privacyStatus("Alt er slettet fra denne enheten." + (minLokal ? " Lekepengene fra i dag er også slettet." : "") + (mpWhere === "konto" && MP ? " Lekepengene i Claude-kontoen er ikke slettet; det gjør du med «Slett porteføljen» der." : "")); schedule();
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
  if (!Array.isArray(H.rows)) H.rows = []; H.rows = H.rows.filter(r => r && (r.id === "" || D.A.has(r.id))).map(r => fondNavn({ id: r.id, kr: Math.max(0, +r.kr || 0) }, r)); H.cash = Math.max(0, +H.cash || 0); H.kont = Math.max(0, +H.kont || 0); H.kilde = H.kilde === "konto" ? "konto" : "ny"; H.flytt = H.flytt == null || !isFinite(+H.flytt) ? null : Math.max(0, +H.flytt); H.mnd = H.mnd == null || !isFinite(+H.mnd) ? null : Math.max(0, +H.mnd); H.risiko = [1, 2, 3, 4, 5, 6, 7].includes(H.risiko) ? H.risiko : null; H.kjop = ["fond", "aksje", "begge"].includes(H.kjop) ? H.kjop : "fond"; H.omKr = clamp(+H.omKr || 0, 0, 1e5); H.omPst = clamp(+H.omPst || 0, 0, 5); H.omFond = clamp(+H.omFond || 0, 0, 1e5); H.omGev = clamp(Math.round(+H.omGev || 0), 0, 1e9); H.omRisiko = [1, 2, 3, 4, 5, 6].includes(H.omRisiko) ? H.omRisiko : null; H.maalKr = clamp(Math.round(+H.maalKr || 0), 0, 1e9); H.maalAr = clamp(Math.round(+H.maalAr || 0), 0, 50);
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
  try { if ((H.cash || 0) + (H.kont || 0) + H.rows.reduce((s, r) => s + (r && r.id && r.kr > 0 ? r.kr : 0), 0) > 0) leggLukket = true; if (H.maalKr > 0) $("#h-maal-d").open = true; syncInputs(); route(); } catch (e) { S = copy(DEFAULTS); H = copy(EMPTY_HOLD); L = copy(LDEF); syncInputs(); route(); }   // siste utvei: start med tomme felt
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

