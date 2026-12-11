// Regras do app (plantao.js) com o conteúdo gerado pelo MAPI (tests/fixtures/pacote.json, dados inventados).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { webcrypto } = require('crypto');
const L = require('../plantao.js');
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'pacote.json'), 'utf8'));
const D = fx.esperado, ix = L.indice(D);

test('hora de Brasília, dia e hora decimal', () => {
  assert.deepStrictEqual(L.agoraBrasilia(new Date('2026-12-12T13:30:00Z')), { dia: '2026-12-12', hora: 10.5 });       // UTC-3
  assert.deepStrictEqual(L.agoraBrasilia(new Date('2026-12-13T01:15:00Z')), { dia: '2026-12-12', hora: 22.25 });      // ainda sábado em Brasília
  assert.deepStrictEqual(L.agoraBrasilia(new Date('2026-12-13T03:00:00Z')), { dia: '2026-12-13', hora: 0 });
});

test('nomes: maiúsculas viram nome próprio, de/da/do ficam minúsculas', () => {
  assert.strictEqual(L.formatarNome('HELENA DE PRADO'), 'Helena de Prado');
  assert.strictEqual(L.formatarNome('  maria das GRAÇAS e silva '), 'Maria das Graças e Silva');
  assert.strictEqual(L.formatarNome('João Ribeiro'), 'João Ribeiro');
});

test('o hash da matrícula é o mesmo do MAPI (HUB A0052504 = banco 52504)', async () => {
  assert.strictEqual(await L.hashMatricula(D.sal, 'A0052504', webcrypto.subtle), fx.eu);
  assert.strictEqual(await L.hashMatricula(D.sal, '52504', webcrypto.subtle), fx.eu);
  assert.notStrictEqual(await L.hashMatricula(D.sal, 'A0052505', webcrypto.subtle), fx.eu);
  assert.strictEqual(await L.hashMatricula(D.sal, 'sem digitos', webcrypto.subtle), null);
  assert.ok(D.pessoas.some(p => p.h === fx.eu), 'a pessoa de teste está na escala');
});

test('sem matrícula nos dados', () => {
  const t = JSON.stringify(D);
  for (const m of ['52504', '61234', '7123456', '345001', 'A0052504']) assert.ok(!t.includes(m), m);
});

test('blocos: dias seguidos da mesma pessoa viram um bloco', () => {
  const b = L.blocos(D, 'plantao', 0, '2026-12-11');
  assert.deepStrictEqual(b.map(x => [x.ini, x.fim]), [['2026-12-12', '2026-12-13'], ['2026-12-19', '2026-12-20'], ['2026-12-23', '2026-12-24'], ['2026-12-25', '2026-12-27'],
    ['2026-12-30', '2026-12-31'], ['2027-01-01', '2027-01-01'], ['2027-01-02', '2027-01-03']]);
  assert.strictEqual(L.blocos(D, 'plantao', 0, '2026-12-13')[0].ini, '2026-12-12');                 // o bloco que ainda não terminou continua na lista
  assert.strictEqual(L.blocos(D, 'plantao', 0, '2026-12-14')[0].ini, '2026-12-19');
  assert.deepStrictEqual(L.blocos(D, 'sobreaviso', 0, '2026-12-11').map(x => x.ini), ['2026-12-12', '2026-12-19', '2026-12-26', '2027-01-02']);
});

const estado = (dia, hora) => L.estadoAgora(D, ix, 0, dia, hora);

test('Agora: sexta 14:20, sem plantão nem sobreaviso hoje', () => {
  const e = estado('2026-12-11', 14.33);
  assert.deepStrictEqual(e.plantaoHoje, []);
  assert.deepStrictEqual(e.sobreHoje, []);
  assert.strictEqual(e.sobreFase, null);
  assert.deepStrictEqual(e.proximoPlantao, { dia: '2026-12-12', nomes: ['Marina Teles'] });
  assert.deepStrictEqual(e.proximoSobre, { dia: '2026-12-12', nomes: ['Helena de Prado'] });
  assert.deepStrictEqual(e.amanha, { plantao: ['Marina Teles'], sobreaviso: ['Helena de Prado'] });
  assert.strictEqual(e.especial, null);
});

test('Agora: sábado, o sobreaviso antes, dentro e depois da janela 08:00 às 20:00', () => {
  assert.strictEqual(estado('2026-12-12', 7.5).sobreFase, 'antes');
  assert.deepStrictEqual(estado('2026-12-12', 7.5).sobreAgora, []);
  const d = estado('2026-12-12', 10);
  assert.deepStrictEqual([d.sobreFase, d.sobreAgora, d.plantaoHoje, d.janela], ['dentro', ['Helena de Prado'], ['Marina Teles'], ['08:00', '20:00']]);
  assert.strictEqual(estado('2026-12-12', 8).sobreFase, 'dentro');
  assert.strictEqual(estado('2026-12-12', 20).sobreFase, 'depois');                                  // 20:00 já é fora
  assert.deepStrictEqual(estado('2026-12-12', 22.5).sobreAgora, []);
});

test('Agora: domingo à noite, o próximo sobreaviso é o de outro sábado', () => {
  const e = estado('2026-12-13', 22.5);
  assert.deepStrictEqual(e.plantaoHoje, ['Marina Teles']);
  assert.strictEqual(e.sobreFase, 'depois');
  assert.deepStrictEqual(e.proximoPlantao, { dia: '2026-12-19', nomes: ['Rafael Souza'] });
  assert.deepStrictEqual(e.proximoSobre, { dia: '2026-12-19', nomes: ['Marina Teles'] });
});

test('Agora: dia especial', () => {
  const e = estado('2026-12-23', 9);
  assert.strictEqual(e.especial, 'BH Natal');
  assert.deepStrictEqual(e.plantaoHoje, ['Joana Ribeiro']);
});

test('Agora: janela que vira a noite vale na madrugada do dia seguinte', () => {
  const D2 = JSON.parse(JSON.stringify(D)); D2.janelas = { INTEGRA: ['20:00', '08:00'] };
  const x = L.indice(D2);
  assert.deepStrictEqual(L.estadoAgora(D2, x, 0, '2026-12-13', 3).sobreAgora, ['Helena de Prado']);     // 03:00 de domingo ainda é o sobreaviso de sábado
  assert.deepStrictEqual(L.estadoAgora(D2, x, 0, '2026-12-13', 9).sobreAgora, []);                       // 09:00 de domingo: o de sábado acabou (08:00) e o de domingo só começa às 20:00
  assert.deepStrictEqual(L.estadoAgora(D2, x, 0, '2026-12-13', 9).sobreFase, 'antes');
});

test('Sua escala: a próxima do hash do usuário', () => {
  assert.deepStrictEqual(L.minhaProxima(D, fx.eu, '2026-12-11'), { naEscala: true, plantao: { dia: '2026-12-12', atividade: 'INTEGRA' }, sobreaviso: { dia: '2026-12-19', atividade: 'INTEGRA' } });
  const depois = L.minhaProxima(D, fx.eu, '2026-12-14');                                                  // o plantão dela era 12 e 13/12: não há outro
  assert.deepStrictEqual([depois.plantao, depois.sobreaviso.dia], [null, '2026-12-19']);
  assert.strictEqual(L.minhaProxima(D, 'ffffffffffffffff', '2026-12-11').naEscala, false);
  assert.strictEqual(L.minhaProxima(D, null, '2026-12-11'), null);
});
