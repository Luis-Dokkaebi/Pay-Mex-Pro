/*!
 * PAY MEX FINANCE · finance-n4.js — consola de orquestación + teléfono protagonista.
 * Estructura replicada de los videos de referencia: grafo oscuro con coordinador maestro,
 * núcleos y agentes; leyenda del paso activo; bitácora etiquetada (HECHO / HIPÓTESIS /
 * SIMULACIÓN / RIESGO); expediente; fases con avance; y un teléfono flotante que muestra
 * cómo se ve la app cuando alguien presiona "Empezar orquestación", durante la corrida y al cerrar.
 *
 * Sin dependencias, compatible con CSP script-src 'self'. Ninguna llamada a red.
 * Uso: FinanceN4.mount(document.getElementById("app"), window.PAYMEX_SITE)
 */
(function () {
  "use strict";
  const C = window.FinanceN4Core;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (root, sel) => root.querySelector(sel);
  const $$ = (root, sel) => Array.from(root.querySelectorAll(sel));
  const pad = (n) => String(n).padStart(2, "0");
  const mmss = (s) => `${pad(Math.floor(s / 60))}:${pad(Math.floor(s % 60))}`;
  const tag = (t) => `<span class="tag ${esc(t)}">${esc(t)}</span>`;
  const BASE_MS = 1150;

  function mount(root, site) {
    const qs = new URLSearchParams(location.search);
    const startId = qs.get("s");
    const state = {
      site, sc: site.scenarios.find((s) => s.id === startId) || site.scenarios[0],
      i: 0, playing: false, speed: 1, timer: null, zoom: 1, tab: "log", sel: null,
      decision: null, runId: null, simSec: 0, stepsList: [], graph: null, learn: [],
    };

    root.innerHTML = shell(site);
    const els = {
      picker: $(root, "#n4-picker"), left: $(root, "#n4-left"), legend: $(root, "#n4-legend"),
      svg: $(root, "#n4-svg"), route: $(root, "#n4-route"), nl: $(root, "#n4-nl"), tabs: $(root, "#n4-tabs"),
      body: $(root, "#n4-tabbody"), phases: $(root, "#n4-phases"), cnt: $(root, "#n4-cnt"),
      go: $(root, "#n4-go"), product: $(root, "#n4-product"), sections: $(root, "#n4-sections"),
      cad: $(root, "#n4-cad"), float: $(root, "#n4-float"), fscr: $(root, "#n4-fscr"),
    };

    /* ---------------- render de escenario ---------------- */
    function loadScenario(sc) {
      stop();
      state.sc = sc; state.i = 0; state.decision = null; state.runId = null; state.simSec = 0; state.sel = null; state.learn = [];
      state.stepsList = C.steps(sc);
      state.graph = C.layout(sc);
      $$(els.picker, ".chip").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === sc.id)));
      renderLeft(); renderGraph(); renderTabs(); renderPhases(); renderProduct(); renderLegend(null);
      els.route.textContent = sc.ruta || "";
      els.nl.textContent = `${state.graph.nodes.length} NODOS · ${state.graph.links.length} VÍNCULOS`;
      updateCount();
      if (window.FinanceN4Blocks) {
        const blocks = (site.porEscenario ? site.porEscenario(sc) : []).concat(site.globales || []);
        window.FinanceN4Blocks.render(els.sections, blocks, { site, sc, core: C });
      }
      renderCad();
      hideFloat();
    }

    function renderLeft() {
      const sc = state.sc;
      const t = C.tally(state.stepsList, state.i);
      const seg = sc.segregacion || { titulo: "Segregación", filas: [] };
      els.left.innerHTML = `
        <h4 class="g">${esc(site.escenarioLabel || "Corrida")} · ${esc(sc.id)}</h4>
        <dl class="kv">${(sc.operacion || []).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
        <div class="box"><h4>${esc(seg.titulo)}</h4><dl class="kv">${seg.filas.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl></div>
        <h4 class="g">Corrida ${state.runId ? esc(state.runId.slice(-4)) : "—"} · clasificación</h4>
        <div class="tally">${C.TAGS.map((k) => `<div>${tag(k)}<b>${t[k]}</b></div>`).join("")}</div>
        <p class="fine">${esc(site.disclaimer || "Datos sintéticos. Ninguna llamada a bancos, SPEI, exchanges ni custodios reales. Nada aquí es un ingreso, un cliente ni una operación ejecutada.")}</p>`;
    }

    function renderGraph() {
      const g = state.graph;
      const pos = Object.fromEntries(g.nodes.map((n) => [n.id, n]));
      const done = new Set(state.stepsList.slice(0, state.i).map((s) => s.node));
      const cur = state.stepsList[state.i - 1];
      const hot = new Set();
      if (cur) { hot.add(`${state.sc.master.code}>${cur.hub || cur.node}`); }
      const vb = (w, h) => `${-w / 2} ${-h / 2} ${w} ${h}`;
      const W = 990 / state.zoom; const H = 690 / state.zoom;
      const lines = g.links.map((l) => {
        const a = pos[l.a]; const b = pos[l.b];
        if (!a || !b) return "";
        let cls = "lk";
        if (l.kind === "ext") cls += " ext";
        if (hot.has(`${l.a}>${l.b}`)) cls += " hot";
        if (cur && ((l.b === cur.node && (l.a === cur.hub || l.a === state.sc.master.code || l.a === "VAL" || l.a === "HUM")))) cls = "lk run";
        return `<line class="${cls}" x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}"/>`;
      }).join("");
      const nodes = g.nodes.map((n) => {
        let cls = `nd ${n.kind}`;
        if (n.kind === "gate") cls += " gate";
        if (done.has(n.id)) cls += " done";
        if (cur && cur.node === n.id) cls += " act";
        if (cur && n.kind === "hub" && cur.hub === n.id) cls += " done";
        const outward = n.kind === "agent" || n.kind === "amb";
        const lx = outward ? Math.cos((n.ang * Math.PI) / 180) * 22 : 0;
        const ly = outward ? Math.sin((n.ang * Math.PI) / 180) * 18 + 3 : n.r + 12;
        const showLabel = n.kind === "master" || n.kind === "hub" || n.kind === "ext" || n.kind === "val" || n.kind === "gate" || n.kind === "aud" || (cur && cur.node === n.id) || (n.kind === "agent" && done.has(n.id));
        const code = n.kind === "master" || n.kind === "hub" ? n.id : n.id;
        return `<g class="${cls}" data-id="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(n.id + " " + n.label)}" transform="translate(${n.x.toFixed(1)},${n.y.toFixed(1)})">
          <circle class="ring" r="${n.r}" style="--r0:${n.r}px;--r1:${n.r + 16}px"/>
          <circle class="c" r="${n.r}"/>
          ${outward ? `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}">${esc(code)}</text>` : `<text y="3">${esc(n.kind === "master" ? n.id : n.id)}</text>`}
          ${showLabel ? `<text class="lb" y="${outward ? (ly + 11).toFixed(1) : n.r + 13}" x="${outward ? lx.toFixed(1) : 0}">${esc(n.label)}</text>` : ""}
        </g>`;
      }).join("");
      els.svg.setAttribute("viewBox", vb(W, H));
      els.svg.innerHTML = `<defs><radialGradient id="n4glow"><stop offset="0" stop-color="#2fe0a0" stop-opacity=".18"/><stop offset="1" stop-color="#2fe0a0" stop-opacity="0"/></radialGradient></defs>
        <circle r="300" fill="url(#n4glow)"/><circle r="292" fill="none" stroke="#151a27" stroke-dasharray="2 6"/>${lines}${nodes}`;
    }

    function renderLegend(step) {
      if (!step) {
        els.legend.innerHTML = `<span class="code g">${esc(state.sc.master.code)}</span>${esc(state.sc.master.label)} en espera. Presiona <b>Empezar orquestación</b> para correr la demo con datos simulados.`;
        return;
      }
      els.legend.innerHTML = `<span class="code">${esc(step.code)}</span><b>${esc(step.name)}</b> · ${esc(step.text)}`;
    }

    function renderTabs() {
      const learnN = state.learn.length;
      els.tabs.innerHTML = [["log", "Bitácora"], ["exp", "Expediente"], ["ag", "Agente"], ["learn", "Aprendizaje"]]
        .map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${state.tab === k}">${l}${k === "learn" && learnN ? `<span class="n">${learnN}</span>` : ""}</button>`).join("");
      renderTabBody();
    }

    function renderTabBody() {
      const sc = state.sc;
      if (state.tab === "log") {
        const items = state.stepsList.slice(0, state.i).map((s, k) => ({ s, k })).reverse();
        els.body.innerHTML = items.length
          ? `<ol class="log">${items.map(({ s, k }) => `<li><span class="i">${k + 1}</span><div><div class="h">${esc(s.code)} ${tag(s.tag)}</div></div><div class="t">${esc(s.text)}</div></li>`).join("")}</ol>`
          : `<p class="muted">La bitácora se llena paso a paso. Cada entrada declara si es HECHO, HIPÓTESIS, SIMULACIÓN o RIESGO.</p>`;
      } else if (state.tab === "exp") {
        const done = new Set(state.stepsList.slice(0, state.i).map((s) => s.code));
        const docs = (sc.phone && sc.phone.docs) || [];
        els.body.innerHTML = `<p class="muted" style="margin-top:0">Expediente ${esc(sc.phone && sc.phone.ref)} · ${docs.filter((d) => done.has(d[1])).length}/${docs.length}</p>` +
          docs.map(([d, by]) => `<div class="doc"><span class="${done.has(by) ? "ok" : "wait"}">${done.has(by) ? "✓" : "○"}</span><div>${esc(d)}<br><small class="dim">${done.has(by) ? "Adjunto al expediente" : "Pendiente"} · ${esc(by)}</small></div></div>`).join("");
      } else if (state.tab === "ag") {
        const id = state.sel || (state.stepsList[state.i - 1] || {}).node;
        const n = state.graph.nodes.find((x) => x.id === id);
        if (!n) { els.body.innerHTML = `<p class="muted">Toca un nodo del grafo para ver su misión, permisos y por qué existe.</p>`; return; }
        const st = state.stepsList.find((s) => s.node === id);
        const hub = sc.hubs.find((h) => h.code === (n.hub || id));
        els.body.innerHTML = `<div class="agent"><span class="dim mono">${esc(n.kind.toUpperCase())}</span><h3>${esc(n.id)} · ${esc(n.label)}</h3>
          <dl>
            <dt>Misión</dt><dd>${esc((n.ag && n.ag[2]) || (st && st.mision) || (hub && hub.mision) || "Coordina, delega y consolida evidencia.")}</dd>
            <dt>Recibe</dt><dd>${esc(n.kind === "agent" ? `Contexto de ${hub ? hub.label : "su núcleo"} y del coordinador ${sc.master.code}` : n.kind === "amb" ? "No participa en esta corrida" : "Salidas de los agentes")}</dd>
            <dt>Entrega</dt><dd>${esc(st ? st.text : n.kind === "amb" ? "—" : "Plan, delegación y consolidación")}</dd>
            <dt>Permiso</dt><dd>${esc((n.ag && n.ag[5]) || (st && st.perm) || "Sin acceso a fondos ni a producción")}</dd>
            <dt>Etiqueta</dt><dd>${st ? tag(st.tag) : "—"}</dd>
            <dt>Por qué existe</dt><dd>${esc(n.kind === "gate" ? "Ninguna acción irreversible o regulada avanza sin una persona autorizada." : n.kind === "val" ? "Quien genera no valida: separación de funciones." : n.kind === "aud" ? "Todo debe poder reconstruirse: qué, por qué, con qué datos y bajo qué autorización." : "Una misión acotada con permisos mínimos es auditable; un agente genérico no lo es.")}</dd>
          </dl></div>`;
      } else {
        els.body.innerHTML = state.learn.length
          ? `<ol class="log">${state.learn.map((l, k) => `<li><span class="i">${k + 1}</span><div class="h">${esc(l[0])} ${tag(l[1])}</div><div class="t">${esc(l[2])}</div></li>`).join("")}</ol>`
          : `<p class="muted">Al terminar, cada HIPÓTESIS y cada RIESGO se convierte en una tarea de validación. Ningún agente cambia límites, modelos ni permisos por sí mismo.</p>`;
      }
    }

    function renderPhases() {
      const ph = C.phases(state.sc);
      const done = state.stepsList.slice(0, state.i);
      const cur = state.stepsList[state.i - 1];
      els.phases.innerHTML = ph.map((p, k) => {
        const d = done.filter((s) => s.phase === p.id).length;
        const on = cur && cur.phase === p.id;
        return `<div class="ph ${on ? "on" : ""} ${p.total ? "" : "off"}"><div class="top2"><span>${pad(k + 1)}</span><span>${esc(p.owner)}</span></div>
          <b>${esc(p.nombre)}</b><div class="bar"><i style="width:${p.total ? Math.round((d / p.total) * 100) : 0}%"></i></div>
          <div class="sub">${p.total ? `${d}/${p.total} agentes` : "sin agentes en esta corrida"}</div></div>`;
      }).join("");
    }

    function updateCount() { els.cnt.textContent = `${state.i}/${state.stepsList.length}`; }

    /* ---------------- teléfono del producto (estático, app real simulada) ---------------- */
    function appHome(sc, withCta) {
      const ph = sc.phone || {};
      const home = ph.home || {};
      return `<div class="app"><div class="ahead"><div class="lg"><img src="brand/paymex-btc-icon-blanco.png" alt="" width="17" height="22"></div><div><b>${esc(ph.app || "PAYMEX Finance")}</b><small>${esc(ph.lugar || "Ciudad de México")}</small></div><div class="bell">◔<i>${esc(home.alertas || 2)}</i></div></div>
        <div class="abody">
          <div class="hero"><small>${esc(home.saldoLabel || "Saldo operativo segregado")}</small><b>${esc(home.saldo || "$0.00")}</b><span class="pill">${esc(home.pill || "SIMULACIÓN · datos sintéticos")}</span></div>
          <div class="chips">${(home.chips || ["Hoy", "Tesorería", "Riesgo", "Fondo"]).map((c, k) => `<span class="${k ? "" : "on"}">${esc(c)}</span>`).join("")}</div>
          ${(home.cards || []).map(([t, s, v, vs, col]) => `<div class="acard"><div class="ico" style="background:${esc(col || "#0d6e57")}">${esc(t.slice(0, 3).toUpperCase())}</div><div><b>${esc(t)}</b><small>${esc(s)}</small></div><div class="v">${esc(v)}<small>${esc(vs || "")}</small></div></div>`).join("")}
          ${withCta ? `<button class="cta" data-act="start">${esc(ph.cta || "Iniciar orquestación")}</button>` : ""}
        </div>
        <div class="nav">${(ph.nav || ["Inicio", "Tesorería", "Riesgo", "Aprobar"]).map((n, k) => `<span class="${k ? "" : "on"}"><i>${["⌂", "◎", "◈", "✓"][k] || "•"}</i>${esc(n)}</span>`).join("")}</div></div>`;
    }

    function renderProduct() {
      const p = site.producto || {};
      const sc = state.sc;
      const metrics = (sc.metrics || p.metrics || []);
      els.product.innerHTML = `
        <div><div class="kicker">${esc(p.kicker || "Producto")}</div><h2 class="h2">${esc(sc.h2 || p.h2 || "")}</h2><p class="lead">${esc(sc.lead || p.lead || "")}</p>
          <p class="lead" style="margin-top:18px"><button class="btn go" data-act="start">▶ Empezar orquestación</button> <span class="dim" style="font-size:12px;margin-left:8px">Demo determinista · no mueve dinero</span></p></div>
        <div class="phone" aria-label="Teléfono: app ${esc((sc.phone || {}).app || "PAYMEX")}"><div class="scr"><div class="isl"></div><div class="sbar"><span>9:41</span><span>●●● ▮</span></div><span class="simtag">DEMO</span>${appHome(sc, true)}</div></div>
        <div class="metrics">${metrics.map(([v, l, t]) => `<div class="metric"><b>${esc(v)}</b><span>${esc(l)}</span>${t ? tag(t) : ""}</div>`).join("")}</div>`;
    }

    /* ---------------- teléfono flotante: inicio, corrida y cierre ---------------- */
    function showFloat() { els.float.classList.add("show"); els.float.classList.remove("min"); els.float.setAttribute("aria-hidden", "false"); }
    function hideFloat() { els.float.classList.remove("show"); els.float.setAttribute("aria-hidden", "true"); }

    function floatScreen(kind) {
      const sc = state.sc; const ph = sc.phone || {};
      const total = state.stepsList.length;
      const pct = Math.round((state.i / total) * 100);
      const cur = state.stepsList[state.i - 1];
      const done = new Set(state.stepsList.slice(0, state.i).map((s) => s.code));
      const docs = ph.docs || [];
      let html = "";
      if (kind === "lock") {
        const d = new Date();
        html = `<div class="lock"><div class="tm">${pad(d.getHours())}:${pad(d.getMinutes())}</div><div class="dt">${esc(d.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" }))}</div>
          <img src="brand/paymex-btc-logotipo-blanco.png" alt="PAYMEX BTC" width="211" height="40"><br><span class="cta" id="n4-tapbtn">${esc(ph.cta || "Iniciar orquestación")}</span></div>
          <div class="toast" id="n4-toast"><b>${esc(ph.app || "PAYMEX Finance")} · Orquestación iniciada</b>Toque registrado por el operador · ${esc(state.runId)} · DEMO</div><span class="tap" id="n4-tap" style="left:50%;top:430px"></span>`;
      } else if (kind === "run") {
        html = `<div class="app"><div class="ahead"><div class="lg"><img src="brand/paymex-btc-icon-blanco.png" alt="" width="17" height="22"></div><div><b>${esc(ph.app || "PAYMEX Finance")}</b><small>${esc(ph.lugar || "Ciudad de México")}</small></div></div>
          <div class="abody run"><h5>${esc(ph.titulo || "Operación en curso")}</h5><div class="ref">${esc(ph.ref || "")} · ${esc(ph.monto || "")} · SIMULACIÓN</div>
          <div class="prog"><i style="width:${pct}%"></i></div><div class="pmeta"><span>${mmss(state.simSec)}</span><span>${pct}% · ${state.i}/${total}</span></div>
          ${cur ? `<div class="now"><div class="c">${esc(cur.code)} · ${esc(cur.name)}</div><p>${esc(cur.text)}</p></div>` : ""}
          <div class="dl"><h6><span>Documentos del expediente</span><span>${docs.filter((d) => done.has(d[1])).length}/${docs.length}</span></h6>
          ${docs.map(([d, by]) => `<div class="d"><span>▤</span><div>${esc(d)}<small>${done.has(by) ? `<span class="s">✓</span> Adjunto al expediente · ${esc(by)}` : `<span class="spin"></span> Esperando a ${esc(by)}`}</small></div></div>`).join("")}</div></div>
          <div class="nav">${(ph.nav || ["Inicio", "Tesorería", "Riesgo", "Aprobar"]).map((n, k) => `<span class="${k === 3 ? "on" : ""}"><i>${["⌂", "◎", "◈", "✓"][k] || "•"}</i>${esc(n)}</span>`).join("")}</div></div>`;
      } else if (kind === "gate") {
        const t = C.tally(state.stepsList, state.i);
        html = `<div class="app"><div class="abody gate"><div class="shield">⛨</div><h5>Requiere tu aprobación</h5><p>${esc(sc.gate || "Propuesta lista. Nada se ejecuta sin una persona autorizada.")}</p>
          <div class="sum"><div><span>Referencia</span><b>${esc(ph.ref || "")}</b></div><div><span>Monto / alcance</span><b>${esc(ph.monto || "—")}</b></div>
          <div><span>Hechos · Hipótesis</span><b>${t.HECHO} · ${t["HIPÓTESIS"]}</b></div><div><span>Simulación · Riesgo</span><b>${t["SIMULACIÓN"]} · ${t.RIESGO}</b></div><div><span>Ejecución real</span><b>Deshabilitada</b></div></div>
          <div class="row"><button data-act="reject">Rechazar</button><button class="ok" data-act="approve">Aprobar</button></div>
          <p style="margin-top:10px;font-size:10.5px;color:#7b7f8c">Aprobar en la demo solo sella la evidencia. No envía pagos, órdenes ni instrucciones a terceros.</p></div></div>`;
      } else if (kind === "end") {
        const ok = state.decision === "approve";
        const t = C.tally(state.stepsList, state.i);
        const fin = ph.fin || {};
        html = `<div class="app"><div class="abody end"><div class="big ${ok ? "" : "no"}">${ok ? "✓" : "✕"}</div>
          <h5>${esc(ok ? fin.titulo || "Orquestación completada" : "Propuesta rechazada")}</h5>
          <p>${esc(ok ? fin.texto || "Evidencia sellada. Lista para revisión del comité." : "Nada se ejecutó. La bitácora conserva el motivo para la siguiente corrida.")}</p>
          <div class="stats"><div>Tiempo simulado<b>${mmss(state.simSec)}</b></div><div>Agentes<b>${state.stepsList.length - 3}</b></div><div>Hechos / Riesgos<b>${t.HECHO} / ${t.RIESGO}</b></div><div>${esc(fin.kpiLabel || "Impacto estimado")}<b>${esc(ok ? fin.kpi || "—" : "$0")}</b></div></div>
          <p style="margin:10px 0 0;font-size:10.5px;color:#7b7f8c">${esc(state.runId)} · DEMO CON DATOS SIMULADOS</p>
          <div class="row"><button data-act="download">Resumen</button><button class="ok" data-act="restart">Repetir demo</button></div></div></div>`;
      }
      els.fscr.innerHTML = `<div class="isl"></div><div class="sbar" style="${kind === "lock" ? "color:#fff;position:relative;z-index:3" : ""}"><span>9:41</span><span>●●● ▮</span></div>${html}`;
    }

    /* ---------------- motor de la corrida ---------------- */
    function start() {
      if (state.playing) { pause(); return; }
      if (waitingGate()) { showFloat(); floatScreen("gate"); setGo(true); return; }
      if (state.i >= state.stepsList.length || state.decision) reset(false);
      if (state.i === 0) {
        state.runId = `run_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e4).toString(36)}`;
        showFloat(); floatScreen("lock");
        requestAnimationFrame(() => {
          const t = $(els.fscr, "#n4-tap"); const toast = $(els.fscr, "#n4-toast");
          setTimeout(() => t && t.classList.add("go"), 250);
          setTimeout(() => toast && toast.classList.add("show"), 700);
        });
        state.playing = true; setGo();
        state.timer = setTimeout(loop, 1900);
        renderLeft();
        return;
      }
      state.playing = true; setGo(); loop();
    }
    function loop() {
      if (!state.playing) return;
      const ok = advance();
      if (ok) state.timer = setTimeout(loop, BASE_MS / state.speed);
    }
    const waitingGate = () => state.i > 0 && state.stepsList[state.i - 1].gate && !state.decision;
    function advance() {
      if (waitingGate()) { stop(true); showFloat(); floatScreen("gate"); return false; }
      const s = state.stepsList[state.i];
      if (!s) { stop(); return false; }
      state.i += 1;
      state.simSec += s.gate ? 0 : 0.6 + ((s.code.charCodeAt(s.code.length - 1) % 7) / 10);
      if (s.tag === "HIPÓTESIS" || s.tag === "RIESGO") state.learn.push([s.code, s.tag, s.tag === "RIESGO" ? `Riesgo registrado: ${s.text} Mitigación y responsable antes de cualquier ejecución real.` : `Validar con datos reales: ${s.text}`]);
      refresh(s);
      if (s.gate) { stop(true); floatScreen("gate"); return false; }
      floatScreen("run");
      if (state.i >= state.stepsList.length) { stop(); floatScreen("end"); return false; }
      return true;
    }
    function refresh(s) {
      renderGraph(); renderLegend(s); renderLeft(); renderPhases(); renderTabs(); updateCount();
    }
    function decide(d) {
      state.decision = d;
      if (d === "reject") {
        state.learn.push(["HUM", "HECHO", "Rechazo humano registrado; la corrida termina sin ejecutar nada."]);
        refresh({ code: "HUM", name: "Aprobación humana", text: "Rechazada por el operador. Nada se ejecutó." });
        floatScreen("end"); stop(); return;
      }
      state.playing = true; setGo(); loop();
    }
    function pause() { state.playing = false; clearTimeout(state.timer); setGo(); }
    function stop(waiting) { state.playing = false; clearTimeout(state.timer); setGo(waiting); }
    function reset(hide = true) {
      stop(); state.i = 0; state.decision = null; state.simSec = 0; state.learn = []; state.runId = null;
      refresh(null); renderLegend(null);
      if (hide) hideFloat();
    }
    function step() {
      if (state.i === 0 && !state.runId) { state.runId = `run_${Date.now().toString(36)}`; showFloat(); }
      if (state.i >= state.stepsList.length || state.decision === "reject") return;
      pause();
      advance();
    }
    function setGo(waiting) {
      const done = state.i >= state.stepsList.length || state.decision === "reject";
      els.go.classList.toggle("on", state.playing);
      els.go.textContent = state.playing ? "❚❚ Pausar" : waiting ? "Esperando aprobación" : done && state.i ? "↻ Iniciar de nuevo" : state.i ? "▶ Continuar" : "▶ Empezar orquestación";
    }
    function download() {
      const sum = {
        aviso: "DEMO CON DATOS SIMULADOS. No representa pagos, órdenes, clientes ni ingresos.",
        repo: site.repo, escenario: state.sc.id, nombre: state.sc.nombre, run_id: state.runId, decision: state.decision,
        tiempo_simulado_s: Number(state.simSec.toFixed(1)), clasificacion: C.tally(state.stepsList, state.i),
        pasos: state.stepsList.slice(0, state.i).map((s) => ({ agente: s.code, nombre: s.name, salida: s.text, etiqueta: s.tag, permiso: s.perm })),
        generado: new Date().toISOString(),
      };
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(sum, null, 2)], { type: "application/json" }));
      a.download = `${site.repo}-${state.sc.id}-${state.runId || "demo"}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }

    /* ---------------- Hoja 2 · plano CAD que se dibuja solo ---------------- */
    function renderCad() {
      const sc = state.sc;
      const hubs = sc.hubs;
      const W = 1200; const H = 560;
      const colW = (W - 120) / hubs.length;
      let s = "";
      const rect = (x, y, w, h) => `<rect class="stroke" x="${x}" y="${y}" width="${w}" height="${h}" style="--len:${2 * (w + h)}"/>`;
      const line = (x1, y1, x2, y2) => `<line class="stroke" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" style="--len:${Math.hypot(x2 - x1, y2 - y1) + 1}"/>`;
      for (let x = 0; x <= W; x += 40) s += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#0c1a26" stroke-width="1"/>`;
      for (let y = 0; y <= H; y += 40) s += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#0c1a26" stroke-width="1"/>`;
      s += `<g class="glow">${rect(20, 20, W - 40, H - 40)}${rect(W / 2 - 110, 44, 220, 50)}`;
      s += `<text class="t" x="${W / 2}" y="66" text-anchor="middle">${esc(sc.master.code)} · ${esc(sc.master.label)}</text><text x="${W / 2}" y="83" text-anchor="middle">COORDINADOR MAESTRO · PLANIFICA Y DELEGA</text>`;
      hubs.forEach((hb, i) => {
        const x = 60 + i * colW; const w = colW - 20;
        s += line(W / 2, 94, x + w / 2, 130) + rect(x, 130, w, 36);
        s += `<text class="t" x="${x + w / 2}" y="152" text-anchor="middle">${esc(hb.code)} · ${esc(hb.label).slice(0, 28)}</text>`;
        const act = hb.agents.filter(C.isActive);
        act.slice(0, 7).forEach((ag, j) => {
          const y = 182 + j * 30;
          s += rect(x + 8, y, w - 16, 24) + `<text x="${x + 14}" y="${y + 15}">${esc(ag[0])} ${esc(ag[1]).slice(0, 30)}</text>`;
        });
        if (act.length > 7) s += `<text x="${x + 14}" y="${182 + 7 * 30 + 12}">+${act.length - 7} agentes</text>`;
        s += line(x + w / 2, 400, x + w / 2, 420);
      });
      s += line(60, 420, W - 60, 420);
      [["VAL", sc.validador || "Validador independiente"], ["HUM", "Aprobación humana"], ["AUD", "Ledger + auditoría"]].forEach(([c, l], k) => {
        const x = 180 + k * 300;
        s += rect(x, 440, 240, 34) + `<text class="t" x="${x + 120}" y="461" text-anchor="middle">${c} · ${esc(l)}</text>`;
        if (k) s += line(x - 60, 457, x, 457);
      });
      s += line(W / 2, 420, W / 2, 440);
      s += `</g>${rect(W - 300, H - 70, 270, 44)}<text x="${W - 290}" y="${H - 52}">HOJA 2 · PLANO DE ORQUESTACIÓN · ${esc(site.repo)}</text><text x="${W - 290}" y="${H - 36}">${esc(sc.id)} · ${esc(sc.nombre).slice(0, 34)} · ESC 1:1 · DEMO</text>`;
      s += `<text x="40" y="${H - 36}">SECCIÓN A-A: AGENTES → VALIDADOR → HUMANO → LEDGER. NINGÚN AGENTE ESCRIBE EN EL LEDGER.</text>`;
      const parts = C.steps(sc);
      els.cad.innerHTML = `<div class="cad" id="n4-cadsvg"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Plano de arquitectura de la orquestación">${s}</svg></div>
        <div class="tblw" style="margin-top:14px"><table class="tbl"><thead><tr><th>#</th><th>Pieza</th><th>Contexto que recibe</th><th>Qué hace</th><th>Entrega</th><th>Permiso</th><th>Etiqueta</th></tr></thead><tbody>
        ${parts.map((p, k) => `<tr><td class="mono">${k + 1}</td><td><b>${esc(p.code)}</b><br><span class="dim">${esc(p.name)}</span></td><td>${esc(k === 0 ? `Plan de ${sc.master.code} y datos de la operación` : `Salida de ${parts[k - 1].code} + contexto del núcleo`)}</td><td>${esc(p.mision)}</td><td>${esc(p.text)}</td><td>${esc(p.perm)}</td><td>${tag(p.tag)}</td></tr>`).join("")}
        </tbody></table></div>`;
      const box = $(els.cad, "#n4-cadsvg");
      if ("IntersectionObserver" in window) {
        const io = new IntersectionObserver((en) => { if (en.some((e) => e.isIntersecting)) { box.classList.add("draw"); io.disconnect(); } }, { threshold: 0.2 });
        io.observe(box);
      } else box.classList.add("draw");
    }

    /* ---------------- eventos ---------------- */
    els.picker.innerHTML = site.scenarios.map((s) => `<button class="chip" data-id="${esc(s.id)}" aria-pressed="false"><small>${esc(site.escenarioLabel || "Corrida")} ${esc(s.id)}${s.cat ? ` · ${esc(s.cat)}` : ""}</small><span>${esc(s.nombre)}</span></button>`).join("");
    if (site.scenarios.length < 2) els.picker.hidden = true;
    if (site.scenarios.length > 6) els.picker.classList.add("many");
    root.addEventListener("click", (e) => {
      const chip = e.target.closest(".chip[data-id]");
      if (chip && els.picker.contains(chip)) {
        const sc = site.scenarios.find((s) => s.id === chip.dataset.id);
        const u = new URL(location.href); u.searchParams.set("s", sc.id); history.replaceState(null, "", u);
        loadScenario(sc); return;
      }
      const act = e.target.closest("[data-act]");
      if (act) {
        const a = act.dataset.act;
        if (a === "start") { if (act.closest(".phone") && !act.closest(".float")) document.getElementById("consola").scrollIntoView({ behavior: "smooth" }); start(); }
        else if (a === "step") step();
        else if (a === "reset") reset();
        else if (a === "approve" || a === "reject") decide(a);
        else if (a === "restart") { reset(false); start(); }
        else if (a === "download") download();
        else if (a === "min") els.float.classList.toggle("min");
        else if (a === "close") hideFloat();
        else if (a === "zin") { state.zoom = Math.min(2.4, state.zoom * 1.25); renderGraph(); }
        else if (a === "zout") { state.zoom = Math.max(0.6, state.zoom / 1.25); renderGraph(); }
        else if (a === "zfit") { state.zoom = 1; renderGraph(); }
        else if (a === "speed") { state.speed = Number(act.dataset.v); $$(root, "[data-act=speed]").forEach((b) => b.setAttribute("aria-pressed", String(b === act))); }
        return;
      }
      const tb = e.target.closest("[data-tab]");
      if (tb) { state.tab = tb.dataset.tab; renderTabs(); return; }
      const nd = e.target.closest(".nd[data-id]");
      if (nd) { state.sel = nd.dataset.id; state.tab = "ag"; renderTabs(); }
    });
    root.addEventListener("keydown", (e) => {
      const nd = e.target.closest && e.target.closest(".nd[data-id]");
      if (nd && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); state.sel = nd.dataset.id; state.tab = "ag"; renderTabs(); }
    });

    loadScenario(state.sc);
    return { start, step, reset, state };
  }

  function shell(site) {
    const nav = (site.nav || []).map(([id, l]) => `<a href="#${esc(id)}">${esc(l)}</a>`).join(" · ");
    return `
    <header class="top"><div class="wrap">
      <a class="brand" href="#" aria-label="PAYMEX BTC"><img class="wm" src="brand/paymex-btc-logotipo-blanco.png" alt="PAYMEX BTC" width="140" height="26"></a>
      <div class="ttl"><div class="k">${esc(site.hoja || "Hoja 1")} · /${esc(site.repo)} · PAY MEX FINANCE</div><h1><b>${esc(site.titulo)}</b> · ${esc(site.subtitulo)}</h1></div>
      <span class="badge">DEMO / SIMULACIÓN</span>
      <div class="ctl">
        <button class="btn go" id="n4-go" data-act="start">▶ Empezar orquestación</button>
        <button class="btn" data-act="step">Paso</button><button class="btn" data-act="reset">Reiniciar</button>
        <div class="seg" role="group" aria-label="Velocidad">${[1, 2, 4].map((v) => `<button data-act="speed" data-v="${v}" aria-pressed="${v === 1}">${v}×</button>`).join("")}</div>
        <span class="cnt" id="n4-cnt" aria-live="polite">0/0</span>
      </div></div></header>
    <main class="n4">
      <div class="wrap">
        <div class="notice"><span class="dot"></span><span><b>${esc(site.aviso || "Demo con datos simulados.")}</b> ${esc(site.avisoSub || "Balances, permisos y llaves nunca se comparten entre vehículos. Ningún agente mueve fondos.")}</span>${nav ? `<span style="margin-left:auto" class="mono dim">${nav}</span>` : ""}</div>
        <nav class="picker" id="n4-picker" aria-label="${esc(site.escenarioLabel || "Corrida")}"></nav>
        <section id="consola" class="console" aria-label="Consola de orquestación">
          <aside class="pane scroll left" id="n4-left"></aside>
          <div class="pane stage"><div class="legend" id="n4-legend" aria-live="polite"></div>
            <div class="graph"><svg id="n4-svg" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Grafo de agentes"></svg></div>
            <div class="gfoot"><span class="route" id="n4-route"></span><span id="n4-nl"></span><span class="zoom"><button data-act="zout" aria-label="Alejar">−</button><button data-act="zfit" aria-label="Ajustar">◎</button><button data-act="zin" aria-label="Acercar">+</button></span></div></div>
          <aside class="pane"><div class="tabs" id="n4-tabs" role="tablist"></div><div class="tabbody" id="n4-tabbody" role="tabpanel"></div></aside>
        </section>
        <div class="phases" id="n4-phases" aria-label="Fases"></div>
        <section class="product" id="producto" aria-label="Producto"><div id="n4-product" style="display:contents"></div></section>
      </div>
      <section class="sec" id="tesis"><div class="wrap">${tesis(site.tesis)}</div></section>
      <div id="n4-sections"></div>
      <section class="sec" id="hoja2"><div class="wrap"><header><div class="kicker">Hoja 2 · plano de arquitectura</div><h2 class="h2">La orquestación literal, dibujada pieza por pieza</h2><p class="lead">Qué contexto recibe cada agente, qué hace, qué entrega y con qué permiso. Lo que no está en este plano no ocurre.</p></header><div id="n4-cad"></div></div></section>
      <footer class="foot"><div class="wrap"><div><img src="brand/paymex-btc-logotipo-blanco.png" alt="PAYMEX BTC" width="85" height="16"><p>${esc(site.limites || "No ejecuta pagos, órdenes, custodia, KYC real ni acciones reguladas. PAY MEX no es banco, broker, exchange, custodio ni asesor de inversiones; cualquier servicio regulado requiere entidades autorizadas y asesoría legal.")}</p></div>
        <div class="mono">Repo: ${esc(site.repo)} · rama ${esc(site.rama)}<br>${esc(site.deploy || "Despliegue: Vercel (estático)")}</div></div></footer>
    </main>
    <div class="float" id="n4-float" aria-hidden="true" aria-label="Teléfono de la corrida">
      <div class="bar2"><span class="live"></span><span>Así se ve en el teléfono</span><button data-act="min" aria-label="Minimizar">–</button><button data-act="close" aria-label="Cerrar">×</button></div>
      <div class="phone"><div class="scr" id="n4-fscr"></div></div>
    </div>`;
  }

  function tesis(t) {
    if (!t) return "";
    return `<header><div class="kicker">${esc(t.kicker || "Tesis")}</div><h2 class="h2">${esc(t.h2)}</h2></header>
      <div class="letter">${t.bloques.map(([h, ps], k) => `${h ? `<h3>${esc(h)}</h3>` : ""}${ps.map((p, j) => `<p class="${k === 0 && j === 0 ? "drop" : ""}">${esc(p)}</p>`).join("")}`).join("")}
      <p class="sig">${esc(t.firma || "")}</p></div>`;
  }

  window.FinanceN4 = { mount, esc, tag };
})();
