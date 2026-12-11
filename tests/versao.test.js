// O mesmo número de versão em app.js, cripto.js, sw.js e nos ?v= do index.html (senão o celular fica com arquivos de versões diferentes no cache).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ler = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('versões iguais', () => {
  const app = ler('app.js').match(/APP_VERSION = '([^']+)'/)[1];
  assert.strictEqual(ler('cripto.js').match(/VERSAO = '([^']+)'/)[1], app);
  assert.strictEqual(ler('sw.js').match(/VERSION = '([^']+)'/)[1], app);
  const vs = [...ler('index.html').matchAll(/(?:protecao|config|cripto|plantao|app)\.js\?v=([0-9.]+)/g)].map(m => m[1]);
  assert.strictEqual(vs.length, 5);
  vs.forEach(v => assert.strictEqual(v, app));
});

test('todo arquivo do app está no CORE do service worker e no index.html', () => {
  const core = ler('sw.js'), html = ler('index.html');
  for (const f of ['index.html', 'app.js', 'plantao.js', 'cripto.js', 'config.js', 'protecao.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'])
    assert.ok(core.includes(`'${f}`), f);
  for (const f of ['protecao.js', 'config.js', 'cripto.js', 'plantao.js', 'app.js']) assert.ok(html.includes(`src="${f}?v=`), f);
  const pos = f => html.indexOf(`src="${f}?v=`);
  assert.ok(pos('protecao.js') < pos('config.js') && pos('config.js') < pos('app.js') && pos('cripto.js') < pos('app.js') && pos('plantao.js') < pos('app.js'));
  // o ícone do manifest e do index existem
  for (const f of ['icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png']) assert.ok(fs.existsSync(path.join(__dirname, '..', f)), f);
});

test('sem script inline e o endereço dos dados bate com a CSP', () => {
  const html = ler('index.html');
  assert.ok(!/<script>/.test(html), 'script inline: a CSP não deixa');
  assert.ok(!/ on[a-z]+="/.test(html));
  const csp = html.match(/connect-src ([^;]+);/)[1];
  const fora = csp.match(/https:\/\/[^ ]+/g) || [];
  const cfg = ler('config.js').match(/dados: '(https:\/\/[^/']+)\/[^']*'/);
  assert.ok(cfg, 'config.js sem o endereço dos dados');
  assert.deepStrictEqual(fora, [cfg[1]]);                     // só o Worker dos dados
  assert.match(ler('config.js'), /\/plantao\/'/);            // pasta deste app no Worker
  assert.match(html, /default-src 'self'/);
  assert.match(html, /script-src 'self'/);
  assert.match(html.match(/img-src ([^;]+);/)[1], /^'self' data:$/);
  assert.ok(!/(src|href)="https?:/.test(html));
});

test('o service worker e a proteção só mexem nos próprios caches e service worker', () => {
  const sw = ler('sw.js'), pr = ler('protecao.js');
  assert.ok(sw.includes("k.startsWith('co-plantao-v')"));
  assert.ok(!/caches\.delete\(k\)/.test(sw.replace("keys.filter(k => k.startsWith('co-plantao-v') && k !== CACHE).map(k => caches.delete(k))", '')));
  assert.ok(pr.includes("PREFIXO = 'co-plantao-'") && pr.includes('r.scope === escopo'));       // não derruba o que é de outro app do mesmo endereço
  assert.ok(!/unregister\(\)/.test(pr.replace('rs.filter(function (r) { return r.scope === escopo; }).map(function (r) { return r.unregister(); })', '')));
});

test('a credencial do HUB só é lida (nunca apagada, criada ou gravada)', () => {
  const c = ler('cripto.js'), a = ler('app.js');
  assert.ok(!a.includes('co-hub-acesso'));
  assert.ok(c.includes("indexedDB.open('co-hub-acesso', 1)"));
  assert.ok(c.includes("transaction('cred', 'readonly')"));
  assert.ok(!/deleteDatabase/.test(c + a));
  assert.ok(!/objectStore\([^)]*\)\.(put|add|delete|clear)\(/.test(c));
  const apagados = [...a.matchAll(/caches\.delete\(([^)]*)\)/g)].map(m => m[1]);
  assert.deepStrictEqual(apagados, ['CACHE_DADOS']);
});

test('o app não guarda dado aberto no aparelho (só o pacote cifrado e a preferência "Só eu")', () => {
  const a = ler('app.js');
  assert.ok(!/indexedDB|sessionStorage/.test(a));
  assert.deepStrictEqual([...a.matchAll(/guardar\(([^,]+),/g)].map(m => m[1]), ['CHAVE_SO_EU']);                 // o único uso do armazenamento: a preferência
  assert.deepStrictEqual([...a.matchAll(/\bc\.put\((.*?)\); \}/g)].map(m => m[1]), ['url, r.clone()']);       // o que vai para o cache é a resposta cifrada
});

test('o topo tem o botão de voltar ao HUB, escondido no modo MAPI', () => {
  assert.match(ler('index.html'), /<a class="bhub" id="btHub" href="\/"/);
  assert.match(ler('app.js'), /if \(MODO_MAPI\) \{ const bt = \$\('#btHub'\); if \(bt\) bt\.hidden = true;/);
});

test('a atualização automática para com a tela escondida', () => {
  const a = ler('app.js');
  const f = a.slice(a.indexOf('setInterval(() => {'), a.indexOf("document.addEventListener('visibilitychange'"));
  assert.match(f, /if \(document\.hidden\) return;/);
});

test('sem IP nem matrícula de verdade no repositório', () => {
  const tudo = ['app.js', 'plantao.js', 'index.html', 'config.js', 'cripto.js', 'protecao.js'].map(ler).join('\n');
  assert.ok(!/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/.test(tudo));
});
