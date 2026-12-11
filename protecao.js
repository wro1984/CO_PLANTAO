/* Proteção: se o app não iniciar (arquivo antigo em cache, erro, falta de arquivo), mostra como recarregar em vez de ficar parado em "Carregando…".
 * O "Recarregar o app" mexe SÓ no que é deste app (o service worker deste escopo e os caches "co-plantao-"): outros apps moram no mesmo endereço
 * (wro1984.github.io) e não podem perder service worker nem cache. */
(function () {
  var PREFIXO = 'co-plantao-';
  function aviso(msg) {
    if (window.PLApp) return;
    var m = document.getElementById('main'); if (!m || m.getAttribute('data-aviso')) return;
    m.setAttribute('data-aviso', '1');
    m.innerHTML = '<div class="card vazio"><p><b>O app não iniciou.</b></p><p class="hint">' + msg + '</p><button class="btn" id="bRecarregar">Recarregar o app</button></div>';
    document.getElementById('bRecarregar').onclick = function () {
      var fim = function () { location.replace(location.pathname + '?r=' + Date.now()); };
      var escopo = new URL('./', location.href).href;
      var ps = [];
      if ('serviceWorker' in navigator) ps.push(navigator.serviceWorker.getRegistrations().then(function (rs) {
        return Promise.all(rs.filter(function (r) { return r.scope === escopo; }).map(function (r) { return r.unregister(); }));
      }));
      if (window.caches) ps.push(caches.keys().then(function (ks) {
        return Promise.all(ks.filter(function (k) { return k.indexOf(PREFIXO) === 0 && k !== PREFIXO + 'dados'; }).map(function (k) { return caches.delete(k); }));
      }));
      Promise.all(ps).then(fim, fim);
    };
  }
  window.addEventListener('error', function (e) { if (!window.PLApp) setTimeout(function () { aviso('Erro ao abrir: ' + (e.message || 'arquivo do app não carregou') + '. Normalmente é uma versão antiga guardada no aparelho.'); }, 300); }, true);
  setTimeout(function () { aviso('Demorou demais para abrir. Normalmente é uma versão antiga do app guardada no aparelho.'); }, 20000);
})();
