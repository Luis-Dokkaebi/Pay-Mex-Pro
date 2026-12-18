/*!
 * PAY MEX FINANCE · finance-n4-core.js
 * Núcleo puro (sin DOM) del motor de orquestación: grafo, pasos, fases, economía,
 * QUBO/QAOA simulado y VaR histórico. Se prueba con `node --test tests/finance-n4.test.mjs`.
 * Copia idéntica en Pay-Mex-Pro, YC-Pay-Mex y PayMexFounder (fuente: Pay-Mex-Pro/n4).
 *
 * Reglas: todo dato es SIMULACIÓN salvo que diga HECHO con evidencia; ningún cálculo
 * llama a APIs externas ni mueve dinero.
 */
(function (root) {
  "use strict";

  const TAGS = ["HECHO", "HIPÓTESIS", "SIMULACIÓN", "RIESGO"];
  const SQUASH = 0.8;
  const rad = (d) => (d * Math.PI) / 180;

  /** PRNG determinista (xorshift32): mismas semillas, mismos resultados. */
  function rng(seed) {
    let s = (seed >>> 0) || 0x9e3779b9;
    return () => {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  const isActive = (ag) => Boolean(ag && ag[3]);

  /* ===================== GRAFO ===================== */
  /** Agente: [código, nombre, misión, salida (vacía = nodo ambiente), etiqueta, permiso]. */
  function layout(sc) {
    const nodes = [];
    const links = [];
    const k = sc.hubs.length;
    nodes.push({ id: sc.master.code, label: sc.master.label, kind: "master", x: 0, y: 0, r: 27 });
    const rHub = 152;
    const rOut = 292;
    const gap = 12;
    const bottom = 64;
    const sizes = sc.hubs.map((hb) => Math.max(1, hb.agents.length));
    const total = sizes.reduce((a, b) => a + b, 0);
    let cursor = 90 + bottom / 2;
    sc.hubs.forEach((hb, i) => {
      const span = ((360 - bottom - (k - 1) * gap) * sizes[i]) / total;
      const a = cursor + span / 2;
      const from = cursor;
      cursor += span + gap;
      nodes.push({ id: hb.code, label: hb.label, kind: "hub", owner: hb.owner, hub: hb.code, x: rHub * Math.cos(rad(a)), y: rHub * Math.sin(rad(a)) * SQUASH, r: 19, ang: a });
      links.push({ a: sc.master.code, b: hb.code, kind: "core" });
      const n = hb.agents.length;
      hb.agents.forEach((ag, j) => {
        const aa = from + (span * (j + 0.5)) / n;
        nodes.push({ id: ag[0], label: ag[1], kind: isActive(ag) ? "agent" : "amb", hub: hb.code, ag, ang: aa, x: rOut * Math.cos(rad(aa)), y: rOut * Math.sin(rad(aa)) * SQUASH, r: 10.5 });
        links.push({ a: hb.code, b: ag[0], kind: "spoke" });
      });
    });
    const ctrl = [["VAL", sc.validador || "Validador independiente", "val", -110], ["HUM", "Aprobación humana", "gate", 0], ["AUD", "Ledger + auditoría", "aud", 110]];
    ctrl.forEach(([id, label, kind, dx]) => nodes.push({ id, label, kind, x: dx, y: 196, r: 13 }));
    links.push({ a: sc.master.code, b: "VAL", kind: "core" }, { a: "VAL", b: "HUM", kind: "core" }, { a: "HUM", b: "AUD", kind: "core" });
    const ext = sc.externos || [];
    ext.forEach(([id, label, to], i) => {
      const a = (360 / ext.length) * i + 180 / ext.length - 90;
      nodes.push({ id, label, kind: "ext", x: 405 * Math.cos(rad(a)), y: 390 * Math.sin(rad(a)) * SQUASH, r: 11 });
      if (to) links.push({ a: to, b: id, kind: "ext" });
    });
    return { nodes, links };
  }

  /* ===================== PASOS Y FASES ===================== */
  function steps(sc) {
    const out = [];
    sc.hubs.forEach((hb) => hb.agents.forEach((ag) => {
      if (!isActive(ag)) return;
      out.push({ node: ag[0], hub: hb.code, phase: hb.code, code: ag[0], name: ag[1], mision: ag[2], text: ag[3], tag: TAGS.includes(ag[4]) ? ag[4] : "SIMULACIÓN", perm: ag[5] || "Solo lectura y borrador" });
    }));
    out.push({ node: "VAL", hub: null, phase: "VAL", code: "VAL", name: sc.validador || "Validador independiente", mision: "Recalcula y contrasta cada salida con su fuente", text: sc.validacion || "Validador recalcula cifras y fuentes: sin discrepancias materiales.", tag: "HECHO", perm: "Lectura total, sin escritura" });
    out.push({ node: "HUM", hub: null, phase: "HUM", code: "HUM", name: "Aprobación humana", mision: "Decide si la propuesta avanza", text: sc.gate || "Propuesta queda en PROPUESTO: requiere aprobación humana.", tag: "HECHO", perm: "Aprobar o rechazar; nunca automático", gate: true });
    out.push({ node: "AUD", hub: null, phase: "AUD", code: "AUD", name: "Cierre y auditoría", mision: "Sella evidencia en bitácora encadenada", text: sc.cierre || "Evidencia sellada con hash encadenado (simulado).", tag: "SIMULACIÓN", perm: "Solo agregar (append-only)" });
    return out;
  }

  function phases(sc) {
    const list = sc.hubs.map((hb) => ({ id: hb.code, nombre: hb.label, owner: hb.owner || "Agentes", total: hb.agents.filter(isActive).length }));
    list.push({ id: "VAL", nombre: "Validación", owner: "Validador", total: 1 }, { id: "HUM", nombre: "Aprobación", owner: "Humano", total: 1 }, { id: "AUD", nombre: "Cierre", owner: "Ledger", total: 1 });
    return list;
  }

  function tally(stepList, upto) {
    const t = { HECHO: 0, "HIPÓTESIS": 0, "SIMULACIÓN": 0, RIESGO: 0 };
    stepList.slice(0, upto).forEach((s) => { t[s.tag] += 1; });
    return t;
  }

  /* ===================== ECONOMÍA (SIMULACIÓN) ===================== */
  /** e = { cuentas, arpa (USD/mes), cac (USD), margen (0–1), churn (0–1 mensual) } */
  function econ(e) {
    const mrr = e.cuentas * e.arpa;
    const gp = e.arpa * e.margen;
    const payback = gp > 0 ? e.cac / gp : Infinity;
    const ltv = e.churn > 0 ? gp / e.churn : null;
    return { mrr, arr: mrr * 12, gp, payback, ltv, ltvcac: ltv !== null && e.cac > 0 ? ltv / e.cac : null };
  }

  function sensitivity(e) {
    return [
      ["Caso", e],
      ["CAC +30%", { ...e, cac: e.cac * 1.3 }],
      ["Cancelación ×1.5", { ...e, churn: e.churn * 1.5 }],
      ["Conversión −30% (cuentas)", { ...e, cuentas: Math.round(e.cuentas * 0.7) }],
      ["Ciclo de venta +50% (cuentas al cierre −25%)", { ...e, cuentas: Math.round(e.cuentas * 0.75) }],
    ].map(([label, x]) => ({ label, ...econ(x) }));
  }

  /* ===================== QUBO / QAOA (SIMULACIÓN) ===================== */
  /** p = { mu:[n], cov:[n][n], lambda, K, P } — maximizar mu·x − λ xᵀΣx con Σx = K. */
  function objective(p, x) {
    let o = 0;
    for (let i = 0; i < x.length; i++) {
      if (!x[i]) continue;
      o += p.mu[i];
      for (let j = 0; j < x.length; j++) if (x[j]) o -= p.lambda * p.cov[i][j];
    }
    return o;
  }
  const card = (x) => x.reduce((a, b) => a + b, 0);
  const energy = (p, x) => -objective(p, x) + p.P * (card(x) - p.K) ** 2;
  const bits = (z, n) => Array.from({ length: n }, (_, i) => (z >> i) & 1);

  /** Línea base clásica fuerte: enumeración exacta (n ≤ 20). */
  function exact(p) {
    const n = p.mu.length;
    let best = null;
    for (let z = 0; z < 1 << n; z++) {
      const x = bits(z, n);
      if (card(x) !== p.K) continue;
      const o = objective(p, x);
      if (!best || o > best.obj) best = { x, obj: o, z };
    }
    return best;
  }

  /** Recocido simulado clásico sobre la misma QUBO (heurística, no garantiza óptimo). */
  function anneal(p, seed, iters = 1500) {
    const n = p.mu.length;
    const r = rng(seed);
    let x = Array.from({ length: n }, () => (r() < p.K / n ? 1 : 0));
    let e = energy(p, x);
    let best = { x: x.slice(), e };
    for (let t = 0; t < iters; t++) {
      const T = 2 * (1 - t / iters) + 1e-3;
      const i = Math.floor(r() * n);
      const y = x.slice(); y[i] ^= 1;
      const ey = energy(p, y);
      if (ey < e || r() < Math.exp((e - ey) / T)) { x = y; e = ey; }
      if (e < best.e) best = { x: x.slice(), e };
    }
    return { x: best.x, obj: objective(p, best.x), feasible: card(best.x) === p.K };
  }

  /** QAOA p=1 en simulador de vector de estado (2^n amplitudes). Búsqueda en rejilla de (γ, β). */
  function qaoa(p, opts = {}) {
    const n = p.mu.length;
    const N = 1 << n;
    const E = new Float64Array(N);
    let lo = Infinity; let hi = -Infinity;
    for (let z = 0; z < N; z++) { E[z] = energy(p, bits(z, n)); lo = Math.min(lo, E[z]); hi = Math.max(hi, E[z]); }
    const norm = (z) => (E[z] - lo) / (hi - lo || 1);
    const run = (g, b) => {
      const re = new Float64Array(N).fill(1 / Math.sqrt(N));
      const im = new Float64Array(N);
      for (let z = 0; z < N; z++) { const ph = -g * norm(z) * 2 * Math.PI; const c = Math.cos(ph); const s = Math.sin(ph); const a = re[z]; re[z] = a * c; im[z] = a * s; }
      const cb = Math.cos(b); const sb = Math.sin(b);
      for (let q = 0; q < n; q++) {
        const m = 1 << q;
        for (let z = 0; z < N; z++) {
          if (z & m) continue;
          const w = z | m;
          const ar = re[z]; const ai = im[z]; const br = re[w]; const bi = im[w];
          re[z] = cb * ar + sb * bi; im[z] = cb * ai - sb * br;
          re[w] = cb * br + sb * ai; im[w] = cb * bi - sb * ar;
        }
      }
      const pr = new Float64Array(N);
      let exp = 0;
      for (let z = 0; z < N; z++) { pr[z] = re[z] * re[z] + im[z] * im[z]; exp += pr[z] * E[z]; }
      return { pr, exp };
    };
    const G = opts.gSteps || 20; const B = opts.bSteps || 12;
    let best = null;
    for (let i = 1; i <= G; i++) for (let j = 1; j <= B; j++) {
      const g = i / G; const b = (j / B) * (Math.PI / 2);
      const r = run(g, b);
      if (!best || r.exp < best.exp) best = { g, b, ...r };
    }
    const opt = exact(p);
    let pFeas = 0;
    for (let z = 0; z < N; z++) if (card(bits(z, n)) === p.K) pFeas += best.pr[z];
    const r = rng(opts.seed || 7);
    const shots = opts.shots || 64;
    let sampled = null;
    for (let s = 0; s < shots; s++) {
      let u = r(); let z = 0;
      for (; z < N - 1; z++) { u -= best.pr[z]; if (u <= 0) break; }
      const x = bits(z, n);
      if (card(x) !== p.K) continue;
      const o = objective(p, x);
      if (!sampled || o > sampled.obj) sampled = { x, obj: o };
    }
    return { gamma: best.g, beta: best.b, pOpt: best.pr[opt.z], pFeas, uniformOpt: 1 / N, sampled, shots, evals: G * B };
  }

  /* ===================== RIESGO (SIMULACIÓN) ===================== */
  /** Serie sintética de rendimientos diarios en puntos base (enteros), con colas gruesas. */
  function syntheticReturnsBps(seed, days, volBps) {
    const r = rng(seed);
    const out = [];
    for (let d = 0; d < days; d++) {
      let g = 0;
      for (let i = 0; i < 12; i++) g += r();
      g -= 6;
      const shock = r() < 0.02 ? (r() < 0.5 ? -1 : 1) * 3.5 : 1;
      out.push(Math.round(g * volBps * shock));
    }
    return out;
  }

  /** VaR / ES históricos. Devuelve pérdidas positivas en bps; dinero en centavos enteros. */
  function historicalVaR(retBps, conf, valueCents) {
    const s = retBps.slice().sort((a, b) => a - b);
    const tail = Math.max(1, Math.floor((1 - conf) * s.length));
    const varBps = -s[tail - 1];
    const es = -s.slice(0, tail).reduce((a, b) => a + b, 0) / tail;
    const cents = (bps) => Math.floor((valueCents * Math.round(bps)) / 10000);
    return { varBps, esBps: Math.round(es), varCents: cents(varBps), esCents: cents(es), n: s.length, tail };
  }

  const api = { TAGS, rng, layout, steps, phases, tally, econ, sensitivity, objective, energy, exact, anneal, qaoa, syntheticReturnsBps, historicalVaR, isActive };
  root.FinanceN4Core = api;
})(typeof window !== "undefined" ? window : globalThis);
