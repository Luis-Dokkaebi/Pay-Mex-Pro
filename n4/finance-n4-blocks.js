/*!
 * PAY MEX FINANCE · finance-n4-blocks.js — secciones editoriales y herramientas interactivas.
 * Tipos: text, tags, cards, table, timeline, layers, code, econ, founder, qubo, risk, geo, scorecard.
 * Copia idéntica en los tres repositorios. Todo cálculo es local y etiquetado.
 */
(function () {
  "use strict";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tag = (t) => `<span class="tag ${esc(t)}">${esc(t)}</span>`;
  const usd = (n) => (n === null || !isFinite(n) ? "n/d" : `$${Math.round(n).toLocaleString("en-US")}`);
  const num = (n, d = 1) => (n === null || !isFinite(n) ? "n/d" : Number(n).toFixed(d));
  const cents = (c) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* almacenamiento no disponible: el mapa sigue funcionando en memoria */ } },
  };

  const R = {
    text: (b) => `<div class="letter" style="font-size:17px">${b.parrafos.map((p) => `<p>${esc(p)}</p>`).join("")}</div>`,
    tags: (b) => `<div class="grid2">${b.items.map(([t, h, p]) => `<div class="card">${tag(t)}<h3>${esc(h)}</h3>${p ? `<p>${esc(p)}</p>` : ""}</div>`).join("")}</div>`,
    cards: (b) => `<div class="${b.cols === 2 ? "grid2" : "grid3"}">${b.items.map(([h, p, t]) => `<div class="card">${t ? tag(t) : ""}<h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join("")}</div>`,
    table: (b) => `<div class="tblw"><table class="tbl"><thead><tr>${b.cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c, k) => `<td>${k === (b.tagCol ?? -1) ? tag(c) : esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${b.nota ? `<p class="note">${esc(b.nota)}</p>` : ""}`,
    timeline: (b) => `<div class="tl">${b.items.map(([p, h, d, r]) => `<div class="it"><span class="p">${esc(p)}</span><b>${esc(h)}</b><span class="muted">${esc(d)}</span>${r ? `<br><span class="warn" style="font-size:12.5px">Riesgo: ${esc(r)}</span>` : ""}</div>`).join("")}</div>`,
    layers: (b) => `<div class="layers">${b.capas.map(([n, its, core]) => `<div class="layer ${core ? "core" : ""}"><b>${esc(n)}</b><div class="its">${its.map((i) => `<span>${esc(i)}</span>`).join("")}</div></div>`).join("")}</div>${b.nota ? `<p class="note">${esc(b.nota)}</p>` : ""}`,
    code: (b) => `<pre class="code"><code>${esc(b.body)}</code></pre>${b.nota ? `<p class="note">${esc(b.nota)}</p>` : ""}`,
  };

  /* -------- economía editable: conservador / base / favorable + sensibilidad -------- */
  function econ(el, b, ctx) {
    const keys = Object.keys(b.escenarios);
    let cur = b.inicial || keys[Math.min(1, keys.length - 1)];
    const vals = JSON.parse(JSON.stringify(b.escenarios));
    const fields = [["cuentas", "Cuentas pagadoras", 1], ["arpa", "ARPA USD/mes", 1], ["cac", "CAC USD", 1], ["margen", "Margen bruto %", 100], ["churn", "Cancelación mensual %", 100]];
    const draw = () => {
      const e = vals[cur];
      const r = ctx.core.econ(e);
      const sens = ctx.core.sensitivity(e);
      el.innerHTML = `<div class="segtabs">${keys.map((k) => `<button data-k="${k}" aria-pressed="${k === cur}">${esc(k)}</button>`).join("")}<span class="tag SIMULACIÓN" style="align-self:center">SIMULACIÓN — NO SON RESULTADOS</span></div>
        <div class="form">${fields.map(([f, l, m]) => `<label>${esc(l)}<input type="number" step="any" min="0" data-f="${f}" data-m="${m}" value="${+(e[f] * m).toFixed(2)}"></label>`).join("")}</div>
        <div class="out">
          <div><small>MRR</small><b>${usd(r.mrr)}</b><em>cuentas × ARPA</em></div>
          <div><small>ARR proyectado</small><b>${usd(r.arr)}</b><em>MRR × 12 · no contratado</em></div>
          <div><small>Utilidad bruta / cuenta / mes</small><b>${usd(r.gp)}</b><em>ARPA × margen</em></div>
          <div><small>CAC payback</small><b>${num(r.payback)} m</b><em>CAC ÷ utilidad bruta mensual</em></div>
          <div><small>LTV</small><b>${usd(r.ltv)}</b><em>utilidad bruta ÷ cancelación (si es estable)</em></div>
          <div><small>LTV / CAC</small><b>${num(r.ltvcac)}×</b><em>${r.ltvcac !== null && r.ltvcac < 3 ? "debajo de 3×: revisar" : "supuesto, sin cohortes"}</em></div>
        </div>
        <div class="tblw" style="margin-top:14px"><table class="tbl"><thead><tr><th>Sensibilidad</th><th>ARR</th><th>Payback</th><th>LTV/CAC</th></tr></thead><tbody>
        ${sens.map((s) => `<tr><td>${esc(s.label)}</td><td>${usd(s.arr)}</td><td>${num(s.payback)} m</td><td>${num(s.ltvcac)}×</td></tr>`).join("")}</tbody></table></div>
        <p class="note">${esc(b.nota || "Estos valores son hipótesis para modelar el negocio; no representan desempeño observado. ARR no incluye GMV, volumen procesado, AUM ni ahorro del cliente.")}</p>`;
    };
    el.addEventListener("click", (e) => { const t = e.target.closest("[data-k]"); if (t) { cur = t.dataset.k; draw(); } });
    el.addEventListener("change", (e) => {
      const i = e.target.closest("[data-f]"); if (!i) return;
      const v = Math.max(0, Number(i.value) || 0) / Number(i.dataset.m);
      vals[cur] = { ...vals[cur], [i.dataset.f]: i.dataset.f === "margen" || i.dataset.f === "churn" ? Math.min(v, 1) : v };
      draw();
    });
    draw();
  }

  /* -------- mapa del fundador: estados editables, Completado exige evidencia -------- */
  function founder(el, b, ctx) {
    const key = `pmx-fm:${ctx.site.repo}:${ctx.sc.id}`;
    const saved = store.get(key, {});
    const ESTADOS = b.estados || ["No iniciado", "En curso", "Validación", "Completado"];
    const FIN = b.final || "Completado";
    const FALLBACK = b.fallback || "Validación";
    const VIVOS = b.vivos || ["En curso", "Validación"];
    const st = b.etapas.map((e, k) => ({ ...e, ...(saved[k] || {}) }));
    const draw = () => {
      const done = st.filter((s) => s.estado === FIN).length;
      el.innerHTML = `<div class="out" style="margin-top:0"><div><small>Hitos con evidencia</small><b>${done}/${st.length}</b><em>solo cuenta "${esc(FIN)}" con evidencia escrita</em></div>
        <div><small>En curso / validación</small><b>${st.filter((s) => VIVOS.includes(s.estado)).length}</b><em>trabajo vivo</em></div>
        <div><small>Siguiente hito</small><b style="font-size:16px">${esc((st.find((s) => s.estado !== FIN) || {}).titulo || "—")}</b><em>en orden de la secuencia</em></div></div>
        <div class="progbar"><i style="width:${Math.round((done / st.length) * 100)}%"></i></div>
        <div class="fm">${st.map((s, k) => `<div class="st" data-e="${esc(s.estado === FIN ? "Completado" : VIVOS[0] === s.estado ? "En curso" : VIVOS[1] === s.estado ? "Validación" : s.estado)}"><div class="num">${esc(s.n ?? k)}</div><div class="body">
          <div class="hd"><b>${esc(s.titulo)}</b>
            <label class="sr" for="fm-e-${k}">Estado</label><select id="fm-e-${k}" data-k="${k}" data-f="estado">${ESTADOS.map((x) => `<option ${x === s.estado ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
            <label class="sr" for="fm-d-${k}">Fecha objetivo</label><input id="fm-d-${k}" type="date" data-k="${k}" data-f="fecha" value="${esc(s.fecha || "")}"></div>
          <div class="grid">
            <div><span>EVIDENCIA REQUERIDA</span>${esc(s.evidencia)}</div><div><span>RESPONSABLE</span>${esc(s.responsable)}</div>
            <div><span>MÉTRICA DE SALIDA</span>${esc(s.metrica)}</div><div><span>RIESGO PRINCIPAL</span>${esc(s.riesgo)}</div>
            <div><span>PRÓXIMA ACCIÓN</span>${esc(s.accion)}</div><div><span>DEPENDENCIAS</span>${esc(s.deps || "Etapa anterior")}</div>
          </div>
          <div class="grid"><div style="grid-column:1/-1"><span>EVIDENCIA REGISTRADA (OBLIGATORIA PARA COMPLETAR)</span><input class="inp" data-k="${k}" data-f="ev" placeholder="Enlace o descripción verificable" value="${esc(s.ev || "")}"></div></div>
          ${s.plan ? `<details><summary>Ver plan de ejecución</summary><ul>${s.plan.map((p) => `<li>${esc(p)}</li>`).join("")}</ul></details>` : ""}
        </div></div>`).join("")}</div>
        <p class="note">${esc(b.nota || "Los umbrales de ARR son objetivos ilustrativos, no logros. El estado se guarda solo en este navegador.")}</p>`;
    };
    el.addEventListener("change", (e) => {
      const i = e.target.closest("[data-k]"); if (!i) return;
      const k = Number(i.dataset.k); const f = i.dataset.f;
      let v = i.value;
      if (f === "estado" && v === FIN && !(st[k].ev || "").trim()) { v = FALLBACK; alert(`Para marcar "${FIN}" primero registra la evidencia verificable del hito.`); }
      st[k] = { ...st[k], [f]: v };
      const s2 = store.get(key, {}); s2[k] = { estado: st[k].estado, fecha: st[k].fecha, ev: st[k].ev }; store.set(key, s2);
      draw();
    });
    draw();
  }

  /* -------- QUBO: enumeración exacta vs recocido vs QAOA p=1 simulado -------- */
  function qubo(el, b, ctx) {
    const C = ctx.core;
    const p = { ...b.problema };
    const draw = () => {
      const t0 = performance.now(); const ex = C.exact(p); const t1 = performance.now();
      const sa = [1, 2, 3, 4, 5].map((s) => C.anneal(p, s * 97));
      const t2 = performance.now(); const q = C.qaoa(p, { seed: 11 }); const t3 = performance.now();
      const pick = (x) => x.map((v, i) => (v ? b.activos[i] : null)).filter(Boolean).join(", ");
      const gap = (o) => (o === null ? "n/d" : `${(((ex.obj - o) / Math.abs(ex.obj)) * 100).toFixed(2)}%`);
      const saBest = sa.reduce((a, c) => (c.feasible && (!a || c.obj > a.obj) ? c : a), null);
      el.innerHTML = `<div class="form">
          <label>Aversión al riesgo λ<input type="number" step="0.1" min="0" data-f="lambda" value="${p.lambda}"></label>
          <label>Activos a elegir K<input type="number" step="1" min="1" max="${p.mu.length - 1}" data-f="K" value="${p.K}"></label>
          <label>Penalización P<input type="number" step="0.5" min="0" data-f="P" value="${p.P}"></label></div>
        <div class="tblw" style="margin-top:14px"><table class="tbl"><thead><tr><th>Método</th><th>Selección</th><th>Objetivo</th><th>Optimality gap</th><th>Violación</th><th>Tiempo (navegador)</th></tr></thead><tbody>
          <tr><td><b>Enumeración exacta</b><br><span class="dim">baseline clásico fuerte, n=${p.mu.length}</span></td><td>${esc(pick(ex.x))}</td><td>${ex.obj.toFixed(4)}</td><td>0.00%</td><td class="ok">0</td><td>${(t1 - t0).toFixed(1)} ms</td></tr>
          <tr><td><b>Recocido simulado</b><br><span class="dim">5 semillas, misma QUBO</span></td><td>${saBest ? esc(pick(saBest.x)) : "sin solución factible"}</td><td>${saBest ? saBest.obj.toFixed(4) : "n/d"}</td><td>${gap(saBest ? saBest.obj : null)}</td><td>${sa.filter((s) => !s.feasible).length}/5 corridas</td><td>${(t2 - t1).toFixed(1)} ms</td></tr>
          <tr><td><b>QAOA p=1 (simulador de vector de estado)</b><br><span class="dim">${q.evals} evaluaciones γ,β · ${q.shots} muestras</span></td><td>${q.sampled ? esc(pick(q.sampled.x)) : "sin muestra factible"}</td><td>${q.sampled ? q.sampled.obj.toFixed(4) : "n/d"}</td><td>${gap(q.sampled ? q.sampled.obj : null)}</td><td>P(factible) = ${(q.pFeas * 100).toFixed(1)}%</td><td>${(t3 - t2).toFixed(1)} ms</td></tr>
        </tbody></table></div>
        <div class="out"><div><small>P(óptimo) con QAOA</small><b>${(q.pOpt * 100).toFixed(2)}%</b><em>vs ${(q.uniformOpt * 100).toFixed(2)}% al azar uniforme</em></div>
          <div><small>γ, β elegidos</small><b>${q.gamma.toFixed(2)}, ${q.beta.toFixed(2)}</b><em>búsqueda en rejilla</em></div>
          <div><small>Veredicto</small><b style="font-size:16px">Sin ventaja cuántica</b><em>el baseline exacto gana en calidad y tiempo a este tamaño</em></div></div>
        <p class="note">${esc(b.nota)}</p>`;
    };
    el.addEventListener("change", (e) => { const i = e.target.closest("[data-f]"); if (!i) return; const v = Number(i.value); if (!isFinite(v) || v < 0) return; p[i.dataset.f] = i.dataset.f === "K" ? Math.max(1, Math.min(p.mu.length - 1, Math.round(v))) : v; draw(); });
    draw();
  }

  /* -------- motor de riesgo en modo simulación con kill-switch -------- */
  function risk(el, b, ctx) {
    const C = ctx.core;
    const s = { stale: false, kill: false, approvals: [], conf: 0.99 };
    const rets = C.syntheticReturnsBps(b.semilla || 42, 500, b.volBps || 180);
    const draw = () => {
      const nav = b.posiciones.reduce((a, p) => a + p[2], 0);
      const gross = b.posiciones.reduce((a, p) => a + Math.abs(p[1]), 0);
      const net = b.posiciones.reduce((a, p) => a + p[1], 0);
      const v = C.historicalVaR(rets, s.conf, nav);
      const lim = b.limites.map(([n, valor, maxv, unidad]) => {
        const x = typeof valor === "function" ? valor({ nav, gross, net, v }) : valor;
        return [n, x, maxv, unidad, x <= maxv];
      });
      const breach = lim.some((l) => !l[4]);
      const status = s.kill ? ["KILL-SWITCH ACTIVO", "bad", "Órdenes abiertas canceladas (simulado). Modo close-only. Reactivar exige dos aprobaciones distintas."]
        : s.stale ? ["BLOQUEADO · DATOS STALE", "warn", "Feed de precios sin actualizar > 30 s: el motor falla de forma segura y rechaza nuevas órdenes."]
        : breach ? ["LÍMITE EXCEDIDO", "warn", "Se bloquean órdenes que aumenten la exposición; se escala a riesgo."] : ["OPERABLE (SIMULACIÓN)", "ok", "Todos los límites dentro de rango en esta simulación."];
      el.innerHTML = `<div class="out" style="margin-top:0">
          <div><small>NAV simulado (vehículo C)</small><b>${cents(nav)}</b><em>suma de posiciones marcadas</em></div>
          <div><small>VaR ${(s.conf * 100).toFixed(0)}% 1 día · histórico</small><b>${cents(v.varCents)}</b><em>${v.varBps} bps · ${v.n} días sintéticos</em></div>
          <div><small>Expected Shortfall</small><b>${cents(v.esCents)}</b><em>promedio de la cola (${v.tail} días)</em></div>
          <div><small>Exposición bruta / neta</small><b style="font-size:18px">${cents(gross)} / ${cents(net)}</b><em>delta-neutral no es riesgo cero</em></div>
          <div><small>Estado del motor</small><b class="${status[1]}" style="font-size:16px">${status[0]}</b><em>${esc(status[2])}</em></div></div>
        <div class="grid2" style="margin-top:14px">
          <div class="tblw"><table class="tbl"><thead><tr><th>Posición</th><th>Exposición</th><th>Valor</th></tr></thead><tbody>${b.posiciones.map(([n, e, val]) => `<tr><td>${esc(n)}</td><td class="mono">${cents(e)}</td><td class="mono">${cents(val)}</td></tr>`).join("")}</tbody></table></div>
          <div class="tblw"><table class="tbl"><thead><tr><th>Límite</th><th>Actual</th><th>Máximo</th><th></th></tr></thead><tbody>${lim.map(([n, x, m, u, ok]) => `<tr><td>${esc(n)}</td><td class="mono">${num(x, 2)} ${esc(u)}</td><td class="mono">${num(m, 2)} ${esc(u)}</td><td class="${ok ? "ok" : "bad"}">${ok ? "OK" : "EXCEDE"}</td></tr>`).join("")}</tbody></table></div></div>
        <div class="segtabs" style="margin-top:14px">
          <button data-r="conf" aria-pressed="${s.conf === 0.99}">VaR 99%</button><button data-r="conf95" aria-pressed="${s.conf === 0.95}">VaR 95%</button>
          <button data-r="stale" aria-pressed="${s.stale}">Simular feed stale</button>
          <button data-r="kill" aria-pressed="${s.kill}">${s.kill ? "Kill-switch activo" : "Activar kill-switch"}</button>
          ${s.kill ? `<input class="inp" style="width:200px;margin:0" id="rk-who" placeholder="Nombre de quien aprueba"><button data-r="approve">Registrar aprobación (${s.approvals.length}/2)</button>` : ""}</div>
        <p class="note">${esc(b.nota)}</p>`;
    };
    el.addEventListener("click", (e) => {
      const t = e.target.closest("[data-r]"); if (!t) return;
      const r = t.dataset.r;
      if (r === "conf") s.conf = 0.99; else if (r === "conf95") s.conf = 0.95; else if (r === "stale") s.stale = !s.stale;
      else if (r === "kill") { if (!s.kill) { s.kill = true; s.approvals = []; } }
      else if (r === "approve") {
        const who = (el.querySelector("#rk-who").value || "").trim();
        if (!who) { alert("Escribe el nombre de quien aprueba."); return; }
        if (s.approvals.includes(who.toLowerCase())) { alert("La segunda aprobación debe ser de una persona distinta."); return; }
        s.approvals.push(who.toLowerCase());
        if (s.approvals.length >= 2) { s.kill = false; s.approvals = []; }
      }
      draw();
    });
    draw();
  }

  /* -------- mapa geográfico de mercados (clasificación honesta) -------- */
  function geo(el, b) {
    const W = 1000; const H = 480;
    const P = ([lat, lon]) => [((lon + 170) / 340) * W, ((75 - lat) / 135) * H];
    const ST = b.etapas || ["Mercado investigado", "Mercado objetivo", "Contacto identificado", "Prospecto contactado", "Oportunidad calificada", "Piloto", "Cliente pagador"];
    const col = ["#46d3ff", "#2fe0a0", "#8f7cff", "#f4b740", "#ff9f5a", "#ff6b7a", "#ffffff"];
    let g = "";
    for (let lon = -150; lon <= 170; lon += 20) { const [x] = P([0, lon]); g += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#121827"/>`; }
    for (let lat = -50; lat <= 70; lat += 20) { const [, y] = P([lat, 0]); g += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#121827"/>`; }
    const mx = P([19.4, -99.1]);
    const placed = [mx];
    const marks = b.mercados.map(([n, ll, e]) => {
      const [x, y] = P(ll);
      const near = placed.filter(([px, py]) => Math.abs(px - x) < 60 && Math.abs(py - y) < 14).length;
      placed.push([x, y]);
      const ty = y + 4 + near * 14; /* etiquetas cercanas se apilan hacia abajo para no encimarse */
      return `<line x1="${mx[0]}" y1="${mx[1]}" x2="${x}" y2="${y}" stroke="${col[e]}" stroke-opacity=".25"/><circle cx="${x}" cy="${y}" r="${e ? 6 : 4.5}" fill="${col[e]}"/><text x="${x + 9}" y="${ty}" fill="#c9cfe0" font-size="11">${esc(n)}</text>`;
    }).join("");
    const counts = ST.map((_, k) => b.mercados.filter((m) => m[2] === k).length);
    el.innerHTML = `<div class="geo card" style="padding:10px"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Mapa de mercados">${g}${marks}<circle cx="${mx[0]}" cy="${mx[1]}" r="9" fill="none" stroke="#2fe0a0"/></svg></div>
      <div class="out">${ST.map((s, k) => `<div><small style="color:${col[k]}">● ${esc(s)}</small><b>${counts[k]}</b></div>`).join("")}</div>
      <p class="note">${esc(b.nota || "Mercados investigados u objetivo, no clientes. Un prospecto nunca se presenta como cliente.")}</p>`;
  }

  /* -------- scorecard de priorización -------- */
  function scorecard(el, b) {
    const rows = b.filas.map(([n, sc]) => ({ n, sc, total: sc.reduce((a, c, k) => a + c * (b.pesos ? b.pesos[k] : 1), 0) }));
    const max = b.criterios.reduce((a, _, k) => a + 5 * (b.pesos ? b.pesos[k] : 1), 0);
    const ranked = rows.slice().sort((a, c) => c.total - a.total);
    el.innerHTML = `<div class="tblw"><table class="tbl"><thead><tr><th>#</th><th>Startup</th>${b.criterios.map((c) => `<th title="${esc(c)}">${esc(c.slice(0, 12))}</th>`).join("")}<th>Total</th></tr></thead><tbody>
      ${ranked.map((r, k) => `<tr${k === 0 ? ' style="background:rgba(47,224,160,.06)"' : ""}><td class="mono">${k + 1}</td><td><b>${esc(r.n)}</b></td>${r.sc.map((v) => `<td class="mono">${v}</td>`).join("")}<td class="mono"><b>${r.total}</b>/${max}</td></tr>`).join("")}
      </tbody></table></div><p class="note">${esc(b.nota)}</p>`;
  }

  /* -------- pestañas: profundidad bajo demanda (Producto, Agentes, Economía...) -------- */
  function tabs(el, b, ctx) {
    let cur = 0;
    const draw = () => {
      const sub = b.tabs[cur][1];
      el.innerHTML = `<div class="segtabs" role="tablist">${b.tabs.map(([l], k) => `<button role="tab" data-t="${k}" aria-selected="${k === cur}" aria-pressed="${k === cur}">${esc(l)}</button>`).join("")}</div><div class="tabpane"></div>`;
      const pane = el.querySelector(".tabpane");
      const lead = sub.lead ? `<p class="lead" style="margin:0 0 14px">${esc(sub.lead)}</p>` : "";
      if (R[sub.type]) pane.innerHTML = lead + R[sub.type](sub);
      else if (I[sub.type]) { pane.innerHTML = `${lead}<div></div>`; I[sub.type](pane.lastElementChild, sub, ctx); }
    };
    el.addEventListener("click", (e) => { const t = e.target.closest("[data-t]"); if (t) { cur = Number(t.dataset.t); draw(); } });
    draw();
  }

  const I = { econ, founder, qubo, risk, geo, scorecard, tabs };

  function render(container, blocks, ctx) {
    container.innerHTML = blocks.map((b, k) => `<section class="sec" id="${esc(b.id || `s${k}`)}"><div class="wrap"><header>${b.kicker ? `<div class="kicker">${esc(b.kicker)}</div>` : ""}<h2 class="h2">${esc(b.titulo)}</h2>${b.lead ? `<p class="lead">${esc(b.lead)}</p>` : ""}</header><div data-b="${k}">${R[b.type] ? R[b.type](b) : ""}</div></div></section>`).join("");
    blocks.forEach((b, k) => { if (I[b.type]) I[b.type](container.querySelector(`[data-b="${k}"]`), b, ctx); });
  }

  window.FinanceN4Blocks = { render };
})();
