/* Arranque: monta la consola con el contenido de este repositorio. */
(function () {
  "use strict";
  const root = document.getElementById("app");
  if (!window.FinanceN4 || !window.PAYMEX_SITE) {
    root.textContent = "No se pudo cargar la demo: faltan archivos estáticos.";
    return;
  }
  window.FinanceN4.mount(root, window.PAYMEX_SITE);
})();
