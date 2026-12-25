// Interface da aplicação. As regras de cálculo estão em dados.js.
import { PROGRAMA } from './programa.js';
import * as D from './dados.js';
import * as G from './google.js';

// 'sec' junta os três anos. Os tópicos têm os mesmos id, por isso mudar de programa não perde a matéria dada.
PROGRAMA.sec = ['10', '11', '12'].flatMap(ano => PROGRAMA[ano].map(t => ({ ...t, nome: `${ano}.º · ${t.nome}` })));
const NOME_PROGRAMA = { 10: '10.º ano', 11: '11.º ano', 12: '12.º ano', sec: 'Mat. do secundário' };

const VERSAO = 7; // igual à do sw.js
const CHAVE = 'explicacoes', RASCUNHO = 'explicacoes-rascunho';
const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const ESTADOS = { marcada: 'Marcada', dada: 'Dada', falta: 'Faltou', cancelada: 'Cancelada' };
const seta = d => `<svg class="seta" viewBox="0 0 24 24" aria-hidden="true"><path d="${d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;
const $ = s => document.querySelector(s);
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const hoje = () => D.iso(new Date());
const dataCurta = s => D.deIso(s).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', ...(s.slice(0, 4) !== hoje().slice(0, 4) && { year: 'numeric' }) });
const diaLongo = s => D.deIso(s).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });

let e = D.VAZIO(), bloqueado = false;
let vista = { nome: 'hoje', semana: D.segunda(hoje()), mes: hoje().slice(0, 7), aluna: null, abertos: new Set(),
  modo: localStorage.getItem('explicacoes-vista') === 'semana' ? 'semana' : 'mes', dia: hoje() };

// ---------- Guardar e carregar ----------
try {
  const t = localStorage.getItem(CHAVE);
  if (t) e = D.lerCopia(t);
} catch {
  bloqueado = true; // Não se escreve por cima de dados que não se conseguiram ler.
}
function guardar() {
  if (bloqueado) return avisar('Dados ilegíveis: repõe uma cópia primeiro.');
  esconderAviso(); // um "Anular" anterior já não serve
  try { localStorage.setItem(CHAVE, JSON.stringify(e)); G.agendar(); return true; }
  catch { avisar('Não foi possível guardar. Faz já uma cópia de segurança.'); }
}
const aluna = id => e.alunas.find(a => a.id === id);
const ativas = () => e.alunas.filter(a => !a.arquivada).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));

let relogio;
function esconderAviso() { clearTimeout(relogio); $('#aviso').classList.remove('ver'); }
// botoes: [[texto, função], ...]
function avisar(t, botoes = []) {
  if ($('#folha').open && $('#erro')) $('#erro').textContent = t; // o aviso ficaria tapado pela folha
  const x = $('#aviso');
  x.innerHTML = `<span>${esc(t)}</span>${botoes.map(([b]) => `<button>${esc(b)}</button>`).join('')}`;
  x.querySelectorAll('button').forEach((b, i) => { b.onclick = () => { esconderAviso(); botoes[i][1](); }; });
  x.classList.add('ver');
  clearTimeout(relogio); relogio = setTimeout(esconderAviso, botoes.length ? 8000 : 2800);
}
// Faz uma alteração e devolve o botão que a anula.
function comAnular(fazer) {
  const antes = JSON.stringify(e);
  fazer();
  return botaoAnular(antes);
}
const botaoAnular = antes => ['Anular', () => { e = JSON.parse(antes); if (guardar()) avisar('Anulado.'); desenhar(); }];
function perguntar(texto, botao, perigo = true) {
  const d = $('#pergunta');
  d.innerHTML = `<p id="texto-pergunta">${esc(texto)}</p><form method="dialog" class="acoes"><button class="b" value="nao">Voltar</button>
    <button class="b ${perigo ? 'm' : 'p'}" value="sim">${esc(botao)}</button></form>`;
  d.showModal();
  return new Promise(r => {
    d.querySelector('form').onsubmit = ev => r(ev.submitter?.value === 'sim');
    d.onclose = () => r(false); // fechar sem escolher; sem efeito se já houve resposta
  });
}

// ---------- Peças ----------
const textoSaldo = v => v < 0 ? `<span class="mau">Deve ${D.euros(-v)}</span>` : v > 0 ? `<span class="bom">Crédito ${D.euros(v)}</span>` : '<span class="suave">Em dia</span>';
function linhaAula(a, comData, sobreposta) {
  const conf = a.estado === 'marcada' && D.passou(a, new Date());
  const sub = [comData && dataCurta(a.data), `${a.dur} min`, a.sumario, sobreposta && 'sobreposta com outra aula'].filter(Boolean).join(' · ');
  const nome = esc(aluna(a.alunaId).nome), id = esc(a.chave);
  return `<div class="dupla ${a.estado}"><button class="linha ${a.estado}" data-a="aula" data-id="${id}"><span class="hora">${a.hora}</span>
    <span class="meio"><b>${nome}</b><span class="suave">${esc(sub)}</span></span>
    ${conf ? '' : `<span class="et ${a.estado}">${ESTADOS[a.estado]}</span>`}</button>
    ${conf ? `<button class="b conf" data-a="confirmar" data-id="${id}" aria-label="Confirmar a aula de ${nome}, ${dataCurta(a.data)} às ${a.hora}">Confirmar</button>` : ''}</div>`;
}
function listaAulas(l, comData) {
  const vivas = l.filter(a => a.estado !== 'cancelada');
  const choca = a => a.estado !== 'cancelada' && vivas.some(b => b !== a && b.data === a.data && D.minutos(a.hora) < D.minutos(b.hora) + b.dur && D.minutos(b.hora) < D.minutos(a.hora) + a.dur);
  return `<div class="cartao">${l.map(a => linhaAula(a, comData, choca(a))).join('')}</div>`;
}
const mesLongo = m => D.deIso(m + '-01').toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
function quando(d) {
  const n = Math.round((D.deIso(d) - D.deIso(hoje())) / 864e5);
  return n === 0 ? 'hoje' : n === 1 ? 'amanhã' : n > 1 ? `daqui a ${n} dias` : '';
}
// Testes fora da ficha: o toque abre a ficha da aluna.
const listaTestes = l => `<div class="cartao">${l.map(t => `<button class="linha" data-a="verAluna" data-id="${t.alunaId}"><span class="meio"><b>Teste de ${esc(aluna(t.alunaId).nome)}</b>
  <span class="suave">${[t.nome && esc(t.nome), dataCurta(t.data), quando(t.data)].filter(Boolean).join(' · ')}</span></span>${seta(1)}</button>`).join('')}</div>`;
const linhaPag = p => `<button class="linha" data-a="pagamento" data-id="${p.id}"><span class="meio"><b>${esc(aluna(p.alunaId).nome)}</b>
  <span class="suave">${dataCurta(p.data)}${p.metodo ? ' · ' + esc(p.metodo) : ''}</span></span><span class="valor bom">+${D.euros(p.valor)}</span></button>`;
function textoPorPagar(a) {
  const { n, desde } = D.porPagar(e, a.id);
  return n === 1 ? `1 aula por pagar, de ${dataCurta(desde)}` : `${n} aulas por pagar, desde ${dataCurta(desde)}`;
}
const itensDe = prog => (PROGRAMA[prog] || []).flatMap(t => t.grupos.flatMap(g => g.itens));

// ---------- Ecrãs ----------
const ecras = {
  hoje() {
    const h = hoje(), todas = D.porConfirmar(e, new Date()), conf = todas.filter(a => a.data < h), dia = D.aulasEntre(e, h, h);
    const divida = e.alunas.reduce((s, a) => s + Math.max(0, -D.saldo(e, a.id)), 0);
    const velha = e.alunas.length && (!e.ultimaCopia || e.ultimaCopia < D.maisDias(h, -14));
    const testes = D.testesEntre(e, h, D.maisDias(h, 14));
    const prox = D.aulasEntre(e, D.maisDias(h, 1), D.maisDias(h, 7)).filter(a => a.estado === 'marcada').slice(0, 3);
    return `<div class="topo"><div><h1>Hoje</h1><span class="suave">${diaLongo(h)}</span>${todas.length ? `<br><span class="suave">${todas.length} por confirmar</span>` : ''}</div><button class="b" data-a="definicoes">Definições</button></div>
    ${bloqueado ? '<div class="nota">Os dados guardados não puderam ser lidos. Não foram apagados. Em "Definições", repõe uma cópia de segurança.</div>' : ''}
    ${!e.alunas.length ? `<div class="cartao pad"><p>Começa por criar uma aluna, com o preço por hora e o horário semanal.</p><button class="b p larga" data-a="editarAluna">Criar aluna</button></div>`
      : `${dia.length ? listaAulas(dia) : '<div class="cartao pad suave">Sem aulas hoje.</div>'}
      ${conf.length ? `<h2>Por confirmar de outros dias</h2>${listaAulas(conf, true)}` : ''}
      ${testes.length ? `<h2>Testes</h2>${listaTestes(testes)}` : ''}
      ${prox.length ? `<h2>A seguir</h2>${listaAulas(prox, true)}` : ''}
      ${divida ? `<h2>Pagamentos</h2><div class="cartao"><button class="linha" data-a="ir" data-v="pagamentos"><span class="meio">Total por receber</span><span class="valor mau">${D.euros(divida)}</span></button></div>` : ''}`}
    ${velha ? `<div class="nota">${e.ultimaCopia ? 'A última cópia de segurança tem mais de duas semanas.' : 'Ainda não fizeste nenhuma cópia de segurança.'} Vai a "Definições".</div>` : ''}
    ${G.google.erro ? `<div class="nota"><b>Google Calendar</b><p>${esc(G.google.erro)}</p></div>` : ''}`;
  },
  horario() {
    const cimo = `<div class="topo"><h1>Horário</h1>${ativas().length ? '<button class="b" data-a="ferias">Férias</button>' : ''}</div>
      <div class="modos">${[['mes', 'Mês'], ['semana', 'Semana']].map(([k, t]) => `<button data-a="modo" data-v="${k}" aria-pressed="${vista.modo === k}">${t}</button>`).join('')}</div>`;
    if (vista.modo === 'mes') return cimo + horarioMes();
    const s = vista.semana, fim = D.maisDias(s, 6), todas = D.aulasEntre(e, s, fim);
    let r = `${cimo}
      <div class="topo"><button class="b" data-a="semana" data-v="-7" aria-label="Semana anterior">${seta(-1)}</button>
      <button class="b" data-a="semana" data-v="0">${dataCurta(s)} a ${dataCurta(fim)}</button><button class="b" data-a="semana" data-v="7" aria-label="Semana seguinte">${seta(1)}</button></div>`;
    for (let i = 0; i < 7; i++) {
      const d = D.maisDias(s, i), l = todas.filter(a => a.data === d), t = D.testesEntre(e, d, d);
      r += `<div class="dia ${d === hoje() ? 'hoje' : ''}"><span>${DIAS[D.deIso(d).getDay()]}${d === hoje() ? ' (hoje)' : ''}</span><span class="suave">${dataCurta(d)}</span></div>
        ${t.length ? listaTestes(t) : ''}${l.length ? listaAulas(l) : t.length ? '' : '<div class="suave" style="padding:0 4px">Sem aulas</div>'}`;
    }
    return r;
  },
  alunas() {
    if (vista.aluna && aluna(vista.aluna)) return ficha(aluna(vista.aluna));
    const arq = e.alunas.filter(a => a.arquivada);
    const linha = a => `<button class="linha" data-a="verAluna" data-id="${a.id}"><span class="meio"><b>${esc(a.nome)}</b>
      <span class="suave">${a.programa ? NOME_PROGRAMA[a.programa] + ' · ' : ''}${D.euros(a.preco)}/h</span></span><span class="valor">${textoSaldo(D.saldo(e, a.id))}</span></button>`;
    return `<div class="topo"><h1>Alunas</h1></div>
      ${ativas().length ? `<div class="cartao">${ativas().map(linha).join('')}</div>` : '<div class="cartao pad suave">Ainda não há alunas.</div>'}
      ${arq.length ? `<h2>Arquivadas</h2><div class="cartao">${arq.map(linha).join('')}</div>` : ''}`;
  },
  pagamentos() {
    const m = vista.mes, noMes = l => l.filter(x => x.data.startsWith(m));
    const pags = noMes(e.pagamentos).sort((a, b) => b.data.localeCompare(a.data));
    const s = e.alunas.map(a => [a, D.saldo(e, a.id)]), dev = s.filter(x => x[1] < 0).sort((a, b) => a[1] - b[1]);
    return `<div class="topo"><h1>Pagamentos</h1></div>
      <h2>Por receber: ${D.euros(-dev.reduce((t, x) => t + x[1], 0))}</h2>
      <div class="cartao">${dev.length ? dev.map(([a, v]) => `<button class="linha" data-a="pagamento" data-aluna="${a.id}"><span class="meio"><b>${esc(a.nome)}</b><span class="suave">${textoPorPagar(a)}</span></span><span class="valor mau">${D.euros(-v)}</span>${seta(1)}</button>`).join('') : '<div class="suave" style="padding:16px 0">Está tudo em dia.</div>'}</div>
      <div class="topo" style="margin-top:26px"><button class="b" data-a="mes" data-v="-1" aria-label="Mês anterior">${seta(-1)}</button><b>${mesLongo(m)}</b><button class="b" data-a="mes" data-v="1" aria-label="Mês seguinte">${seta(1)}</button></div>
      <div class="nums"><div class="cartao"><span class="suave">Recebido</span><b>${D.euros(D.soma(pags))}</b><span class="suave">pagamentos feitos no mês</span></div>
      <div class="cartao"><span class="suave">Valor das aulas</span><b>${D.euros(D.soma(noMes(e.aulas).filter(D.cobrada)))}</b><span class="suave">aulas dadas e faltas cobradas</span></div></div>
      ${ganhosDoAno(m)}
      ${pags.length ? `<h2>Pagamentos do mês</h2><div class="cartao">${pags.map(linhaPag).join('')}</div>` : ''}`;
  },
};

// Total recebido em cada mês do ano letivo. Os meses por vir só aparecem se já tiverem pagamentos.
function ganhosDoAno(mes) {
  const ano = D.anoLetivo(mes), de = m => D.soma(e.pagamentos.filter(p => p.data.startsWith(m)));
  const linhas = ano.meses.map(m => [m, de(m)]).filter(([m, v]) => v || m <= hoje().slice(0, 7));
  if (!linhas.length) return '';
  return `<div class="cartao ano"><details data-d="ano" ${vista.abertos.has('ano') ? 'open' : ''}><summary><span>Ano letivo ${ano.nome}</span><span class="valor">${D.euros(D.soma(linhas.map(([, valor]) => ({ valor }))))}</span></summary>
    <div>${linhas.map(([m, v]) => `<button class="linha" data-a="irMes" data-v="${m}" ${m === mes ? 'aria-current="true"' : ''}><span class="meio">${mesLongo(m)}</span><span class="valor">${D.euros(v)}</span></button>`).join('')}</div></details></div>`;
}

// Vista mensal: grelha com as aulas de cada dia e, por baixo, a lista do dia escolhido.
const CORES = ['#1f5b7e', '#8a3f7a', '#2f6f45', '#9a4a1c', '#5a4aa0', '#9a2f3f', '#24686c', '#6b5a1a'];
const corAluna = id => CORES[e.alunas.findIndex(a => a.id === id) % CORES.length];
// Na grelha só cabe o primeiro nome; se houver repetidos, junta a inicial do último.
function nomeCurto(id) {
  const p = aluna(id).nome.trim().split(/\s+/), igual = e.alunas.filter(a => a.nome.trim().split(/\s+/)[0] === p[0]).length > 1;
  return igual && p.length > 1 ? `${p[0]} ${p.at(-1)[0]}` : p[0];
}
function horarioMes() {
  const mes = vista.dia.slice(0, 7), dias = D.grelhaMes(mes), porDia = {};
  for (const a of D.aulasEntre(e, dias[0], dias.at(-1))) (porDia[a.data] ||= []).push(a);
  const celula = d => {
    const l = (porDia[d] || []).filter(a => a.estado !== 'cancelada'), t = D.testesEntre(e, d, d), cabem = 3 - Math.min(t.length, 1), max = l.length > cabem ? cabem - 1 : cabem;
    const classes = [d.slice(0, 7) !== mes && 'fora', d === hoje() && 'hoje', d === vista.dia && 'escolhido'].filter(Boolean).join(' ');
    const agora = new Date(), est = a => a.estado === 'marcada' && D.passou(a, agora) ? 'conf' : a.estado, nc = l.filter(a => est(a) === 'conf').length;
    return `<button class="${classes}" data-a="dia" data-v="${d}" aria-label="${diaLongo(d)}, ${l.length === 1 ? '1 aula' : l.length + ' aulas'}${nc ? `, ${nc} por confirmar` : ''}${t.map(x => `, teste de ${esc(aluna(x.alunaId).nome)}`).join('')}" aria-pressed="${d === vista.dia}"><i>${Number(d.slice(8))}</i>${t.length ? `<span class="teste">${t.length > 1 ? t.length + ' testes' : 'Teste'}</span>` : ''}
      ${l.slice(0, max).map(a => `<span class="${est(a)}" style="--c:${corAluna(a.alunaId)}">${esc(nomeCurto(a.alunaId))}</span>`).join('')}${l.length > max ? `<em>+${l.length - max}</em>` : ''}</button>`;
  };
  const doDia = porDia[vista.dia] || [], testesDia = D.testesEntre(e, vista.dia, vista.dia);
  return `<div class="topo"><button class="b" data-a="mudarMes" data-v="-1" aria-label="Mês anterior">${seta(-1)}</button>
    <button class="b" data-a="mudarMes" data-v="0" aria-label="Voltar a hoje">${mesLongo(mes)}</button>
    <button class="b" data-a="mudarMes" data-v="1" aria-label="Mês seguinte">${seta(1)}</button></div>
    <div class="mes"><div class="cab" aria-hidden="true">${['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map(x => `<b>${x}</b>`).join('')}</div>${dias.map(celula).join('')}</div>
    <div class="legenda" aria-hidden="true"><span class="dada">Dada</span><span class="marcada">Marcada</span><span class="conf">Por confirmar</span><span class="falta">Faltou</span><span class="teste">Teste</span></div>
    <div class="dia ${vista.dia === hoje() ? 'hoje' : ''}"><span>${diaLongo(vista.dia)}</span></div>
    ${testesDia.length ? listaTestes(testesDia) : ''}${doDia.length ? listaAulas(doDia) : testesDia.length ? '' : '<div class="cartao pad suave">Sem aulas neste dia.</div>'}`;
}

function ficha(a) {
  const dada = D.materiaDada(e, a), itens = itensDe(a.programa), n = itens.filter(i => i.id in dada).length;
  const aulas = e.aulas.filter(x => x.alunaId === a.id && x.estado !== 'marcada').sort((x, y) => (y.data + y.hora).localeCompare(x.data + x.hora)).map(x => ({ ...x, chave: x.id }));
  const pags = e.pagamentos.filter(p => p.alunaId === a.id).sort((x, y) => y.data.localeCompare(x.data));
  // Primeiro os testes que aí vêm, por ordem; depois os já feitos, do mais recente para trás.
  const futuro = t => t.data >= hoje(), testes = [...a.testes].sort((x, y) => futuro(y) - futuro(x) || (futuro(x) ? 1 : -1) * x.data.localeCompare(y.data));
  const hor = a.horario.filter(h => !h.ate || h.ate >= hoje());
  return `<button class="b" data-a="ir" data-v="alunas">${seta(-1)}Alunas</button>
    <div class="topo" style="margin-top:12px"><div><h1>${esc(a.nome)}</h1><span class="suave">${a.programa ? NOME_PROGRAMA[a.programa] + ' · ' : ''}${D.euros(a.preco)}/h</span></div><button class="b" data-a="editarAluna" data-id="${a.id}">Editar</button></div>
    ${a.notas ? `<div class="info" style="white-space:pre-wrap">${esc(a.notas)}</div>` : ''}
    <div class="cartao"><button class="linha" data-a="pagamento" data-aluna="${a.id}"><span class="meio"><b>Registar pagamento</b></span><span class="valor">${textoSaldo(D.saldo(e, a.id))}</span></button>
    ${D.porPagar(e, a.id).n ? `<button class="linha" data-a="resumo" data-aluna="${a.id}"><span class="meio"><b>Enviar resumo das aulas por pagar</b></span>${seta(1)}</button>` : ''}</div>
    <h2>Testes</h2><div class="cartao">${testes.map(t => `<button class="linha" data-a="teste" data-id="${t.id}" data-aluna="${a.id}"><span class="meio"><b>${esc(t.nome) || 'Teste'}</b><span class="suave">${[dataCurta(t.data), quando(t.data)].filter(Boolean).join(' · ')}</span></span>${seta(1)}</button>`).join('')}
    <button class="linha" data-a="teste" data-aluna="${a.id}"><b style="color:var(--cor)">Acrescentar teste</b></button></div>
    <h2>Horário semanal</h2><div class="cartao">${hor.map(h => `<button class="linha" data-a="porHorario" data-id="${h.id}" data-aluna="${a.id}"><span class="hora">${h.hora}</span><span class="meio"><b>${DIAS[h.dia]}</b><span class="suave">${h.dur} min${h.desde > hoje() ? ' · desde ' + dataCurta(h.desde) : ''}</span></span>${seta(1)}</button>`).join('')}
    ${a.arquivada ? '<div class="linha suave">Aluna arquivada.</div>' : `<button class="linha" data-a="porHorario" data-aluna="${a.id}"><b style="color:var(--cor)">Acrescentar horário</b></button>`}</div>
    ${itens.length ? `<h2>Matéria dada: ${n} de ${itens.length}</h2><div class="barra"><i style="width:${100 * n / itens.length}%"></i></div>
    <div class="cartao">${PROGRAMA[a.programa].map((t, i) => { const it = t.grupos.flatMap(g => g.itens);
      return `<details data-d="${i}" ${vista.abertos.has(String(i)) ? 'open' : ''}><summary>${esc(t.nome)} <span class="suave">${it.filter(x => x.id in dada).length}/${it.length}</span></summary><div>${t.grupos.map(g => `<h3>${esc(g.nome)}</h3>${g.itens.map(x =>
        `<label class="visto"><input type="checkbox" data-a="tema" data-id="${x.id}" data-aluna="${a.id}" ${x.id in dada ? 'checked' : ''} ${dada[x.id] ? 'disabled' : ''}><span>${esc(x.nome)}${dada[x.id] ? ` <span class="suave">(aula de ${dataCurta(dada[x.id])})</span>` : ''}</span></label>`).join('')}`).join('')}</div></details>`; }).join('')}</div>` : ''}
    <h2>Aulas</h2>${aulas.length ? listaAulas(aulas, true) : '<div class="cartao pad suave">Ainda sem aulas registadas.</div>'}
    ${pags.length ? `<h2>Pagamentos</h2><div class="cartao">${pags.map(linhaPag).join('')}</div>` : ''}`;
}

// Redesenhar substitui os elementos: o foco volta ao que tinha os mesmos atributos, ou a focar.
let focar = null;
function desenhar(topo) {
  const f = document.activeElement?.closest?.('#ecra [data-a], #ecra summary');
  const chave = focar || (f && (f.matches('summary') ? `details[data-d="${f.parentNode.dataset.d}"] summary`
    : Object.entries(f.dataset).map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`).join('')));
  focar = null;
  document.querySelectorAll('#separadores button').forEach(b => {
    const s = b.dataset.v === vista.nome; b.classList.toggle('ativo', s); s ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  });
  $('#ecra').innerHTML = ecras[vista.nome]();
  // O botão "+" cria o que faz sentido em cada separador; na ficha, marca uma aula dessa aluna.
  const naFicha = vista.nome === 'alunas' && aluna(vista.aluna);
  const [acao, rotulo] = vista.nome === 'pagamentos' ? [e.alunas.length && 'pagamento', 'Registar pagamento']
    : vista.nome === 'alunas' && !naFicha ? ['editarAluna', 'Criar aluna']
    : [naFicha ? !naFicha.arquivada && 'aula' : ativas().length && 'aula', 'Marcar aula'];
  $('#mais').hidden = !acao; $('#mais').dataset.a = acao || ''; $('#mais').setAttribute('aria-label', rotulo);
  if (topo) scrollTo(0, 0);
  else if (chave && !$('dialog[open]')) $('#ecra').querySelector(chave)?.focus({ preventScroll: true });
}

// ---------- Formulários ----------
// aoGuardar devolve [campo, erro], só o erro, ou nada se correu bem.
// rascunho: { tipo, args } para voltar a abrir o mesmo formulário se a aplicação fechar a meio.
let sujo = () => false;
const conteudo = form => JSON.stringify([...new FormData(form)]);
function largarRascunho() { sujo = () => false; try { localStorage.removeItem(RASCUNHO); } catch { /* sem efeito */ } }
async function fecharFolha() {
  if (sujo() && !await perguntar('Descartar as alterações?', 'Descartar')) return;
  largarRascunho(); $('#folha').close();
}
$('#folha').addEventListener('cancel', ev => { if (ev.target === $('#folha')) { ev.preventDefault(); fecharFolha(); } });

function erroNoCampo(form, nome, texto) {
  const c = form.elements[nome];
  form.querySelector('#erro-campo')?.remove();
  c.setAttribute('aria-invalid', 'true'); c.setAttribute('aria-describedby', 'erro-campo');
  c.insertAdjacentHTML('afterend', `<span class="mau" id="erro-campo" role="alert">${esc(texto)}</span>`);
  c.focus();
  c.addEventListener('input', () => { c.removeAttribute('aria-invalid'); c.removeAttribute('aria-describedby'); form.querySelector('#erro-campo')?.remove(); }, { once: true });
}

function abrir(titulo, corpo, aoGuardar, { apagar, botao = 'Guardar', rascunho, depois, feito } = {}) {
  const f = $('#folha');
  esconderAviso(); largarRascunho();
  f.innerHTML = `<form novalidate><h1 id="titulo-folha">${esc(titulo)}</h1>${corpo}
    ${apagar ? `<button type="button" class="b m larga" id="apagar">${esc(apagar.texto)}</button>` : ''}
    <div class="rodape"><p class="mau" id="erro" role="alert"></p><div class="acoes"><button type="button" class="b" data-a="fechar">Voltar</button><button class="b p">${botao}</button></div></div></form>`;
  const form = f.querySelector('form');
  if (rascunho) {
    // O estado inicial só se conhece depois de o formulário acabar de se montar.
    queueMicrotask(() => {
      const inicial = conteudo(form);
      sujo = () => form.isConnected && conteudo(form) !== inicial;
      form.addEventListener('input', () => {
        try { sujo() ? localStorage.setItem(RASCUNHO, JSON.stringify({ ...rascunho, dados: [...new FormData(form)] })) : localStorage.removeItem(RASCUNHO); } catch { /* sem rascunho */ }
      });
    });
  }
  let aGuardar = false;
  form.onsubmit = async ev => {
    ev.preventDefault();
    if (aGuardar) return;
    aGuardar = true;
    try {
      const antes = feito && JSON.stringify(e);
      const erro = await aoGuardar(new FormData(form), form);
      $('#erro').textContent = '';
      if (Array.isArray(erro)) return erroNoCampo(form, ...erro);
      if (erro) { $('#erro').textContent = erro; return; }
      if (guardar()) { largarRascunho(); f.close(); feito ? avisar(feito(), [botaoAnular(antes)]) : avisar('Guardado.'); desenhar(); depois?.(); } else desenhar();
    } finally { aGuardar = false; }
  };
  if (apagar) $('#apagar').onclick = async () => {
    if (!await perguntar(apagar.pergunta, apagar.texto)) return;
    const anular = comAnular(apagar.fazer);
    if (guardar()) { largarRascunho(); f.close(); avisar(apagar.feito, [anular]); }
    desenhar();
  };
  if (!f.open) f.showModal();
  f.scrollTop = 0;
  return form;
}
// Se a aplicação fechou a meio de um formulário, volta a abri-lo com o que estava escrito.
async function retomar() {
  let r;
  try { r = JSON.parse(localStorage.getItem(RASCUNHO)); } catch { /* ilegível */ }
  if (!r || bloqueado) return;
  const [id, id2] = r.args || [], existe = {
    aula: () => (id ? encontrarAula(id) : ativas().length), aluna: () => !id || aluna(id),
    horario: () => aluna(id) && (!id2 || aluna(id).horario.some(h => h.id === id2)),
    ferias: () => ativas().length, teste: () => aluna(id) && (!id2 || aluna(id).testes.some(t => t.id === id2)),
    pagamento: () => (id ? e.pagamentos.some(p => p.id === id) : e.alunas.length && (!id2 || aluna(id2))),
  }[r.tipo];
  if (!existe?.() || !Array.isArray(r.dados)) return largarRascunho();
  ({ aula: () => formAula(id), aluna: () => formAluna(aluna(id)), horario: () => formHorario(aluna(id), id2), pagamento: () => formPagamento(id, id2), ferias: formFerias, teste: () => formTeste(aluna(id), id2) })[r.tipo]();
  await null; // deixa registar o estado inicial antes de repor o texto
  const form = $('#folha form'), valor = n => r.dados.find(d => d[0] === n)?.[1], al = form.elements.aluna;
  // A aluna vem primeiro, porque muda a lista de matéria.
  if (al && aluna(valor('aluna'))) { al.value = valor('aluna'); al.dispatchEvent(new Event('input', { bubbles: true })); }
  for (const c of form.elements) {
    if (!c.name || c === al) continue;
    if (c.type === 'checkbox' || c.type === 'radio') c.checked = r.dados.some(d => d[0] === c.name && d[1] === c.value);
    else if (valor(c.name) !== undefined) c.value = valor(c.name);
  }
  form.dispatchEvent(new Event('input'));
  $('#titulo-folha').insertAdjacentHTML('afterend', '<div class="info" role="status">Recuperei o que estavas a escrever. Ainda não está guardado.</div>');
}
const campo = (rotulo, html) => `<label class="c">${rotulo}${html}</label>`;
const escolha = (nome, ops, v) => `<select name="${nome}">${ops.map(([k, t]) => `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const euroTxt = c => (c / 100).toFixed(2).replace('.', ',').replace(',00', '');
const dinheiro = (nome, v) => `<input name="${nome}" inputmode="decimal" autocomplete="off" value="${v}">`;
const duracao = v => Number.isInteger(v) && v >= 5 && v <= 600;

function formAluna(a) {
  const id = a?.id;
  abrir(a ? 'Editar aluna' : 'Criar aluna', campo('Nome', `<input name="nome" autocomplete="off" value="${esc(a?.nome || '')}">`)
    + `<div class="dois">${campo('Programa', escolha('programa', [['10', 'Mat. A 10.º'], ['11', 'Mat. A 11.º'], ['12', 'Mat. A 12.º'], ['sec', 'Matemática do secundário (10.º ao 12.º)'], ['', 'Outro']], a ? a.programa : '12'))}${campo('Preço por hora (€)', dinheiro('preco', a ? euroTxt(a.preco) : ''))}</div>`
    + (a ? '<p class="suave">Um preço novo só conta para aulas ainda por registar.</p>' : '')
    + campo('Notas', `<textarea name="notas">${esc(a?.notas || '')}</textarea>`),
  f => {
    const nome = f.get('nome').trim(), preco = D.lerEuros(f.get('preco'));
    if (!nome) return ['nome', 'Escreve o nome.'];
    if (preco === null) return ['preco', 'Escreve um preço, como 15 ou 12,50.'];
    const novo = { nome, preco, programa: f.get('programa'), notas: f.get('notas').trim() };
    if (a) Object.assign(a, novo);
    else { a = { id: D.novoId(), ...novo, arquivada: false, temas: [], testes: [], horario: [] }; e.alunas.push(a); vista = { ...vista, nome: 'alunas', aluna: a.id, abertos: new Set() }; }
  }, { rascunho: { tipo: 'aluna', args: [id] }, depois: id ? null : () => formHorario(a), apagar: a && (a.arquivada
    ? { texto: 'Voltar a ativar', feito: 'Aluna ativa.', pergunta: `Reativar ${a.nome}? É preciso voltar a pôr o horário.`, fazer: () => { a.arquivada = false; } }
    : { texto: 'Arquivar', feito: 'Aluna arquivada.', pergunta: `Arquivar ${a.nome}? O horário semanal termina hoje. O histórico e os pagamentos ficam guardados.`, fazer: () => { a.arquivada = true; a.horario.forEach(terminar); } }) });
}
const terminar = h => { const ontem = D.maisDias(hoje(), -1); if (!h.ate || h.ate > ontem) h.ate = ontem; };

function formHorario(a, id) {
  const h = a.horario.find(x => x.id === id);
  abrir(h ? 'Mudar horário' : `Horário de ${a.nome}`, campo('Dia', escolha('dia', [1, 2, 3, 4, 5, 6, 0].map(d => [d, DIAS[d]]), h ? h.dia : 1))
    + `<div class="dois">${campo('Hora', `<input type="time" name="hora" value="${h?.hora || '17:00'}">`)}${campo('Duração (min)', `<input name="dur" inputmode="numeric" value="${h?.dur || 60}">`)}</div>`
    + campo('A partir de', `<input type="date" name="desde" value="${h && h.desde > hoje() ? h.desde : hoje()}">`)
    + (h ? '<p class="suave">As aulas antes desta data ficam como estão.</p>' : ''),
  f => {
    const dur = Number(f.get('dur')), desde = f.get('desde');
    if (!f.get('hora')) return ['hora', 'Preenche a hora.'];
    if (!duracao(dur)) return ['dur', 'Entre 5 e 600 minutos.'];
    if (!desde) return ['desde', 'Preenche a data.'];
    if (h?.ate && desde > h.ate) return ['desde', `Este horário termina em ${dataCurta(h.ate)}.`];
    const novo = { dia: Number(f.get('dia')), hora: f.get('hora'), dur, desde };
    h ? D.mudarHorario(e, a, h, novo) : a.horario.push({ id: D.novoId(), ...novo, ate: null });
  }, { rascunho: { tipo: 'horario', args: [a.id, id] }, apagar: h && { texto: 'Terminar horário', feito: 'Horário terminado.',
    pergunta: `Terminar o horário de ${DIAS[h.dia]} às ${h.hora}? As aulas a partir de hoje saem da agenda; as anteriores ficam.`, fazer: () => terminar(h) } });
}

function formTeste(a, id) {
  const t = a.testes.find(x => x.id === id);
  abrir(t ? 'Editar teste' : `Teste de ${a.nome}`, campo('Data', `<input type="date" name="data" value="${t?.data || ''}">`)
    + campo('Matéria', `<input name="nome" autocomplete="off" placeholder="Por exemplo, complexos" value="${esc(t?.nome || '')}">`),
  f => {
    if (!f.get('data')) return ['data', 'Preenche a data do teste.'];
    const novo = { data: f.get('data'), nome: f.get('nome').trim() };
    t ? Object.assign(t, novo) : a.testes.push({ id: D.novoId(), ...novo });
  }, { rascunho: { tipo: 'teste', args: [a.id, id] }, apagar: t && { texto: 'Apagar teste', feito: 'Teste apagado.',
    pergunta: 'Apagar este teste?', fazer: () => { a.testes = a.testes.filter(x => x !== t); } } });
}

function formFerias() {
  let n = 0;
  const contar = t => (t === 1 ? '1 aula' : `${t} aulas`);
  const form = abrir('Férias', '<p class="suave">Cancela as aulas marcadas entre duas datas. As já dadas e as faltas não mudam.</p>'
    + campo('Quem', escolha('aluna', [['', 'Todas as alunas'], ...ativas().map(a => [a.id, a.nome])], ''))
    + `<div class="dois">${campo('Primeiro dia', `<input type="date" name="de" value="${hoje()}">`)}${campo('Último dia', '<input type="date" name="ate">')}</div><p id="contagem" role="status"></p>`,
  f => {
    const de = f.get('de'), ate = f.get('ate');
    if (!de) return ['de', 'Preenche a data.'];
    if (!ate) return ['ate', 'Preenche a data.'];
    if (ate < de) return ['ate', 'Tem de ser depois do primeiro dia.'];
    if (ate > D.maisDias(de, 366)) return ['ate', 'No máximo, um ano.'];
    const l = D.aulasDeFerias(e, de, ate, f.get('aluna'));
    n = l.length;
    if (!n) return 'Não há aulas marcadas nessas datas.';
    D.cancelar(e, l);
  }, { rascunho: { tipo: 'ferias', args: [] }, botao: 'Cancelar aulas', feito: () => (n === 1 ? '1 aula cancelada.' : `${n} aulas canceladas.`) });
  form.addEventListener('input', () => {
    const { de, ate, aluna: al } = form.elements, valido = de.value && ate.value && ate.value >= de.value && ate.value <= D.maisDias(de.value, 366);
    const l = valido ? D.aulasDeFerias(e, de.value, ate.value, al.value) : [], q = new Set(l.map(a => a.alunaId)).size;
    $('#contagem').textContent = !valido ? '' : !l.length ? 'Não há aulas marcadas nessas datas.' : `Vai cancelar ${contar(l.length)}${al.value ? '' : q === 1 ? ' de 1 aluna' : ` de ${q} alunas`}.`;
  });
}

// Mensagem com as aulas por pagar, para rever e enviar pelo WhatsApp ou por outra aplicação.
function formResumo(a) {
  const l = D.aulasPorPagar(e, a.id), divida = -D.saldo(e, a.id), pago = D.soma(l) - divida;
  const dia = s => D.deIso(s).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' });
  const texto = [`Olá! ${l.length === 1 ? 'Segue a aula' : 'Seguem as aulas'} por pagar de ${a.nome}:`, '', ...l.map(x => `- ${dia(x.data)}, ${x.dur} min${x.estado === 'falta' ? ' (falta)' : ''}: ${D.euros(x.valor)}`),
    ...(pago > 0 ? [`- Já pago: ${D.euros(pago)}`] : []), '', `Total: ${D.euros(divida)}`].join('\n');
  const form = abrir('Resumo para enviar', campo('Mensagem', `<textarea name="texto" style="min-height:${Math.min(320, 150 + 24 * l.length)}px">${esc(texto)}</textarea>`)
    + '<p class="suave">Podes mudar o texto. A aplicação não envia nada sozinha.</p>', () => {}, { botao: navigator.share ? 'Enviar' : 'Copiar' });
  form.onsubmit = async ev => {
    ev.preventDefault();
    const text = form.elements.texto.value;
    try {
      if (navigator.share) await navigator.share({ text }); else await navigator.clipboard.writeText(text);
      fecharFolha(); if (!navigator.share) avisar('Mensagem copiada.');
    } catch (x) { if (x.name !== 'AbortError') $('#erro').textContent = 'Não foi possível enviar. Seleciona o texto e copia-o.'; }
  };
}

function encontrarAula(chave) {
  if (!chave.startsWith('v:')) return e.aulas.find(a => a.id === chave);
  const d = chave.split(':')[2];
  return D.aulasEntre(e, d, d).find(a => a.chave === chave);
}

function formAula(chave) {
  const nova = !chave, daFicha = vista.nome === 'alunas' && ativas().find(x => x.id === vista.aluna), primeira = daFicha || ativas()[0];
  const a = nova ? { id: null, alunaId: primeira.id, data: vista.nome !== 'horario' ? hoje() : vista.modo === 'mes' ? vista.dia : vista.semana > hoje() ? vista.semana : hoje(), hora: '17:00', dur: 60, estado: 'marcada', cobrar: false, valor: D.precoAula(primeira, 60), temas: [], sumario: '', tpc: '', horarioId: null, horarioData: null } : encontrarAula(chave);
  if (!a) return;
  const pag = a.id && e.pagamentos.find(p => p.aulaId === a.id);
  const estado = a.estado === 'marcada' && D.passou(a, new Date()) && !nova ? 'dada' : a.estado;
  const form = abrir(nova ? 'Marcar aula' : aluna(a.alunaId).nome,
    (nova ? campo('Aluna', escolha('aluna', ativas().map(x => [x.id, x.nome]), a.alunaId)) : `<span class="suave">${diaLongo(a.data)}</span>`)
    + `<div id="anterior"></div><div class="seg">${Object.entries(ESTADOS).map(([k, t]) => `<label><input type="radio" name="estado" value="${k}" ${k === estado ? 'checked' : ''}>${t}</label>`).join('')}</div><p class="suave" id="futura">Antes do dia da aula, só a podes marcar ou cancelar.</p>`
    + `<label class="visto" id="lcobrar"><input type="checkbox" name="cobrar" ${a.cobrar ? 'checked' : ''}><span>Cobrar mesmo assim</span></label>`
    + `<div id="contas">${campo('Valor da aula (€)', dinheiro('valor', euroTxt(a.valor)))}<label class="visto"><input type="checkbox" name="pago" ${pag ? 'checked' : ''}><span>Já foi paga <span class="suave">(regista o pagamento)</span></span></label><p class="aviso-campo" id="duplo" role="status"></p></div>`
    + `<div id="licao">${campo('Sumário', `<textarea name="sumario">${esc(a.sumario)}</textarea>`)}${campo('Trabalho de casa', `<textarea name="tpc">${esc(a.tpc)}</textarea>`)}<div id="temas"></div></div>`
    + `<h2>Data e hora</h2>${campo('Data', `<input type="date" name="data" value="${a.data}">`)}<div class="dois">${campo('Hora', `<input type="time" name="hora" value="${a.hora}">`)}${campo('Duração (min)', `<input name="dur" inputmode="numeric" value="${a.dur}">`)}</div>`,
  f => {
    const al = aluna(f.get('aluna') || a.alunaId), dur = Number(f.get('dur')), est = f.get('estado'), valor = D.lerEuros(f.get('valor'));
    if (!f.get('data')) return ['data', 'Preenche a data.'];
    if (!f.get('hora')) return ['hora', 'Preenche a hora.'];
    if (!duracao(dur)) return ['dur', 'Entre 5 e 600 minutos.'];
    if (valor === null) { $('#contas').hidden = false; return ['valor', 'Escreve um valor, como 15 ou 12,50.']; }
    const visiveis = new Set(itensDe(al.programa).map(i => i.id));
    const r = { id: a.id || D.novoId(), alunaId: al.id, data: f.get('data'), hora: f.get('hora'), dur, estado: est, cobrar: est === 'falta' && f.has('cobrar'), valor,
      temas: [...a.temas.filter(t => !visiveis.has(t)), ...f.getAll('tema')], sumario: f.get('sumario').trim(), tpc: f.get('tpc').trim(), horarioId: a.horarioId, horarioData: a.horarioData };
    const i = e.aulas.findIndex(x => x.id === r.id);
    i < 0 ? e.aulas.push(r) : e.aulas[i] = r;
    focar = `[data-a="aula"][data-id="${r.id}"]`;
    // O pagamento ligado à aula só muda quando a opção "Já foi paga" está à vista.
    if (D.cobrada(r)) {
      if (f.has('pago') && !pag && valor > 0) e.pagamentos.push({ id: D.novoId(), alunaId: al.id, data: hoje(), valor, metodo: '', aulaId: r.id });
      else if (!f.has('pago') && pag) e.pagamentos = e.pagamentos.filter(p => p !== pag);
      else if (pag && pag.valor === a.valor && valor > 0) pag.valor = valor;
    }
  }, { rascunho: { tipo: 'aula', args: [chave] }, apagar: a.id && !a.horarioId ? { texto: 'Apagar aula', feito: 'Aula apagada.', pergunta: `Apagar esta aula?${pag ? ' O pagamento mantém-se e fica como crédito.' : ''}`,
    fazer: () => { e.aulas = e.aulas.filter(x => x.id !== a.id); if (pag) pag.aulaId = null; } } : null });

  let manual = !nova && a.valor !== D.precoAula(aluna(a.alunaId), a.dur);
  const atual = () => aluna(form.elements.aluna?.value || a.alunaId);
  const mostrar = () => {
    // Uma aula de um dia futuro só pode estar marcada ou cancelada.
    const futura = form.elements.data.value > hoje();
    $('#futura').hidden = !futura;
    for (const o of form.elements.estado) {
      if (o.value !== 'dada' && o.value !== 'falta') continue;
      o.disabled = futura;
      if (futura && o.checked) form.elements.estado.value = 'marcada';
    }
    const s = form.elements.estado.value;
    $('#lcobrar').hidden = s !== 'falta'; $('#licao').hidden = s !== 'dada';
    $('#contas').hidden = !(s === 'dada' || (s === 'falta' && form.elements.cobrar.checked));
    // Saldo sem contar com esta aula nem com o pagamento dela: se já a cobre, o pagamento pode estar repetido.
    const al = atual(), resto = D.saldo(e, al.id) + (a.id && a.alunaId === al.id && D.cobrada(a) ? a.valor : 0) - (pag ? pag.valor : 0), v = D.lerEuros(form.elements.valor.value);
    $('#duplo').textContent = form.elements.pago.checked && v && resto >= v ? `Já há ${D.euros(resto)} pagos que cobrem esta aula. Marca só se for outro pagamento.` : '';
  };
  const temas = () => {
    const al = atual(), antes = e.aulas.filter(x => x.alunaId === al.id && x.estado === 'dada' && x.id !== a.id && x.data <= a.data).sort((x, y) => (y.data + y.hora).localeCompare(x.data + x.hora))[0];
    $('#anterior').innerHTML = antes && (antes.sumario || antes.tpc) ? `<div class="info"><b>Última aula, ${dataCurta(antes.data)}</b>${antes.sumario ? `<p>${esc(antes.sumario)}</p>` : ''}${antes.tpc ? `<p>TPC: ${esc(antes.tpc)}</p>` : ''}</div>` : '';
    const dada = D.materiaDada(e, al);
    // Sem matéria nesta aula, abre o tema em que ficou a última aula com matéria.
    const visiveis = new Set(itensDe(al.programa).map(i => i.id));
    const ultima = e.aulas.filter(x => x.alunaId === al.id && x.estado === 'dada' && x.id !== a.id && x.data <= a.data && x.temas.some(t => visiveis.has(t))).sort((x, y) => (y.data + y.hora).localeCompare(x.data + x.hora))[0];
    const emCurso = a.temas.some(t => visiveis.has(t)) ? a.temas : ultima?.temas || [];
    $('#temas').innerHTML = al.programa ? `<h2>Matéria dada nesta aula</h2><div class="cartao">${PROGRAMA[al.programa].map(t => { const n = t.grupos.flatMap(g => g.itens).filter(x => emCurso.includes(x.id)).length;
      return `<details ${n ? 'open' : ''}><summary>${esc(t.nome)}</summary><div>${t.grupos.map(g => `<h3>${esc(g.nome)}</h3>${g.itens.map(x => `<label class="visto"><input type="checkbox" name="tema" value="${x.id}" ${a.temas.includes(x.id) ? 'checked' : ''}><span>${esc(x.nome)}${x.id in dada && !a.temas.includes(x.id) ? ' <span class="suave">(já dada)</span>' : ''}</span></label>`).join('')}`).join('')}</div></details>`; }).join('')}</div>` : '';
  };
  form.oninput = ev => {
    if (ev.target === form) manual = form.elements.valor.value !== euroTxt(D.precoAula(atual(), Number(form.elements.dur.value))); // rascunho reposto
    if (ev.target.name === 'valor') manual = true;
    if (ev.target.name === 'aluna') temas();
    if (['dur', 'aluna'].includes(ev.target.name) && !manual && duracao(Number(form.elements.dur.value))) form.elements.valor.value = euroTxt(D.precoAula(atual(), Number(form.elements.dur.value)));
    mostrar();
  };
  temas(); mostrar();
}

function formPagamento(id, deAluna) {
  const p = e.pagamentos.find(x => x.id === id), al = p?.alunaId || deAluna, divida = al && !p ? Math.max(0, -D.saldo(e, al)) : 0;
  const lista = p || deAluna ? [aluna(al)] : [...ativas(), ...e.alunas.filter(a => a.arquivada)];
  const metodos = ['MB Way', 'Dinheiro', 'Transferência', ''];
  const form = abrir(p ? 'Editar pagamento' : 'Registar pagamento', campo('Aluna', escolha('aluna', lista.map(a => [a.id, a.nome]), al))
    + `<div class="dois">${campo('Valor (€)', dinheiro('valor', p ? euroTxt(p.valor) : divida ? euroTxt(divida) : ''))}${campo('Data', `<input type="date" name="data" value="${p?.data || hoje()}">`)}</div>`
    + campo('Forma de pagamento', escolha('metodo', metodos.map(m => [m, m || 'Outra']), p ? p.metodo : 'MB Way')) + '<p class="aviso-campo" id="credito" role="status"></p>',
  async f => {
    const valor = D.lerEuros(f.get('valor'));
    if (!valor) return ['valor', 'Escreve um valor maior do que zero.'];
    if (!f.get('data')) return ['data', 'Preenche a data.'];
    const n = { alunaId: f.get('aluna'), valor, data: f.get('data'), metodo: f.get('metodo') };
    const igual = !p && e.pagamentos.find(x => x.alunaId === n.alunaId && x.valor === valor && x.data >= D.maisDias(n.data, -3) && x.data <= D.maisDias(n.data, 3));
    if (igual && !await perguntar(`Já registaste ${D.euros(valor)} de ${aluna(n.alunaId).nome} em ${dataCurta(igual.data)}. Registar outro pagamento igual?`, 'Registar outro', false)) return 'O pagamento não foi registado.';
    p ? Object.assign(p, n) : e.pagamentos.push({ id: D.novoId(), ...n, aulaId: null });
  }, { rascunho: { tipo: 'pagamento', args: [id, deAluna] }, apagar: p && { texto: 'Apagar pagamento', feito: 'Pagamento apagado.', pergunta: `Apagar o pagamento de ${D.euros(p.valor)}?`, fazer: () => { e.pagamentos = e.pagamentos.filter(x => x !== p); } } });
  // Avisa quando o valor passa a dívida, que é o sinal de um pagamento já registado na aula.
  const credito = () => {
    const v = D.lerEuros(form.elements.valor.value), novo = D.saldo(e, form.elements.aluna.value) + (v || 0) - (p && p.alunaId === form.elements.aluna.value ? p.valor : 0);
    $('#credito').textContent = v && novo > 0 ? `Fica com ${D.euros(novo)} de crédito.` : '';
  };
  if (!p && !deAluna) {
    const sugerir = () => { const s = D.saldo(e, form.elements.aluna.value); form.elements.valor.value = s < 0 ? euroTxt(-s) : ''; };
    form.elements.aluna.addEventListener('input', sugerir); sugerir();
  }
  form.addEventListener('input', credito); credito();
}

// ---------- Definições: Google Calendar e cópia de segurança ----------
function estadoGoogle() {
  const g = G.google;
  if (g.emCurso) return 'A enviar as aulas. A primeira vez pode demorar um ou dois minutos.';
  if (g.erro) return `<span class="mau">${esc(g.erro)}</span>`;
  return g.ultima ? 'Atualizado em ' + new Date(g.ultima).toLocaleString('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Ainda não foi enviado nada.';
}
function formDefinicoes() {
  abrir('Definições', `<h2>Google Calendar</h2>${G.google.url
    ? `<p class="suave" id="estado-google" role="status">${estadoGoogle()}</p><button type="button" class="b larga" data-a="enviarGoogle">Atualizar agora</button><button type="button" class="b m larga" data-a="desligarGoogle">Desligar</button>`
    : `<p>Cola aqui o endereço do teu script do Google. As aulas passam a aparecer no calendário "Explicações".</p>${campo('Endereço do script', '<input name="url" type="url" autocomplete="off" autocapitalize="off" placeholder="https://script.google.com/...">')}<button type="button" class="b p larga" data-a="ligarGoogle">Ligar</button>`}
    <h2>Cópia de segurança</h2><p>Os dados estão só neste aparelho. Guarda uma cópia nos Ficheiros ou no iCloud de vez em quando.</p>
    <p class="suave">${e.ultimaCopia ? 'Última cópia: ' + dataCurta(e.ultimaCopia) : 'Ainda não fizeste nenhuma cópia.'}</p>
    <button type="button" class="b p larga" data-a="exportar">Guardar cópia</button>
    <button type="button" class="b larga" data-a="importar">Repor uma cópia</button>
    <p class="suave">A cópia não está cifrada: tem nomes, notas e pagamentos.</p>
    <p class="suave">Versão ${VERSAO}</p>`, () => {});
  $('#folha .acoes .p').remove();
  $('#folha form').onsubmit = ev => ev.preventDefault();
}
async function exportar() {
  const bruto = bloqueado ? localStorage.getItem(CHAVE) : JSON.stringify({ ...e, ultimaCopia: hoje() }, null, 1);
  const f = new File([bruto], `explicacoes-${hoje()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ files: [f] }); } catch (x) { if (x.name !== 'AbortError') avisar('Não foi possível partilhar o ficheiro.'); return; }
  } else {
    const u = URL.createObjectURL(f), l = document.createElement('a');
    l.href = u; l.download = f.name; l.click(); setTimeout(() => URL.revokeObjectURL(u), 10000);
  }
  if (bloqueado) return;
  e.ultimaCopia = hoje(); if (guardar()) { $('#folha').close(); avisar('Cópia criada.'); } desenhar();
}
$('#ficheiro').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  let n;
  try { n = D.lerCopia(await f.text()); } catch { return avisar('Este ficheiro não é uma cópia válida. Nada foi alterado.'); }
  if (!await perguntar(`Substituir os dados atuais pela cópia? Alunas: ${e.alunas.length} → ${n.alunas.length}. Aulas: ${e.aulas.length} → ${n.aulas.length}. Pagamentos: ${e.pagamentos.length} → ${n.pagamentos.length}.`, 'Substituir')) return;
  e = n; bloqueado = false; vista.aluna = null; largarRascunho();
  if (guardar()) { $('#folha').close(); avisar('Cópia reposta.'); } desenhar(true);
};

// ---------- Toques ----------
const acoes = {
  ir: b => { vista.nome = b.dataset.v; vista.aluna = null; vista.semana = D.segunda(hoje()); vista.dia = hoje(); desenhar(true); },
  verAluna: b => { vista.nome = 'alunas'; vista.aluna = b.dataset.id; vista.abertos = new Set(); desenhar(true); },
  semana: b => { const n = Number(b.dataset.v); vista.semana = n ? D.maisDias(vista.semana, n) : D.segunda(hoje()); desenhar(); },
  modo: b => {
    if (b.dataset.v === vista.modo) return;
    vista.modo = b.dataset.v;
    // Mantém o período à vista ao trocar de modo.
    if (vista.modo === 'semana') vista.semana = D.segunda(vista.dia);
    else vista.dia = vista.semana === D.segunda(hoje()) ? hoje() : vista.semana;
    try { localStorage.setItem('explicacoes-vista', vista.modo); } catch { /* é só uma preferência */ }
    desenhar();
  },
  dia: b => { vista.dia = b.dataset.v; desenhar(); },
  mudarMes: b => {
    const n = Number(b.dataset.v), d = D.deIso(vista.dia.slice(0, 7) + '-01');
    const novo = D.iso(new Date(d.getFullYear(), d.getMonth() + n, 1));
    vista.dia = !n || novo.slice(0, 7) === hoje().slice(0, 7) ? hoje() : novo; desenhar();
  },
  mes: b => { const d = D.deIso(vista.mes + '-01'); vista.mes = D.iso(new Date(d.getFullYear(), d.getMonth() + Number(b.dataset.v), 1)).slice(0, 7); desenhar(); },
  irMes: b => { vista.mes = b.dataset.v; desenhar(); },
  ferias: formFerias, resumo: b => formResumo(aluna(b.dataset.aluna)), teste: b => formTeste(aluna(b.dataset.aluna), b.dataset.id),
  editarAluna: b => formAluna(aluna(b.dataset.id)),
  porHorario: b => formHorario(aluna(b.dataset.aluna), b.dataset.id),
  // Um toque regista a aula como dada, com o valor habitual. O sumário fica à distância de outro toque.
  confirmar: b => {
    const a = encontrarAula(b.dataset.id);
    if (!a) return;
    const { chave, ...r } = a, id = a.id || D.novoId();
    const anular = comAnular(() => {
      const i = e.aulas.findIndex(x => x.id === id), nova = { ...r, id, estado: 'dada' };
      i < 0 ? e.aulas.push(nova) : e.aulas[i] = nova;
    });
    focar = `[data-a="aula"][data-id="${id}"]`;
    if (guardar()) avisar('Aula dada.', [['Sumário', () => formAula(id)], anular]);
    desenhar();
  },
  aula: b => b.dataset.id || ativas().length ? formAula(b.dataset.id) : avisar('Cria primeiro uma aluna.'),
  pagamento: b => formPagamento(b.dataset.id, b.dataset.aluna),
  tema: b => { const a = aluna(b.dataset.aluna), t = b.dataset.id; a.temas = b.checked ? [...a.temas, t] : a.temas.filter(x => x !== t); guardar(); desenhar(); },
  definicoes: formDefinicoes, exportar,
  ligarGoogle: () => {
    const url = $('#folha [name=url]').value.trim();
    if (!G.enderecoValido(url)) { $('#erro').textContent = 'O endereço tem de começar por https://script.google.com/ e acabar em /exec.'; return; }
    G.ligar(url); formDefinicoes();
    if (e.alunas.length) G.sincronizar(true); else avisar('Ligado. As aulas são enviadas quando criares a primeira aluna.');
  },
  enviarGoogle: () => G.sincronizar(true),
  desligarGoogle: async () => { if (await perguntar('Desligar do Google Calendar? As aulas que já lá estão ficam, mas deixam de se atualizar.', 'Desligar')) { G.desligar(); formDefinicoes(); desenhar(); } },
 importar: () => $('#ficheiro').click(), fechar: fecharFolha,
};
document.addEventListener('click', ev => { const b = ev.target.closest('[data-a]'); if (b && !b.disabled) acoes[b.dataset.a](b); });
document.addEventListener('toggle', ev => { const d = ev.target; if (d.dataset?.d) d.open ? vista.abertos.add(d.dataset.d) : vista.abertos.delete(d.dataset.d); }, true);
// Ao voltar à aplicação noutro dia ou hora, o ecrã atualiza-se.
document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (!$('#folha').open) desenhar(); G.agendar(); registo?.update().catch(() => {}); recarregar(); });

G.iniciar(() => bloqueado ? null : e, () => { const x = $('#estado-google'); if (x) x.innerHTML = estadoGoogle(); else if (!$('#folha').open && vista.nome === 'hoje') desenhar(); });
desenhar();
retomar();
G.agendar();
navigator.storage?.persist?.();
// Versão nova: ao voltar à aplicação, procura-a e recarrega, mas nunca a meio de um formulário ou com um "Anular" à vista.
var registo, haNova = false;
function recarregar() { if (haNova && !$('dialog[open]') && !$('#aviso').classList.contains('ver')) location.reload(); }
if ('serviceWorker' in navigator) {
  const jaTinha = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { haNova = jaTinha; recarregar(); });
  navigator.serviceWorker.register('sw.js').then(r => { registo = r; }).catch(() => {});
}
