# Pay-Mex-Pro

Hoja 1 · PAY MEX Pro — infraestructura financiera institucional *Rust-first*, presentada como demo de orquestación (PAY MEX FINANCE).

> **SIMULACIÓN — NO SON RESULTADOS.** Ninguna conexión real a bancos, blockchains, exchanges, ERPs ni proveedores. Los agentes no mueven fondos, no escriben en el ledger y no cambian límites: toda acción sensible requiere aprobación humana.

## Qué contiene

| Ruta | Contenido |
| --- | --- |
| `index.html` | Página estática (sin build). Grafo de agentes, panel de operación, teléfono flotante y Hoja 2. |
| `n4/` | Motor compartido `finance-n4` (CSS + JS vanilla). Idéntico byte a byte en Pay-Mex-Pro, YC-Pay-Mex y PayMexFounder. |
| `site/data.js` | Datos de esta hoja: 33 agentes, escenarios P1–P3, tesis y secciones globales. |
| `site/boot.js` | Arranque del motor. |
| `brand/` | Logos PAYMEX BTC (blanco / negro). |
| `crates/` | Núcleo Rust: `paymex-money` (i128 en unidades menores, sin `f64`), `paymex-ledger` (doble partida, segregación A–F, cadena SHA-256, agentes sin permiso de escritura), `paymex-risk` (límites, kill-switch con 2 aprobadores, VaR/ES en bps). |
| `vercel.json` | Cabeceras de seguridad y CSP `script-src 'self'`. |

## Correr local

```bash
python3 -m http.server 8080
```

Abrir `http://localhost:8080/`. El botón verde corre una demo determinista local; no hace llamadas externas.

## Pruebas (Rust)

```bash
cargo test
cargo clippy --all-targets -- -D warnings
cargo fmt --check
```

## Etiquetas de contenido

HECHO · HIPÓTESIS · SIMULACIÓN · RIESGO · PROPUESTA · CONTEXTO. No hay clientes, ARR, licencias, AUM, rendimientos ni latencias inventados.
