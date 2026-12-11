/* Plantão e Sobreaviso — regras (funções puras, testadas em tests/plantao.test.js). A tela (app.js) só desenha.
 *
 * Os dados vêm prontos do MAPI (plantao_app.py): listas [AAAA-MM-DD, atividade, pessoa] de plantão e de sobreaviso, a janela do sobreaviso por
 * atividade, os dias especiais e, por pessoa, o nome e um HASH da matrícula. A hora "agora" é do aparelho, no fuso de Brasília.
 */
(function (root) {
  'use strict';

  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const MES_NOME = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const WD_LONGO = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

  const d2 = n => String(n).padStart(2, '0');
  const parse = s => { const p = s.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])); };
  const iso = d => d.getUTCFullYear() + '-' + d2(d.getUTCMonth() + 1) + '-' + d2(d.getUTCDate());
  const soma = (s, n) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const diaSemana = s => parse(s).getUTCDay();
  const dm = s => s.slice(8) + '/' + s.slice(5, 7);
  const hhmm = s => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? +m[1] + (+m[2]) / 60 : null; };

  // dia e hora (decimal) em Brasília, a partir de um instante
  function agoraBrasilia(quando) {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const p = {}; f.formatToParts(quando || new Date()).forEach(x => { p[x.type] = x.value; });
    return { dia: `${p.year}-${p.month}-${p.day}`, hora: +p.hour + (+p.minute) / 60 };
  }

  // "MARCOS VINICIUS PEREIRA" -> "Marcos Vinicius Pereira" (de, da, do, das, dos, e ficam minúsculas)
  const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
  function formatarNome(n) {
    return String(n || '').trim().toLowerCase().split(/\s+/).map((p, i) => (i > 0 && MINUSCULAS.has(p)) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
  }

  // hash da matrícula: o mesmo de plantao_app.hash_matricula (sha256 de "sal|dígitos sem letras e sem zeros à esquerda", 16 primeiros caracteres)
  const digitos = m => String(m || '').replace(/\D/g, '').replace(/^0+/, '');
  async function hashMatricula(sal, matricula, subtle) {
    const d = digitos(matricula);
    if (!d) return null;
    const S = subtle || (root.crypto && root.crypto.subtle);
    if (!S) return null;
    const buf = await S.digest('SHA-256', new TextEncoder().encode(`${sal}|${d}`));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  }

  // índices por dia e atividade: plantão e sobreaviso -> { 'AAAA-MM-DD|a': [pessoa, …] }
  function indice(D) {
    const mk = lista => { const m = new Map(); (lista || []).forEach(([dia, a, p]) => { const k = dia + '|' + a; if (!m.has(k)) m.set(k, []); if (!m.get(k).includes(p)) m.get(k).push(p); }); return m; };
    return { plantao: mk(D.plantao), sobre: mk(D.sobreaviso), especial: new Map((D.especiais || []).map(([d, n]) => [d, n])) };
  }
  const nomesDe = (D, ps) => (ps || []).map(p => formatarNome(D.pessoas[p].n));

  // blocos de dias seguidos da mesma pessoa (sáb+dom, o Natal inteiro…). tipo: 'plantao' | 'sobreaviso'. Só os que ainda não terminaram em `dia`.
  function blocos(D, tipo, atividade, dia) {
    const linhas = (tipo === 'plantao' ? D.plantao : D.sobreaviso).filter(x => x[1] === atividade).slice().sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[2] - b[2]);
    const out = [];
    linhas.forEach(([d, , p]) => {
      const u = out.find(b => b.pessoa === p && soma(b.fim, 1) === d);
      if (u) u.fim = d; else out.push({ ini: d, fim: d, pessoa: p });
    });
    return out.filter(b => b.fim >= dia).sort((a, b) => a.ini < b.ini ? -1 : a.ini > b.ini ? 1 : a.pessoa - b.pessoa);
  }

  function janela(D, atividade) {
    const j = (D.janelas || {})[D.atividades[atividade]];
    return j ? [hhmm(j[0]), hhmm(j[1]), j[0], j[1]] : null;
  }

  // o primeiro dia a partir de `de` (inclusive) com alguém em `mapa` para a atividade
  function proximoDia(mapa, atividade, de, limite) {
    for (let i = 0; i <= (limite || 400); i++) { const s = soma(de, i); if (mapa.has(s + '|' + atividade)) return s; }
    return null;
  }

  /* O estado de "Agora" para uma atividade, no dia `dia` e na hora `hora` (decimal, Brasília):
   *   plantaoHoje   nomes de plantão hoje (o plantão vale o dia inteiro)
   *   sobreHoje     nomes de sobreaviso hoje; sobreFase: 'antes' | 'dentro' | 'depois' da janela do dia (null sem sobreaviso hoje)
   *   proximoPlantao / proximoSobre   {dia, nomes} o próximo depois do que vale agora
   *   amanha        {plantao: nomes, sobreaviso: nomes}
   *   especial      nome do dia especial de hoje (BH Natal, Liberalidade…) ou null */
  function estadoAgora(D, ix, atividade, dia, hora) {
    const ph = ix.plantao.get(dia + '|' + atividade) || [], sh = ix.sobre.get(dia + '|' + atividade) || [];
    const j = janela(D, atividade);
    let fase = null;
    if (sh.length) {
      if (!j) fase = 'dentro';
      else if (j[0] < j[1]) fase = hora < j[0] ? 'antes' : hora < j[1] ? 'dentro' : 'depois';
      else fase = hora >= j[0] ? 'dentro' : 'antes';            // janela que vira a noite: a parte da madrugada vale para o sobreaviso de ontem (abaixo)
    }
    const ontem = ix.sobre.get(soma(dia, -1) + '|' + atividade) || [];
    let sobreAgoraNomes = fase === 'dentro' ? nomesDe(D, sh) : [];
    if (j && j[0] >= j[1] && ontem.length && hora < j[1]) sobreAgoraNomes = nomesDe(D, ontem);
    const dPl = proximoDia(ix.plantao, atividade, ph.length ? soma(dia, 1) : dia);
    const dSo = proximoDia(ix.sobre, atividade, (sh.length && fase !== 'antes') ? soma(dia, 1) : dia);
    const am = soma(dia, 1);
    return {
      plantaoHoje: nomesDe(D, ph), sobreHoje: nomesDe(D, sh), sobreFase: fase, sobreAgora: sobreAgoraNomes, janela: j ? [j[2], j[3]] : null,
      proximoPlantao: dPl ? { dia: dPl, nomes: nomesDe(D, ix.plantao.get(dPl + '|' + atividade)) } : null,
      proximoSobre: dSo ? { dia: dSo, nomes: nomesDe(D, ix.sobre.get(dSo + '|' + atividade)) } : null,
      amanha: { plantao: nomesDe(D, ix.plantao.get(am + '|' + atividade)), sobreaviso: nomesDe(D, ix.sobre.get(am + '|' + atividade)) },
      especial: ix.especial.get(dia) || null
    };
  }

  // a próxima escala (plantão e sobreaviso) da pessoa cujo hash é `eu`, a partir de `dia`
  function minhaProxima(D, eu, dia) {
    if (!eu) return null;
    const meus = new Set(D.pessoas.map((p, i) => p.h === eu ? i : -1).filter(i => i >= 0));
    if (!meus.size) return { naEscala: false, plantao: null, sobreaviso: null };
    const acha = lista => lista.filter(x => meus.has(x[2]) && x[0] >= dia).sort((a, b) => a[0] < b[0] ? -1 : 1)[0] || null;
    const pl = acha(D.plantao), so = acha(D.sobreaviso);
    return { naEscala: true, plantao: pl ? { dia: pl[0], atividade: D.atividades[pl[1]] } : null, sobreaviso: so ? { dia: so[0], atividade: D.atividades[so[1]] } : null };
  }

  const api = { MES, MES_NOME, WD, WD_LONGO, soma, diaSemana, dm, parse, iso, hhmm, agoraBrasilia, formatarNome, digitos, hashMatricula, indice, nomesDe, blocos, janela,
    proximoDia, estadoAgora, minhaProxima };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PLLogica = api;
})(typeof self !== 'undefined' ? self : globalThis);
