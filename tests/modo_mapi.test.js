// Modo MAPI (?mapi): o app aberto dentro do "HUB de Apps" do MAPI recebe os dados por mensagem, sem login do HUB, sem baixar o
// dados.json e sem service worker. Confere o código (o desenho em si é o mesmo do modo normal).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

test('só entra no modo MAPI dentro de um quadro e com ?mapi na URL', () => {
  assert.match(app, /const MODO_MAPI = window\.parent !== window && new URLSearchParams\(location\.search\)\.has\('mapi'\)/);
});

test('no modo MAPI não lê a credencial do HUB nem baixa o dados.json', () => {
  const f = app.slice(app.indexOf('async function buscar()'));
  const antes = f.slice(0, f.indexOf('cred = await K.lerCredHub()'));
  assert.match(antes, /if \(MODO_MAPI\) \{ pedirAoMapi\(\); return; \}/);
});

test('só aceita a mensagem da janela pai e só do tipo certo', () => {
  const f = app.slice(app.indexOf('function receberDoMapi'), app.indexOf('async function iniciar()'));
  assert.match(f, /e\.source !== window\.parent/);
  assert.match(f, /e\.data\.tipo !== 'co-plantao:dados'/);
});

test('o pedido ao MAPI leva só o aviso, sem dado algum', () => {
  const f = app.slice(app.indexOf('function pedirAoMapi'), app.indexOf('function receberDoMapi'));
  assert.match(f, /postMessage\(\{ tipo: 'co-plantao:pronto', versao: APP_VERSION \}, '\*'\)/);
});

test('no modo MAPI não registra service worker', () => {
  assert.match(app, /location\.protocol !== 'file:' && !MODO_MAPI\) navigator\.serviceWorker\.register/);
});

test('os dados do MAPI não vão para o aparelho (sem cache, sem armazenamento)', () => {
  const f = app.slice(app.indexOf('function receberDoMapi'), app.indexOf('async function iniciar()'));
  assert.ok(!/caches|localStorage|indexedDB|\.put\(/.test(f));
});
