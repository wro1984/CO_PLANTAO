/* Plantão e Sobreaviso — telas: Agora (a primeira) · Agenda · Calendário.
 *
 * Fluxo: credencial do HUB neste aparelho -> baixa o dados.json cifrado (sempre da rede; a última cópia CIFRADA fica no cache para abrir sem rede)
 * -> abre com cripto.js -> desenha. Nada aberto é guardado no aparelho (só a escolha "Só eu"). As regras estão em plantao.js (testadas); os dados
 * e a conferência vêm do MAPI (plantao_app.py). A hora "agora" é a do aparelho, no fuso de Brasília.
 */
(function () {
  'use strict';
  const APP_VERSION = '0.1.0';
  const K = window.PLCripto, L = window.PLLogica;
  const MODO_MAPI = window.parent !== window && new URLSearchParams(location.search).has('mapi');     // dentro do "HUB de Apps" do MAPI
  const CACHE_DADOS = 'co-plantao-dados';
  const CHAVE_SO_EU = 'co-plantao-so-eu';                                                            // só a preferência (não é dado da escala)
  const HUB_URL = new URL('/', location.href).href;
  const ATUALIZA_MS = 5 * 60 * 1000;
  const BASE = (function () {
    const b = String((window.PLANTAO_CONFIG && window.PLANTAO_CONFIG.dados) || '').trim();
    if (!b) return '';
    if (!/^https:\/\/[^/?#]+\/[^?#]*$/.test(b)) throw new Error('config.js: endereço dos dados inválido');
    return b.endsWith('/') ? b : b + '/';
  })();

  const $ = s => document.querySelector(s);
  const esc = v => v == null ? '' : String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ler = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento: vale só nesta abertura */ } };
  const IC = {
    esq: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
    dir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>'
  };

  // ---------------- Estado ----------------
  let D = null, ix = null, eu = null;              // dados abertos, índices por dia e o hash da matrícula de quem está vendo
  let prob = null;                                 // { tipo: 'bad' | 'warn', titulo, itens[] } — o que mostrar no alto da tela
  let cred = null, gerado = null, ocupado = false, ultimaCarga = 0, acaoHub = false, esperaMapi = null;
  const S = { pg: 'agora', atv: 0, mes: null, sel: null, filtro: 'todos', soEu: ler(CHAVE_SO_EU) === '1' };

  const agora = () => L.agoraBrasilia();
  const nome = p => L.formatarNome(D.pessoas[p].n);
  const ehEu = p => !!eu && D.pessoas[p].h === eu;
  const rotuloDia = s => `${L.WD[L.diaSemana(s)]} ${L.dm(s)}`;
  const hoje = () => agora().dia;

  // ---------------- Peças ----------------
  const chipAtv = a => D.atividades.length > 1 ? `<span class="chip">${esc(D.atividades[a])}</span>` : '';
  function linhaDia(dia, a, p, tipo) {
    const w = L.diaSemana(dia), esp = ix.especial.get(dia);
    return `<div class="dia${dia === hoje() ? ' hoje' : ''}"><div class="dt${esp ? ' esp' : w === 0 ? ' dom' : ''}"><b>${dia.slice(8)}</b><span>${L.WD[w]}</span></div>
      <div><div class="nm">${esc(nome(p))}${ehEu(p) ? '<span class="chip eu">você</span>' : ''}</div>
      <div class="mut">${tipo === 'so' ? 'sobreaviso' + (janelaTxt(a) ? ' das ' + janelaTxt(a) : '') : 'plantão'}${esp ? ' · ' + esc(esp) : ''}</div></div>
      <span class="chip${tipo === 'so' ? ' so' : ''}">${tipo === 'so' ? 'SOBREAVISO' : 'PLANTÃO'}</span></div>`;
  }
  const janelaTxt = a => { const j = L.janela(D, a); return j ? `${j[2]} às ${j[3]}` : ''; };
  function linhaBloco(b, a, tipo) {
    const esp = ix.especial.get(b.ini), w = L.diaSemana(b.ini);
    const faixa = b.ini === b.fim ? rotuloDia(b.ini) : `${rotuloDia(b.ini)} a ${rotuloDia(b.fim)}`;
    return `<div class="dia${(b.ini <= hoje() && b.fim >= hoje()) ? ' hoje' : ''}"><div class="dt${esp ? ' esp' : ''}"><b>${b.ini.slice(8)}</b><span>${L.MES[+b.ini.slice(5, 7) - 1]}</span></div>
      <div><div class="nm">${esc(nome(b.pessoa))}${ehEu(b.pessoa) ? '<span class="chip eu">você</span>' : ''}</div>
      <div class="mut">${esc(faixa)}${tipo === 'so' && janelaTxt(a) ? ' · ' + janelaTxt(a) : ''}${esp ? ' · ' + esc(esp) : ''}</div></div>
      <span class="chip${tipo === 'so' ? ' so' : ''}">${tipo === 'so' ? 'SOBREAVISO' : 'PLANTÃO'}</span></div>`;
  }
  const filtraEu = bl => S.soEu && eu ? bl.filter(b => ehEu(b.pessoa)) : bl;

  // ---------------- Agora ----------------
  function viewAgora() {
    const t = agora(), a = S.atv, E = L.estadoAgora(D, ix, a, t.dia, t.hora);
    const lista = ns => ns.join(' e ');
    let h = '';
    if (E.especial) h += `<div class="fx esp">Hoje: ${esc(E.especial)}</div>`;
    h += E.plantaoHoje.length
      ? `<div class="heroi"><span class="pill"><i></i>De plantão hoje</span><div class="n">${esc(lista(E.plantaoHoje))}</div><div class="d">${esc(D.atividades[a])} · ${esc(L.WD_LONGO[L.diaSemana(t.dia)])} ${L.dm(t.dia)} · o dia todo</div></div>`
      : `<div class="heroi"><span class="pill off"><i></i>Sem plantão hoje</span><div class="n">${E.proximoPlantao ? 'Próximo: ' + esc(lista(E.proximoPlantao.nomes)) : 'Nenhum plantão à frente'}</div>
         <div class="d">${E.proximoPlantao ? esc(L.WD_LONGO[L.diaSemana(E.proximoPlantao.dia)]) + ' ' + L.dm(E.proximoPlantao.dia) : esc(D.atividades[a])}</div></div>`;
    // sobreaviso
    let so;
    const jt = E.janela ? `${E.janela[0]} às ${E.janela[1]}` : '';
    if (E.sobreAgora.length) so = `<h2>Sobreaviso agora</h2><b>${esc(lista(E.sobreAgora))}</b><div class="mut">${E.janela ? 'até ' + esc(E.janela[1]) : 'o dia todo'}</div>`;
    else if (E.sobreHoje.length && E.sobreFase === 'antes') so = `<h2>Sobreaviso hoje</h2><b>${esc(lista(E.sobreHoje))}</b><div class="mut">começa às ${esc(E.janela[0])}</div>`;
    else if (E.sobreHoje.length) so = `<h2>Sobreaviso hoje</h2><b>${esc(lista(E.sobreHoje))}</b><div class="mut">terminou às ${esc(E.janela ? E.janela[1] : '')}</div>`;
    else if (E.proximoSobre) so = `<h2>Sobreaviso</h2><b>${esc(lista(E.proximoSobre.nomes))}</b><div class="mut">próximo: ${esc(rotuloDia(E.proximoSobre.dia))}${jt ? ' · ' + esc(jt) : ''}</div>`;
    else so = `<h2>Sobreaviso</h2><div class="mut">Nenhum à frente</div>`;
    const am = E.amanha, amTxt = am.plantao.length || am.sobreaviso.length
      ? `${am.plantao.length ? `<b>${esc(lista(am.plantao))}</b><div class="mut">plantão</div>` : ''}${am.sobreaviso.length ? `<b>${esc(lista(am.sobreaviso))}</b><div class="mut">sobreaviso</div>` : ''}`
      : '<div class="mut">Ninguém escalado</div>';
    h += `<div class="dupla"><div class="card">${so}</div><div class="card"><h2>Amanhã</h2>${amTxt}</div></div>`;
    // a escala de quem está vendo
    if (eu) {
      const m = L.minhaProxima(D, eu, t.dia);
      h += !m || !m.naEscala
        ? `<div class="card"><h2>Sua escala</h2><div class="mut">Você não aparece na escala publicada.</div></div>`
        : `<div class="card eu"><h2>Sua próxima escala</h2>${m.plantao ? `<div class="nm">Plantão: ${esc(rotuloDia(m.plantao.dia))}</div>` : ''}${m.sobreaviso ? `<div class="nm">Sobreaviso: ${esc(rotuloDia(m.sobreaviso.dia))}</div>` : ''}${!m.plantao && !m.sobreaviso ? '<div class="mut">Nada à frente.</div>' : ''}</div>`;
    }
    const prox = L.blocos(D, 'plantao', a, t.dia).filter(b => b.ini > t.dia).slice(0, 3);
    if (prox.length) h += `<div class="card"><h2>Próximos plantões</h2>${prox.map(b => linhaBloco(b, a, 'pl')).join('')}</div>`;
    return h;
  }

  // ---------------- Agenda ----------------
  function viewAgenda() {
    const t = agora(), a = S.atv;
    const pl = filtraEu(L.blocos(D, 'plantao', a, t.dia)), so = filtraEu(L.blocos(D, 'sobreaviso', a, t.dia));
    if (!pl.length && !so.length) return `<div class="card vazio">${S.soEu ? 'Você não tem plantão nem sobreaviso à frente.' : 'Nenhum plantão nem sobreaviso à frente.'}</div>`;
    let h = '';
    if (pl.length) {
      const p0 = pl[0], dias = []; for (let d = p0.ini; d <= p0.fim; d = L.soma(d, 1)) dias.push(d);
      h += `<div class="card"><h2>Próximo plantão · ${esc(p0.ini === p0.fim ? rotuloDia(p0.ini) : rotuloDia(p0.ini) + ' a ' + rotuloDia(p0.fim))}</h2>${dias.map(d => linhaDia(d, a, p0.pessoa, 'pl')).join('')}</div>`;
    }
    if (so.length) h += `<div class="card"><h2>Sobreaviso · próximas escalas</h2>${so.slice(0, 6).map(b => linhaBloco(b, a, 'so')).join('')}</div>`;
    if (pl.length > 1) h += `<div class="card"><h2>Depois</h2>${pl.slice(1, 9).map(b => linhaBloco(b, a, 'pl')).join('')}</div>`;
    return h;
  }

  // ---------------- Calendário ----------------
  function viewMes() {
    const a = S.atv, t = agora();
    const meses = [...new Set([...D.plantao, ...D.sobreaviso].map(x => x[0].slice(0, 7)))].sort();
    if (!S.mes || !meses.includes(S.mes)) S.mes = meses.includes(t.dia.slice(0, 7)) ? t.dia.slice(0, 7) : meses[meses.length - 1];
    if (!S.sel || S.sel.slice(0, 7) !== S.mes) S.sel = S.mes === t.dia.slice(0, 7) ? t.dia : S.mes + '-01';
    const [y, m] = S.mes.split('-').map(Number), prim = S.mes + '-01', wd1 = L.diaSemana(prim);
    const ini = L.soma(prim, -((wd1 + 6) % 7));
    const mine = (mapa, dia) => (mapa.get(dia + '|' + a) || []).some(ehEu);
    const mostra = (dia, tipo) => {
      const mapa = tipo === 'p' ? ix.plantao : ix.sobre;
      if (!mapa.has(dia + '|' + a)) return false;
      if (S.filtro === 'plantao' && tipo !== 'p') return false;
      if (S.filtro === 'sobreaviso' && tipo !== 's') return false;
      if (S.filtro === 'eu' && !mine(mapa, dia)) return false;
      return true;
    };
    let cels = '';
    for (let i = 0; i < 42; i++) {
      const s = L.soma(ini, i), w = L.diaSemana(s), fora = +s.slice(5, 7) !== m;
      if (i >= 35 && fora) break;
      const pts = (mostra(s, 'p') ? '<i class="pt p"></i>' : '') + (mostra(s, 's') ? '<i class="pt s"></i>' : '') + (ix.especial.has(s) ? '<i class="pt f"></i>' : '');
      cels += `<button class="cd${fora ? ' fora' : ''}${w === 0 || w === 6 ? ' fds' : ''}${s === S.sel ? ' sel' : ''}${s === t.dia ? ' hj' : ''}" data-dia="${s}" aria-label="${L.dm(s)}"><span>${+s.slice(8)}</span><span class="pts">${pts}</span></button>`;
    }
    const sel = S.sel, esp = ix.especial.get(sel);
    let itens = '';
    if (S.filtro !== 'sobreaviso') (ix.plantao.get(sel + '|' + a) || []).filter(p => S.filtro !== 'eu' || ehEu(p)).forEach(p => { itens += linhaDia(sel, a, p, 'pl'); });
    if (S.filtro !== 'plantao') (ix.sobre.get(sel + '|' + a) || []).filter(p => S.filtro !== 'eu' || ehEu(p)).forEach(p => { itens += linhaDia(sel, a, p, 'so'); });
    const ant = meses[meses.indexOf(S.mes) - 1], prx = meses[meses.indexOf(S.mes) + 1];
    const filtros = [['todos', 'Todos'], ['plantao', 'Plantão'], ['sobreaviso', 'Sobreaviso']].concat(eu ? [['eu', 'Só eu']] : []);
    return `<div class="card"><div class="chips" role="group" aria-label="Filtro" style="margin-bottom:10px">${filtros.map(f => `<button data-f="${f[0]}" aria-pressed="${S.filtro === f[0]}">${f[1]}</button>`).join('')}</div>
      <div class="mes-h"><button class="nav" data-mes="${ant || ''}" aria-label="Mês anterior"${ant ? '' : ' disabled'}>${IC.esq}</button><b>${L.MES_NOME[m - 1]} ${y}</b><button class="nav" data-mes="${prx || ''}" aria-label="Próximo mês"${prx ? '' : ' disabled'}>${IC.dir}</button></div>
      <div class="grade">${['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map(x => `<div class="gs">${x}</div>`).join('')}${cels}</div>
      <div class="leg"><span><i style="background:var(--or)"></i>plantão</span><span><i style="background:var(--p700)"></i>sobreaviso</span><span><i style="background:var(--ro)"></i>dia especial</span></div></div>
      <div class="card"><h2>${esc(L.WD[L.diaSemana(sel)])}, ${L.dm(sel)}${esp ? ' · ' + esc(esp) : ''}</h2>${itens || '<div class="mut">Nada publicado para este dia.</div>'}</div>`;
  }

  // ---------------- Tela ----------------
  function faixa() {
    if (!prob) return '';
    return `<div class="fx ${prob.tipo === 'bad' ? 'bad' : 'warn'}" role="status">${esc(prob.titulo)}${prob.itens && prob.itens.length ? ' · ' + prob.itens.map(esc).join(' ') : ''}</div>`;
  }
  function render() {
    document.querySelectorAll('#nav [data-pg]').forEach(b => { const on = b.dataset.pg === S.pg; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
    const m = $('#main'), sub = $('#sub'), subc = $('#subc');
    sub.style.top = $('header').offsetHeight + 'px';
    if (!D) {
      sub.hidden = true;
      m.innerHTML = `${faixa()}<div class="card vazio"><p>Nenhum dado ainda.</p>${acaoHub ? `<p><a class="btn" href="${esc(HUB_URL)}">Abrir o HUB</a></p>` : '<p><button class="btn" data-act="buscar">Tentar de novo</button></p>'}</div>`;
      return;
    }
    // o chip "Só eu" e a escolha da atividade (quando há mais de uma) ficam numa barra fixa abaixo do topo
    let barra = '';
    if (D.atividades.length > 1) barra += `<div class="chips" role="group" aria-label="Atividade">${D.atividades.map((x, i) => `<button data-atv="${i}" aria-pressed="${S.atv === i}">${esc(x)}</button>`).join('')}</div>`;
    if (eu && S.pg === 'agenda') barra += `<div class="chips"><button data-soeu="1" aria-pressed="${S.soEu}">Só eu</button></div>`;
    sub.hidden = !barra; subc.innerHTML = barra;
    const corpo = S.pg === 'agenda' ? viewAgenda() : S.pg === 'mes' ? viewMes() : viewAgora();
    const pub = D.publicado_em ? `escala publicada em ${L.dm(D.publicado_em)}${D.publicado_hora ? ' às ' + esc(D.publicado_hora) : ''}` : '';
    m.innerHTML = faixa() + ((D.avisos || []).length && !prob ? `<div class="fx warn">${D.avisos.map(esc).join(' · ')}</div>` : '') + corpo +
      `<div class="rodape">Plantão e Sobreaviso v${APP_VERSION} · homologação${pub ? ' · ' + pub : ''}</div>`;
  }

  // ---------------- Carga ----------------
  async function baixarPacote() {
    if (!BASE) throw new Error('Endereço dos dados não configurado (config.js).');
    const url = BASE + 'dados.json';
    const c = ('caches' in window) ? await caches.open(CACHE_DADOS).catch(() => null) : null;
    let r;
    try { r = await fetch(url, { cache: 'no-store' }); }
    catch (e) {
      const g = c && await c.match(url);
      if (g) { const j = await g.json(); j.__cache = true; return j; }
      throw new Error('Sem conexão com o servidor dos dados.');
    }
    if (r.status === 404) { const e = new Error('Ainda não há dados publicados.'); e.code = 'sem_dados'; throw e; }
    if (!r.ok) throw new Error('Não consegui baixar os dados (HTTP ' + r.status + ').');
    if (c) { try { await c.put(url, r.clone()); } catch (e) { /* sem espaço: segue sem guardar */ } }
    return r.json();
  }
  async function apagarCopia() { if ('caches' in window) { try { await caches.delete(CACHE_DADOS); } catch (e) { /* nada a apagar */ } } }

  function semDados(titulo, texto, hub) {
    D = null; ix = null; acaoHub = !!hub;
    prob = { tipo: 'bad', titulo, itens: [texto] };
    render();
  }
  function aplicar(conteudo, hash, origem) {
    if (!conteudo || conteudo.v !== 1 || !Array.isArray(conteudo.plantao) || !Array.isArray(conteudo.sobreaviso) || !Array.isArray(conteudo.pessoas) || !Array.isArray(conteudo.atividades)) {
      if (!D) semDados('Dados em formato desconhecido', 'Atualize o app (feche e abra de novo) ou fale com o administrador.', false);
      else { prob = { tipo: 'warn', titulo: 'Dados novos em formato desconhecido', itens: ['Mostrando os últimos dados abertos.'] }; render(); }
      return;
    }
    acaoHub = false; D = conteudo; ix = L.indice(D); eu = hash || null;
    if (S.atv >= D.atividades.length) S.atv = 0;
    prob = origem === 'cópia' ? { tipo: 'warn', titulo: 'Sem conexão', itens: ['Mostrando os últimos dados abertos neste aparelho.'] } : null;
    render();
  }

  // ---------- modo MAPI ----------
  // O app avisa `co-plantao:pronto` (só o aviso, sem dado algum) e o MAPI responde `co-plantao:dados` com o conteúdo já aberto e `eu` (o hash da
  // matrícula de quem pediu), a quem tem o app liberado. Só vale a mensagem da janela pai.
  function pedirAoMapi() {
    clearTimeout(esperaMapi);
    window.parent.postMessage({ tipo: 'co-plantao:pronto', versao: APP_VERSION }, '*');
    if (!D) esperaMapi = setTimeout(() => { if (!D) semDados('O MAPI não respondeu', 'Volte e abra o app de novo pelo HUB de Apps do MAPI.', false); }, 30000);
  }
  function receberDoMapi(e) {
    if (e.source !== window.parent || !e.data || e.data.tipo !== 'co-plantao:dados') return;
    clearTimeout(esperaMapi);
    if (e.data.erro || !e.data.dados) { if (!D) semDados('Não deu para abrir', e.data.erro ? String(e.data.erro) : 'O MAPI mandou dados em formato desconhecido.', false); return; }
    aplicar(e.data.dados, typeof e.data.eu === 'string' ? e.data.eu : null, 'publicado');
  }

  async function buscar() {
    if (ocupado) return;
    ocupado = true; ultimaCarga = Date.now();
    try {
      if (MODO_MAPI) { pedirAoMapi(); return; }
      cred = await K.lerCredHub();
      if (!cred) { await apagarCopia(); semDados('Entre pelo HUB', 'Este app abre com o login do HUB dos apps. Entre no HUB com sua matrícula e chave e toque no atalho do Plantão e Sobreaviso.', true); return; }
      let pacote;
      try { pacote = await baixarPacote(); }
      catch (e) {
        if (D) { prob = { tipo: 'warn', titulo: 'Sem conexão', itens: ['Mostrando os últimos dados abertos.'] }; render(); return; }
        semDados(e.code === 'sem_dados' ? 'Sem dados ainda' : 'Sem conexão', e.message, false); return;
      }
      if (pacote.gerado_em && pacote.gerado_em === gerado && D) { if (!pacote.__cache && prob && prob.titulo === 'Sem conexão') { prob = null; render(); } return; }
      let conteudo;
      try { conteudo = await K.abrir(pacote, cred); }
      catch (e) {
        if (e.code === 'sem_acesso') { await apagarCopia(); semDados('Sem acesso', e.message, true); return; }
        if (!D) semDados('Não deu para abrir', e.message, false); else { prob = { tipo: 'warn', titulo: 'Não deu para abrir os dados novos', itens: [e.message] }; render(); }
        return;
      }
      gerado = pacote.gerado_em || null;
      aplicar(conteudo, await L.hashMatricula(conteudo.sal || '', cred.matricula), pacote.__cache ? 'cópia' : 'publicado');
    } finally { ocupado = false; }
  }

  // ---------------- Eventos ----------------
  document.addEventListener('click', ev => {
    const t = ev.target.closest('[data-pg],[data-act],[data-atv],[data-soeu],[data-f],[data-dia],[data-mes]');
    if (!t || t.disabled) return;
    if (t.dataset.pg) { S.pg = t.dataset.pg; window.scrollTo(0, 0); render(); return; }
    if (t.dataset.act === 'buscar') { buscar(); return; }
    if (t.dataset.atv) { S.atv = +t.dataset.atv; S.mes = null; S.sel = null; }
    else if (t.dataset.soeu) { S.soEu = !S.soEu; guardar(CHAVE_SO_EU, S.soEu ? '1' : '0'); }
    else if (t.dataset.f) S.filtro = t.dataset.f;
    else if (t.dataset.dia) { S.sel = t.dataset.dia; S.mes = t.dataset.dia.slice(0, 7); }
    else if (t.dataset.mes) { S.mes = t.dataset.mes; S.sel = null; }
    render();
  });
  $('#btAtualizar').addEventListener('click', () => { buscar(); });

  function iniciar() {
    if (MODO_MAPI) { const bt = $('#btHub'); if (bt) bt.hidden = true; window.addEventListener('message', receberDoMapi); }   // dentro do MAPI não há HUB para voltar
    buscar();
    // com o app à vista: atualiza os dados de tempos em tempos e redesenha o "Agora" a cada 30 s (o estado depende da hora)
    setInterval(() => {
      if (document.hidden) return;
      if (Date.now() - ultimaCarga >= ATUALIZA_MS) buscar();
      else if (D && S.pg === 'agora') render();
    }, 30 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (Date.now() - ultimaCarga >= 2 * 60 * 1000) buscar(); else if (D) render(); } });
  }

  window.PLApp = { versao: APP_VERSION, estado: () => ({ D, S, eu }) };
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && !MODO_MAPI) navigator.serviceWorker.register('sw.js').catch(() => {});
  iniciar();
})();
