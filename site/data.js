/* Pay-Mex-Pro · contenido del sitio (PAY MEX FINANCE · Prompt Maestro PAYMEX Pro).
 * Toda cifra es SIMULACIÓN o HIPÓTESIS salvo que diga HECHO con evidencia del repositorio. */
(function () {
  "use strict";

  /* Catálogo de los 33 agentes del documento original, agrupados en 5 núcleos.
   * [código, nombre, misión, permiso] — la salida depende de cada corrida. */
  const CATALOGO = {
    CORE: { label: "Core L4 · Pagos y tesorería", owner: "Core", agents: [
      ["AG-01", "PAYMEX CORE Orchestrator", "Coordina pagos, tesorería y liquidación del núcleo Core", "Delegar y consolidar; sin liberar fondos"],
      ["AG-14", "FX Exposure Agent", "Mide exposición MXN/USD/CNY y sensibilidad", "Cálculo; no ejecuta coberturas"],
      ["AG-24", "Transaction Monitoring Agent", "Monitorea patrones inusuales y alertas PLD", "Lectura y alerta; no bloquea cuentas"],
      ["AG-25", "Treasury Forecasting Agent", "Proyecta caja por moneda a 13 semanas", "Lectura de saldos; borrador"],
      ["AG-26", "Payment Operations Agent", "Prepara la instrucción de pago para aprobación", "Borrador de instrucción; no envía"],
      ["AG-27", "Cross-border Settlement Agent", "Compara rieles: SPEI, SWIFT, stablecoin vía proveedor", "Cotización; sin custodia"],
      ["AG-28", "Tax & CFDI Data Agent", "Separa base, IVA, retenciones y complemento de pago", "Lectura de CFDI; no timbra"],
    ] },
    GERRY: { label: "Gerry Hedge & Ops", owner: "Gerry", agents: [
      ["AG-02", "Gerry Hedge & Ops Orchestrator", "Coordina estrategia, riesgo y operaciones del fondo", "Delegar; sin acceso a llaves"],
      ["AG-08", "Portfolio Construction Agent", "Propone asignación bajo restricciones", "Propuesta; no rebalancea"],
      ["AG-09", "Strategy Research Agent", "Formula hipótesis de estrategia testeables", "Investigación; sin datos de clientes"],
      ["AG-10", "Backtesting Validation Agent", "Revisa look-ahead, leakage y costos en backtests", "Lectura de datasets versionados"],
      ["AG-11", "Execution Routing Agent", "Simula ruteo de órdenes entre venues", "Paper trading únicamente"],
      ["AG-12", "Pre-trade Risk Agent", "Verifica límites antes de cualquier orden", "Veto; no aprueba ejecución real"],
      ["AG-13", "Post-trade Risk Agent", "Recalcula exposición y VaR tras cada operación", "Lectura"],
      ["AG-15", "Funding & Basis Agent", "Mide funding y basis spot-perpetuo", "Lectura de mercado"],
      ["AG-16", "Liquidity Risk Agent", "Estima días para liquidar y liquidity-at-risk", "Lectura"],
      ["AG-17", "Collateral Optimization Agent", "Propone asignación de colateral con haircuts", "Propuesta; no mueve colateral"],
      ["AG-22", "P&L Attribution Agent", "Atribuye P&L por estrategia, activo y costo", "Lectura"],
    ] },
    CUST: { label: "Custodia, NAV y conciliación", owner: "Back-office", agents: [
      ["AG-18", "Custody Monitoring Agent", "Vigila saldos y movimientos por custodio", "Lectura; whitelist inmutable para agentes"],
      ["AG-19", "Wallet Reconciliation Agent", "Concilia wallets on-chain contra ledger", "Lectura on-chain"],
      ["AG-20", "Exchange Reconciliation Agent", "Concilia trades, fees y funding de exchanges", "Lectura de estados"],
      ["AG-21", "NAV Calculation Agent", "Calcula NAV preliminar con fuentes y método", "Cálculo; NAV aprobado lo firma una persona"],
      ["AG-31", "Investor Reporting Agent", "Redacta reporte para inversionistas con citas", "Borrador; publicación humana"],
    ] },
    GOV: { label: "Raúl · Conducta, cumplimiento y gobierno", owner: "Gobierno", agents: [
      ["AG-03", "Raúl Behavioral Policy Agent", "Explica escenarios y sesgos agregados (prospectos, pánico cambiario)", "Análisis; nunca manipula usuarios ni límites"],
      ["AG-23", "Compliance Workflow Agent", "Prepara expediente KYB/screening para el oficial", "Borrador; decide el oficial de cumplimiento"],
      ["AG-29", "Incident Response Agent", "Abre incidente y runbook ante anomalías", "Crear incidente; no cambia producción"],
      ["AG-30", "Audit Evidence Agent", "Empaqueta evidencia firmada por corrida", "Solo agregar"],
      ["AG-32", "Model Governance Agent", "Versiona modelos, parámetros y aprobaciones", "Registro; no despliega"],
    ] },
    QDATA: { label: "Quantum, datos e investigación", owner: "Research", agents: [
      ["AG-04", "Quantum Research Agent", "Formula QUBO y corre experimentos en simulador", "Sin conexión a ejecución real"],
      ["AG-05", "Market Data Quality Agent", "Detecta datos stale, outliers y feeds divergentes", "Lectura; puede marcar dato como no apto"],
      ["AG-06", "BTC Analytics Agent", "Analiza liquidez y estructura de mercado BTC", "Lectura"],
      ["AG-07", "Stablecoin Risk Agent", "Evalúa emisor, reservas, depeg y redención", "Lectura de fuentes públicas"],
      ["AG-33", "Research Memory & Knowledge Agent", "Mantiene memoria institucional citada", "Lectura/escritura en base de conocimiento"],
    ] },
  };

  /** Construye una corrida: orden de núcleos + salidas por agente {código: [salida, etiqueta]}. */
  function corrida(orden, salidas) {
    return orden.map((code) => {
      const h = CATALOGO[code];
      return { code, label: h.label, owner: h.owner, agents: h.agents.map(([c, n, m, p]) => [c, n, m, salidas[c] ? salidas[c][0] : "", salidas[c] ? salidas[c][1] : "", p]) };
    });
  }

  const EXT = [["SPEI", "Participante SPEI (proveedor)", "AG-26"], ["BANK", "Banco corresponsal", "AG-27"], ["EXCH", "Exchange (lectura)", "AG-20"], ["CUSTO", "Custodio calificado", "AG-18"], ["SAT", "CFDI / SAT", "AG-28"], ["ORAC", "Fuentes de precio", "AG-05"], ["QSIM", "Simulador cuántico", "AG-04"], ["OTC", "Contraparte OTC", "AG-17"]];

  const scenarios = [
    {
      id: "P1", nombre: "Pago MXN → CNY a proveedor en Shenzhen", cat: "Core L4",
      master: { code: "L4", label: "Coordinador maestro" },
      validador: "Validador independiente",
      operacion: [["Cliente", "Importadora PyME (ficticia)"], ["Monto", "USD 30,000.00"], ["Ruta", "MXN (SPEI) → proveedor autorizado → CNY"], ["Incoterm", "FOB Shenzhen"], ["Estado", "Propuesta, no ejecutada"]],
      segregacion: { titulo: "Ledger B · clientes", filas: [["Balance", "Aislado: cuenta concentradora de clientes (simulado)"], ["Permisos", "Cálculo y borrador; sin liberar fondos"], ["Fases", "Core · Gobierno · Datos · Cierre"]] },
      hubs: corrida(["QDATA", "CORE", "GOV", "GERRY", "CUST"], {
        "AG-05": ["Tipo de cambio de 3 fuentes; divergencia 4 bps < umbral 25 bps.", "HECHO"],
        "AG-07": ["Ruta stablecoin descartada para este cliente: requiere dictamen legal y proveedor aprobado.", "RIESGO"],
        "AG-33": ["Recupera 2 operaciones previas del mismo proveedor (datos sintéticos).", "SIMULACIÓN"],
        "AG-01": ["Plan: cotizar 2 rieles, medir exposición, preparar instrucción y expediente.", "HECHO"],
        "AG-27": ["SWIFT vía banco: costo total $9,840 MXN; proveedor FX autorizado: $7,215 MXN (simulado).", "SIMULACIÓN"],
        "AG-14": ["Exposición CNY a 30 días: ±$31,200 MXN ante movimiento de 2 %.", "SIMULACIÓN"],
        "AG-25": ["Saldo MXN alcanza; caja a 13 semanas sin déficit tras el pago (simulado).", "SIMULACIÓN"],
        "AG-28": ["Factura del proveedor + pedimento previsto; IVA de importación separado de costo.", "HIPÓTESIS"],
        "AG-24": ["Sin patrones inusuales en 90 días de historial sintético.", "SIMULACIÓN"],
        "AG-26": ["Instrucción de pago redactada con idempotency key pmx-pay-7f3a.", "HECHO"],
        "AG-23": ["Expediente KYB del proveedor completo 6/6; screening de sanciones sin coincidencias (simulado).", "SIMULACIÓN"],
        "AG-03": ["Cliente con historial de pánico cambiario: mostrar escenario, no empujar cobertura.", "HIPÓTESIS"],
        "AG-30": ["Evidencia empaquetada: 9 documentos, 14 eventos firmados.", "HECHO"],
        "AG-12": ["Pre-trade: forward sintético no autorizado para este cliente; solo informar exposición.", "RIESGO"],
        "AG-19": ["Sin movimientos on-chain en esta operación: conciliación bancaria únicamente.", "HECHO"],
      }),
      externos: EXT,
      ruta: "MXN (SPEI) → proveedor FX autorizado → CNY · expediente comercial · exposición cambiaria · aprobación humana · conciliación",
      gate: "Instrucción de pago USD 30,000 queda en PROPUESTO: requiere aprobación del tesorero y del oficial de cumplimiento.",
      cierre: "Asiento propuesto al ledger B por sistema autorizado; hash encadenado y conciliación T+0 programada (simulado).",
      phone: {
        app: "PAYMEX Finance", lugar: "Tesorería · CDMX", titulo: "Pago en curso", ref: "PO-2026-94811", monto: "USD 30,000.00", cta: "Iniciar orquestación",
        home: { saldoLabel: "Saldo MXN · ledger clientes (B)", saldo: "$1,284,560.00", pill: "SIMULACIÓN · segregado", alertas: 2,
          chips: ["Pagos", "FX", "Expedientes", "Caja"],
          cards: [["Proveedor Shenzhen", "PO-2026-94811 · FOB", "USD 30,000", "por aprobar", "#0d6e57"], ["Exposición CNY", "30 días · ±2 %", "$31,200", "MXN sensib.", "#8f5cff"], ["Caja 13 semanas", "sin déficit", "OK", "simulado", "#1f6feb"]] },
        docs: [["Factura comercial.pdf", "AG-28"], ["Cotización de rieles.json", "AG-27"], ["Exposición FX.csv", "AG-14"], ["KYB proveedor.pdf", "AG-23"], ["Instrucción de pago (borrador).json", "AG-26"], ["Evidencia firmada.zip", "AG-30"]],
        fin: { titulo: "Pago aprobado · listo para proveedor autorizado", texto: "La instrucción queda firmada para enviarse por un proveedor habilitado. En la demo no sale ningún peso.", kpiLabel: "Ahorro estimado", kpi: "$2,625 MXN" },
      },
      metrics: [["33", "agentes con misión y permiso propios", "PROPUESTA"], ["6", "ledgers segregados (A–F)", "PROPUESTA"], ["23", "pruebas Rust en verde: dinero, ledger y riesgo", "HECHO"], ["$2,625", "ahorro por pago, simulado", "SIMULACIÓN"]],
      h2: "Un pago internacional que se puede explicar línea por línea",
      lead: "El tesorero toca un botón. Treinta y tres agentes no deciden por él: cotizan rieles, miden exposición, arman el expediente y le dejan una propuesta firmada. La última palabra es humana, y el ledger es de Rust.",
    },
    {
      id: "P2", nombre: "NAV diario y cierre del fondo Gerry", cat: "Fondo",
      master: { code: "L4", label: "Coordinador maestro" },
      validador: "Validador de NAV",
      operacion: [["Vehículo", "Fondo Gerry V1 (concepto)"], ["Fecha", "Cierre diario T"], ["Activos", "BTC, ETH, SOL, WBTC, USDC"], ["Estrategias", "Basis, delta-neutral, FX"], ["Estado", "NAV preliminar"]],
      segregacion: { titulo: "Ledger C · fondo", filas: [["Balance", "Aislado: vehículo del fondo (simulado)"], ["Permisos", "Lectura y cálculo; sin retiros"], ["Fases", "Datos · Gerry · Custodia · Cierre"]] },
      hubs: corrida(["QDATA", "GERRY", "CUST", "GOV", "CORE"], {
        "AG-05": ["Precios de cierre: 4 fuentes, 1 feed SOL marcado stale y excluido.", "HECHO"],
        "AG-06": ["Profundidad BTC ±1 %: suficiente para marcar a mercado sin descuento (simulado).", "SIMULACIÓN"],
        "AG-07": ["USDC dentro de banda ±0.20 %; WBTC con riesgo de puente/redención declarado.", "RIESGO"],
        "AG-02": ["Plan de cierre: posiciones, funding, colateral, P&L y NAV preliminar.", "HECHO"],
        "AG-13": ["Exposición neta residual +1.8 % NAV: delta-neutral no es delta cero.", "RIESGO"],
        "AG-15": ["Funding pagado en 24 h: −$412.30 USD; basis BTC anualizada 7.9 % (simulado).", "SIMULACIÓN"],
        "AG-16": ["Días para liquidar 95 % del libro: 1.4 (simulado).", "SIMULACIÓN"],
        "AG-17": ["Colateral libre 38 %; haircut USDC 2 %, WBTC 15 % (política demo).", "HIPÓTESIS"],
        "AG-22": ["P&L diario +$3,940.12: basis +$4,494.42, funding −$412.30, fees −$142.00 (simulado).", "SIMULACIÓN"],
        "AG-18": ["Saldos de 2 custodios coinciden con ledger C.", "SIMULACIÓN"],
        "AG-19": ["12 wallets conciliadas; 0 diferencias.", "SIMULACIÓN"],
        "AG-20": ["Exchange A: 1 fee faltante de $3.10 marcada como excepción.", "RIESGO"],
        "AG-21": ["NAV preliminar: $4,812,330.55 USD · método y fuente por línea.", "SIMULACIÓN"],
        "AG-31": ["Borrador de carta diaria al inversionista con citas a fuentes.", "HECHO"],
        "AG-32": ["Modelo de valuación v1.3 vigente; sin cambios no aprobados.", "HECHO"],
        "AG-30": ["Paquete de evidencia del cierre: 21 archivos, hash raíz registrado.", "HECHO"],
      }),
      externos: EXT,
      ruta: "precios multi-fuente → posiciones → funding/basis → colateral → conciliación custodios/exchanges → NAV preliminar → NAV aprobado (humano)",
      gate: "NAV preliminar $4,812,330.55 con 1 excepción abierta: requiere firma del responsable de valuación para pasar a NAV aprobado.",
      cierre: "NAV aprobado sellado en ledger C; excepción de $3.10 queda en seguimiento con responsable.",
      phone: {
        app: "PAYMEX Finance", lugar: "Fondo Gerry · cierre", titulo: "Cierre de NAV en curso", ref: "NAV-2026-12-18", monto: "USD 4.81 M (simulado)", cta: "Iniciar cierre",
        home: { saldoLabel: "NAV preliminar · ledger fondo (C)", saldo: "$4,812,330", pill: "SIMULACIÓN · no auditado", alertas: 1,
          chips: ["NAV", "Riesgo", "Custodia", "Inversionistas"],
          cards: [["Basis BTC", "spot vs perp", "7.9 %", "anualizada", "#0d6e57"], ["Exposición neta", "residual", "+1.8 %", "del NAV", "#e2483d"], ["Custodios", "2 de 2 conciliados", "OK", "simulado", "#1f6feb"]] },
        docs: [["Precios de cierre.csv", "AG-05"], ["Funding y basis.json", "AG-15"], ["P&L por estrategia.csv", "AG-22"], ["Conciliación custodios.pdf", "AG-18"], ["Conciliación exchanges.csv", "AG-20"], ["NAV preliminar.pdf", "AG-21"], ["Carta al inversionista (borrador).md", "AG-31"]],
        fin: { titulo: "NAV aprobado y sellado", texto: "Preliminar, calculado y aprobado no son lo mismo: aquí lo firma una persona con evidencia.", kpiLabel: "Horas de cierre", kpi: "−6 h (est.)" },
      },
      metrics: [["3", "estados del NAV: preliminar, calculado, aprobado", "PROPUESTA"], ["16", "agentes en el cierre diario", "PROPUESTA"], ["1", "excepción abierta, no escondida", "SIMULACIÓN"], ["0", "retiros que un agente puede ordenar", "HECHO"]],
      h2: "Un NAV que se puede reconstruir, no solo reportar",
      lead: "Cada número del cierre trae fuente, hora, método y estado de conciliación. Si un feed está viejo, se excluye. Si falta una fee, se ve. Delta-neutral no significa riesgo cero, y la pantalla lo dice.",
    },
    {
      id: "P3", nombre: "Experimento QUBO: rebalanceo bajo restricciones", cat: "Quantum Lab",
      master: { code: "L4", label: "Coordinador maestro" },
      validador: "Validador de experimento",
      operacion: [["Problema", "Elegir K de 8 bloques del portafolio"], ["Baseline", "Enumeración exacta + recocido"], ["Cuántico", "QAOA p=1 en simulador"], ["Hardware", "Ninguno"], ["Estado", "Investigación"]],
      segregacion: { titulo: "Laboratorio aislado", filas: [["Balance", "Sin acceso a ledgers"], ["Permisos", "Datos versionados; sin ejecución"], ["Fases", "Datos · Gerry · Gobierno · Cierre"]] },
      hubs: corrida(["QDATA", "GERRY", "GOV", "CUST", "CORE"], {
        "AG-05": ["Dataset v2026.12.18 congelado: 8 bloques, rendimientos y covarianzas sintéticos.", "SIMULACIÓN"],
        "AG-33": ["Literatura: QAOA a esta escala no muestra ventaja frente a solvers exactos.", "HIPÓTESIS"],
        "AG-04": ["QUBO con penalización de cardinalidad P=4 formulada y validada en Rust.", "HECHO"],
        "AG-02": ["Plan: baseline fuerte, 5 semillas, simulador, comparación end-to-end.", "HECHO"],
        "AG-08": ["Restricciones: K=4, concentración ≤ 40 %, liquidez mínima por bloque.", "HECHO"],
        "AG-10": ["Sin look-ahead: covarianzas estimadas con ventana anterior al rebalanceo.", "HECHO"],
        "AG-12": ["Resultado no conectable a órdenes: experimento sin ruta de ejecución.", "HECHO"],
        "AG-32": ["Experimento registrado: código, semillas, versión de datos y criterio de ventaja.", "HECHO"],
        "AG-30": ["Resultados negativos publicados igual que los positivos.", "HECHO"],
      }),
      externos: EXT,
      ruta: "problema financiero → representación canónica (Rust) → QUBO → simulador → verificación de restricciones → comparación contra baseline clásico → decisión humana",
      gate: "Reporte del experimento listo: el baseline exacto gana; se recomienda NO usar QAOA en producción. Requiere revisión del comité de modelos.",
      cierre: "Experimento archivado con veredicto 'sin ventaja' y condiciones para reintentar (n > 30, ruido medido).",
      phone: {
        app: "PAYMEX Finance", lugar: "Quantum Lab", titulo: "Experimento en curso", ref: "QX-0007", monto: "8 qubits · simulador", cta: "Iniciar experimento",
        home: { saldoLabel: "Laboratorio · sin acceso a fondos", saldo: "QX-0007", pill: "INVESTIGACIÓN · sin ejecución", alertas: 0,
          chips: ["Experimentos", "Baselines", "Datos", "Veredictos"],
          cards: [["Baseline exacto", "256 combinaciones", "óptimo", "referencia", "#0d6e57"], ["QAOA p=1", "simulador de estado", "gap > 0", "ver resultado", "#8f5cff"], ["Criterio de ventaja", "predefinido", "no cumple", "honesto", "#e2483d"]] },
        docs: [["Dataset congelado.parquet", "AG-05"], ["Formulación QUBO.json", "AG-04"], ["Restricciones.yaml", "AG-08"], ["Registro de experimento.md", "AG-32"], ["Reporte de comparación.pdf", "AG-30"]],
        fin: { titulo: "Experimento cerrado: sin ventaja cuántica", texto: "Publicamos el resultado negativo. Así se gana credibilidad con un comité de inversión.", kpiLabel: "Decisión", kpi: "Investigar" },
      },
      metrics: [["8", "qubits simulados, cero hardware", "HECHO"], ["256", "combinaciones del baseline exacto", "HECHO"], ["0", "órdenes que un experimento puede enviar", "HECHO"], ["1", "criterio de ventaja fijado antes de correr", "PROPUESTA"]],
      h2: "Computación cuántica sin humo",
      lead: "Rust valida el problema, lo convierte en QUBO y compara contra el mejor método clásico disponible. Si no hay ventaja medida, lo decimos. Eso también es producto.",
    },
  ];

  const agentRows = Object.values(CATALOGO).flatMap((h) => h.agents.map(([c, n, m, p]) => [c, n, h.label, m, p, c === "AG-12" ? "Veto de riesgo; ejecución real con autorización independiente" : "Humano responsable del núcleo"])).sort((a, b) => a[0].localeCompare(b[0]));

  window.PAYMEX_SITE = {
    repo: "Pay-Mex-Pro", rama: "claude/relaxed-newton-chx8zk", hoja: "Hoja 1",
    titulo: "PAYMEX Pro", subtitulo: "Infraestructura financiera institucional Rust-first",
    escenarioLabel: "Corrida",
    aviso: "Demo con datos simulados.",
    avisoSub: "Ninguna llamada a SPEI, bancos, exchanges ni custodios. Los ledgers A–F nunca comparten balances, llaves ni permisos.",
    nav: [["consola", "Consola"], ["producto", "Producto"], ["tesis", "Tesis"], ["arquitectura", "Rust"], ["riesgo", "Riesgo"], ["quantum", "Quantum"], ["agentes", "33 agentes"], ["hoja2", "Hoja 2"]],
    deploy: "Despliegue: Vercel, proyecto pay-mex-pro (estático)",
    scenarios,
    tesis: {
      kicker: "Carta a los fondos de venture capital de México",
      h2: "No les vendo un rendimiento. Les vendo la infraestructura que demuestra qué pasó con cada peso.",
      bloques: [
        ["", [
          "Voy a empezar por lo incómodo, porque en este negocio lo incómodo es lo único que vale la pena discutir. Mover dinero entre México, Estados Unidos y China sigue siendo una cadena de hojas de cálculo, llamadas, PDFs y fe. La empresa paga spreads que no ve, el tesorero no sabe cuánta exposición tiene hasta que el tipo de cambio ya le pegó, y el fondo cripto concilia a mano lo que su custodio dice contra lo que su exchange dice contra lo que su contador dice.",
          "Nadie pierde el sueño por un problema de UX. Se pierde el sueño cuando el auditor pregunta por qué el NAV de ayer no cuadra y nadie puede reconstruirlo.",
        ]],
        ["Lo difícil", [
          "Lo difícil no es poner una pantalla bonita encima de un banco. Lo difícil es que cada movimiento sea autorizable, trazable, conciliable y, cuando la naturaleza del sistema lo permite, reversible. Eso no se arregla con marketing. Se arregla con un ledger de doble entrada que se niega a aceptar un asiento que no cuadra, que no deja que el dinero de un cliente toque el dinero del fondo, y que no deja escribir a ningún agente de inteligencia artificial. Lo escribimos en Rust. Tiene pruebas. Pasan.",
        ]],
        ["Lo que construimos", [
          "PAYMEX Pro es la capa institucional: pagos y tesorería, activos digitales, el motor de operaciones del fondo Gerry Hedge & Ops, un motor de riesgo que falla de forma segura y un laboratorio cuántico que tiene prohibido acercarse a una orden real. Encima corre una orquestación de treinta y tres agentes con misión acotada y permisos mínimos. Investigan, concilian, simulan y proponen. No retiran fondos, no cambian beneficiarios, no mueven límites. Una persona aprueba.",
        ]],
        ["La verdad incómoda", [
          "Hoy no tenemos clientes pagadores, licencias, AUM ni rendimientos que mostrarles, y no vamos a fingir lo contrario. Lo que ven en esta página es una demo con datos simulados y un núcleo de software real. Si alguien les presenta un fondo cripto con arbitraje sin riesgo y cobertura perfecta, salgan de la junta. Delta-neutral no es riesgo cero. Una stablecoin no es dinero bancario. Y una ventaja cuántica sin comparación justa contra el mejor método clásico es un comunicado de prensa, no una ventaja.",
        ]],
        ["Por qué ahora, por qué México", [
          "Porque el corredor comercial con Asia es real, la regulación de pagos y activos virtuales obliga a tener evidencia, y los fondos institucionales que quieren exposición a activos digitales no van a firmar con quien no pueda producir un NAV reconstruible. El mercado bajista limpió el ruido. Es el momento de construir infraestructura que aguante una auditoría.",
        ]],
        ["Qué haríamos con su dinero", [
          "Noventa días para un MVP que no maneja fondos de terceros: ledger, tesorería, conciliación y riesgo en simulación con tres pilotos de diseño. Después, solo con dictamen legal y proveedores autorizados, conectores reales. El capital compra hitos verificables: pilotos con métricas, primeros ingresos de software, y una estructura legal revisada para el fondo. No compra un logo más grande.",
        ]],
        ["Cómo sabremos que funciona", [
          "Cuando un tesorero vuelva a usarlo sin que lo persigamos. Cuando el cierre del fondo baje de un día a horas y el auditor no encuentre diferencias. Cuando el primer piloto se convierta en contrato. Si eso no pasa en noventa días, lo diremos y cambiaremos de rumbo. Así se construyen compañías que duran.",
        ]],
      ],
      firma: "— Equipo fundador de PAY MEX. Ningún dato de esta carta es tracción; todo número operativo de la página está etiquetado.",
    },
    globales: [
      { id: "una-pagina", kicker: "A · Tesis en una página", titulo: "Pagos, tesorería, activos digitales y riesgo institucional en una sola fuente de verdad", type: "cards",
        items: [
          ["Problema", "Flujos MX–US–CN fragmentados: spreads invisibles, exposición cambiaria tardía, conciliación manual entre banco, exchange y custodio.", "CONTEXTO"],
          ["Cliente inicial", "Tesorerías B2B e importadores con pagos recurrentes; después, fondos de activos digitales que necesitan NAV reconstruible.", "HIPÓTESIS"],
          ["Producto", "Ledger segregado + orquestación de pagos vía proveedores habilitados + riesgo + conciliación + agentes con aprobación humana.", "PROPUESTA"],
          ["Diferenciador", "Integración verificable de pagos, tesorería, activos digitales y riesgo. No es wallet, exchange ni pantalla de trading.", "PROPUESTA"],
          ["Lo que no prometemos", "Rendimientos, capital protegido, arbitraje sin riesgo, liquidez garantizada ni superioridad cuántica.", "HECHO"],
          ["Cifra de mercado", "“$130B+ USD” del documento aportado: sin fuente, periodo ni metodología. Se trata como hipótesis por validar.", "HIPÓTESIS"],
        ] },
      { id: "definido", kicker: "B · Qué está definido y qué no", titulo: "Separamos lo que el usuario definió, lo que proponemos y lo que falta investigar", type: "tags",
        items: [
          ["CONTEXTO", "Corredor México–China, SPEI vía participantes, MXN/USD/CNY", "Recuperado del material de PAYMEX CORE L4."],
          ["CONTEXTO", "Gerry Hedge & Ops como motor del fondo; Bitinvestment como referencia", "Bitinvestment no se trata como entidad regulada, custodio ni contraparte aprobada."],
          ["CONTEXTO", "33 subagentes y tres orquestadores L4", "Convertidos en catálogo con permisos; ninguno está desplegado en producción."],
          ["PROPUESTA", "Rust como núcleo de dominio, ledger, riesgo y ejecución", "Python solo para investigación; TypeScript para la terminal."],
          ["PROPUESTA", "Seis ledgers segregados A–F", "Operativo, clientes, fondo, administradora, colateral y reservas."],
          ["HIPÓTESIS", "Tickets de pricing USD 25k–75k/mes, 35–85 bps, 1.5/20", "Hipótesis comerciales para modelar; no precios de mercado."],
          ["RIESGO", "Stablecoins y WBTC como rieles", "Riesgo de emisor, puente, redención y jurisdicción; sin dictamen legal no se usan."],
          ["RIESGO", "Latencias 84 µs / 1.2 ms / 310 µs del documento", "Ilustrativas. Solo publicaremos benchmarks medidos."],
        ] },
      { id: "arquitectura", kicker: "C · Arquitectura Rust-first", titulo: "Rust coordina y valida; los demás lenguajes son motores, no fuentes de verdad", type: "layers",
        capas: [
          ["Terminal institucional", ["Next.js / TypeScript (futuro)", "esta demo estática", "RBAC + aprobaciones"]],
          ["API y servicios", ["api-gateway (Axum)", "gRPC (Tonic)", "OpenTelemetry", "idempotency keys"]],
          ["Núcleo de dominio (Rust)", ["paymex-money ✓", "paymex-ledger ✓", "paymex-risk ✓", "paymex-domain", "paymex-audit", "paymex-reconciliation"], true],
          ["Mercado y ejecución (Rust)", ["paymex-market-data", "paymex-pricing", "paymex-order-management", "paymex-execution (paper)"], true],
          ["Agentes y laboratorio", ["paymex-agents: identidad, permisos, colas", "paymex-quantum: QUBO, baseline, registro", "Python aislado detrás de adaptadores"]],
          ["Persistencia y eventos", ["PostgreSQL (ledger durable)", "Kafka / Redpanda / NATS tras evaluación", "Redis solo caché"]],
          ["Adaptadores externos", ["Bancos/SPEI vía participantes", "Custodios", "Exchanges (lectura)", "Proveedores cuánticos"]],
        ],
        nota: "✓ = crate implementado y probado en este repositorio. El resto es diseño. Nunca f64 para dinero, saldos ni NAV." },
      { id: "segregacion", kicker: "D · Entidades y segregación", titulo: "Seis ledgers que no se tocan entre sí", type: "table",
        cols: ["Clase", "Qué contiene", "Llaves y firmas", "Quién aprueba movimientos", "Regla dura"],
        rows: [
          ["A · Operativo PAYMEX", "Activos y pasivos operativos", "Propias", "Finanzas + segundo firmante", "No cubre pérdidas de clientes ni del fondo"],
          ["B · Clientes", "Fondos de clientes en cuentas concentradoras", "Separadas", "Tesorería + cumplimiento", "Nunca se usan para operación propia"],
          ["C · Fondo", "Activos del vehículo (por fondo)", "Por vehículo", "Comité + custodio", "Prohibido cubrir otro fondo"],
          ["D · Administradora", "Activos propios del gestor", "Propias", "Dirección", "Fees solo devengadas y documentadas"],
          ["E · Colateral comprometido", "Colateral identificado por contraparte", "Del custodio", "Riesgo", "Haircut y asignación explícitos"],
          ["F · Reservas", "Reservas que respaldan obligaciones", "Separadas", "Comité de riesgo", "Conciliación diaria independiente"],
        ],
        nota: "paymex-ledger rechaza con CrossEntityPosting cualquier asiento que toque cuentas de dos entidades. Las transferencias internas son dos asientos con cuentas puente." },
      { id: "mvp", kicker: "E · MVP de 90 días", titulo: "Empezamos por el ledger, no por la interfaz", type: "timeline",
        items: [
          ["Días 1–15", "Diseño y validación", "Entidad, jurisdicción y producto; mapa regulatorio con abogados; threat model; 20 entrevistas con tesoreros.", "Sin dictamen legal no hay conectores reales."],
          ["Días 16–30", "Núcleo Rust", "paymex-money, paymex-ledger y paymex-risk (hechos) + paymex-audit y PostgreSQL.", "Migraciones y backups probados desde el día uno."],
          ["Días 31–60", "Tesorería y conciliación", "Importación de estados bancarios, conciliación, exposición FX y expediente de pago. Tres pilotos de diseño.", "Calidad de datos de los clientes."],
          ["Días 61–75", "Riesgo y paper trading", "Motor de riesgo en simulación, kill-switch, NAV preliminar con datos sintéticos.", "No confundir paper con producción."],
          ["Días 76–90", "Decisión", "Convertir un piloto a contrato de software como objetivo; continuar, pivotar o cerrar con evidencia.", "Ingresos no garantizados."],
        ] },
      { id: "crate", kicker: "F + G · Primer crate y prototipo de ledger", titulo: "Por qué paymex-money va primero", type: "code",
        body: `# Ejecutado en este repositorio (cargo 1.97, ${"2026-12-18"})
$ cargo test
paymex-money   8 passed  — parseo exacto, redondeo bancario, FX con escalas,
                           IVA/retención separados, comisión+neto == bruto (10,000 casos)
paymex-ledger  8 passed  — cuadre por moneda, segregación entre entidades,
                           agentes sin escritura, idempotencia, cadena SHA-256
paymex-risk    7 passed  — límites, datos stale, kill-switch con 2 aprobaciones,
                           VaR/ES históricos en bps enteros
$ cargo clippy --all-targets -- -D warnings   # sin advertencias

// Un agente intenta escribir en el ledger:
let mut t = tx("k1", &fondo, &[("fondo:banco:mxn", mxn("1")), ("fondo:capital:mxn", mxn("-1"))]);
t.actor = Actor::Agent("AG-21 NAV".into());
assert_eq!(l.post(t), Err(LedgerError::AgentWriteForbidden("AG-21 NAV".into())));`,
        nota: "Todo lo demás depende del tipo Money: si el dinero no es exacto, ni el ledger, ni el NAV, ni el riesgo lo son. Código en crates/." },
      { id: "riesgo", kicker: "H · Motor de riesgo en modo simulación", titulo: "Falla de forma segura: si duda, rechaza", lead: "Libro delta-neutral sintético del vehículo C. Prueba a simular datos viejos o activar el kill-switch: reactivarlo exige dos personas distintas.", type: "risk",
        semilla: 1218, volBps: 165,
        posiciones: [["BTC spot", 30000000, 30000000], ["BTC perpetuo", -29000000, 1500000], ["ETH spot", 10000000, 10000000], ["ETH perpetuo", -9500000, 600000], ["USDC (colateral)", 0, 6000000], ["SOL spot", 2500000, 2500000]],
        limites: [
          ["Exposición neta / NAV", (x) => (Math.abs(x.net) / x.nav) * 100, 15, "%"],
          ["Exposición bruta / NAV", (x) => (x.gross / x.nav) * 100, 200, "%"],
          ["VaR 1 día / NAV", (x) => (x.v.varCents / x.nav) * 100, 4, "%"],
          ["Concentración mayor posición", (x) => (30000000 / x.gross) * 100, 40, "%"],
        ],
        nota: "SIMULACIÓN. VaR es una métrica, no una garantía ni un sustituto de Expected Shortfall y stress tests. Implementación de referencia: crates/paymex-risk." },
      { id: "quantum", kicker: "I · Portafolio: solver clásico vs QUBO/QAOA simulado", titulo: "Comparación justa, end-to-end, con el resultado que salga", type: "qubo",
        activos: ["BTC", "ETH", "SOL", "Basis BTC", "Basis ETH", "USDC carry", "FX MXN hedge", "Tokenized T-bill"],
        problema: { mu: [0.42, 0.36, 0.48, 0.12, 0.10, 0.05, 0.03, 0.045], lambda: 1.2, K: 4, P: 4,
          cov: (() => { const v = [0.55, 0.62, 0.85, 0.06, 0.07, 0.01, 0.04, 0.005]; const c = [[1, .8, .7, .1, .1, 0, 0, 0], [.8, 1, .75, .1, .1, 0, 0, 0], [.7, .75, 1, .05, .05, 0, 0, 0], [.1, .1, .05, 1, .5, .1, 0, .1], [.1, .1, .05, .5, 1, .1, 0, .1], [0, 0, 0, .1, .1, 1, 0, .3], [0, 0, 0, 0, 0, 0, 1, 0], [0, 0, 0, .1, .1, .3, 0, 1]]; return c.map((r, i) => r.map((x, j) => x * v[i] * v[j])); })() },
        nota: "SIMULACIÓN con datos sintéticos. El QAOA corre en un simulador de vector de estado en tu navegador (256 amplitudes); no hay hardware cuántico. Criterio de ventaja fijado antes: igualar el óptimo con menor tiempo end-to-end. No se cumple." },
      { id: "agentes", kicker: "Catálogo y matriz de permisos", titulo: "Los 33 agentes: misión, núcleo y lo que tienen prohibido", type: "table",
        cols: ["Código", "Agente", "Núcleo", "Misión", "Permiso", "Escala a"], rows: agentRows,
        nota: "Ningún agente puede retirar fondos, cambiar beneficiarios, modificar límites críticos, desplegar código ni activar estrategias productivas. Ninguno está desplegado: es el diseño a implementar." },
      { id: "decisiones", kicker: "J · Matriz de decisiones", titulo: "Implementar ahora, investigar, posponer o descartar", type: "table", tagCol: 1,
        cols: ["Tema", "Decisión", "Por qué"],
        rows: [
          ["Ledger, dinero exacto, auditoría", "HECHO", "Implementado y probado; base de todo lo demás."],
          ["Tesorería + conciliación + FX visible", "PROPUESTA", "Implementar ahora: dolor frecuente y sin licencia de custodia."],
          ["Motor de riesgo en simulación", "PROPUESTA", "Implementar ahora en paper; producción después."],
          ["Stablecoins como riel de liquidación", "HIPÓTESIS", "Investigar con dictamen legal y proveedor autorizado."],
          ["Stablecoin propia", "RIESGO", "Descartar por ahora: requiere reservas, redención, gobernanza y regulación."],
          ["Fondo Gerry con capital de terceros", "RIESGO", "Posponer hasta estructura legal, custodio y administrador."],
          ["QAOA / annealing en producción", "RIESGO", "Descartar hasta superar el protocolo de ventaja."],
          ["Minería, data centers, gas asociado", "HIPÓTESIS", "Posponer: proyectos separados con análisis propio."],
        ] },
      { id: "pricing", kicker: "Pricing institucional · hipótesis del documento", titulo: "Escenarios de software, no ingresos garantizados", type: "econ",
        escenarios: {
          conservador: { cuentas: 3, arpa: 5000, cac: 18000, margen: 0.65, churn: 0.03 },
          base: { cuentas: 8, arpa: 9000, cac: 25000, margen: 0.72, churn: 0.02 },
          favorable: { cuentas: 15, arpa: 15000, cac: 30000, margen: 0.78, churn: 0.012 },
        },
        nota: "SIMULACIÓN. ARPA de tesorerías enterprise (ticket 2: USD 5k–15k/mes) sin bps de volumen, que requieren revisión regulatoria. Tickets 1, 3 y 4 no se modelan hasta validar alcance, estructura legal y CAPEX." },
      { id: "cumplimiento", kicker: "Cumplimiento y gobierno", titulo: "Una lista de reguladores no es cumplimiento", type: "cards",
        items: [
          ["México", "CNBV, Banxico, SAT, UIF y marco de activos virtuales: aplicabilidad por entidad y actividad pendiente de dictamen.", "HIPÓTESIS"],
          ["Estados Unidos", "SEC/CFTC, FinCEN, OFAC y transmisión de dinero estatal solo si se ofrecen servicios bajo su jurisdicción.", "HIPÓTESIS"],
          ["Controles", "KYC/KYB, screening, Travel Rule cuando aplique, segregación, mejor ejecución, conflictos de interés y retención documental.", "PROPUESTA"],
          ["Gobierno de modelos", "Versionado, pruebas, aprobación, rollback y registro de cada cambio de límite o parámetro.", "PROPUESTA"],
          ["Seguridad", "Threat model, secretos en KMS/HSM, sin llaves privadas de clientes, SBOM, cargo-audit, pruebas de resiliencia.", "PROPUESTA"],
          ["Estado actual", "PAYMEX no está autorizado, registrado ni exento de nada. Opera solo como software y demo.", "HECHO"],
        ] },
      { id: "roadmap", kicker: "Roadmap", titulo: "Seis fases, cada una con su propia evidencia", type: "timeline",
        items: [
          ["Fase 0", "Diseño y validación", "Entidad, regulación, ledger, threat model, unit economics."],
          ["Fase 1", "Core software", "Tesorería, conciliación, FX visible, pagos vía proveedores habilitados."],
          ["Fase 2", "Activos digitales", "Custodia vía terceros, wallets segregadas, paper trading y monitor de riesgo."],
          ["Fase 3", "Bitinvestment / Gerry Quant", "Backtesting reproducible, NAV, middle/back-office; capital real solo con estructura legal.", "Riesgo regulatorio y de contraparte."],
          ["Fase 4", "Agentes", "Investigación, conciliación, riesgo y reporting con permisos mínimos y evaluación."],
          ["Fase 5", "Quantum research", "Baselines, simuladores, proveedores; decisión basada en evidencia."],
          ["Fase 6", "Infraestructura vertical", "Banco digital, colocation, data centers y energía: proyectos separados, sin supuestos de acceso.", "No se asume rentabilidad de minería."],
        ] },
    ],
  };
})();
