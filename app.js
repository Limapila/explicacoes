// Interface da aplicação. As regras de cálculo estão em dados.js.
import { PROGRAMA } from './programa.js';
import * as D from './dados.js';
import * as G from './google.js';

// 'sec' junta os três anos. Os tópicos têm os mesmos id, por isso mudar de programa não perde a matéria dada.
PROGRAMA.sec = ['10', '11', '12'].flatMap(ano => PROGRAMA[ano].map(t => ({ ...t, nome: `${ano}.º · ${t.nome}` })));
const NOME_PROGRAMA = { 10: '10.º ano', 11: '11.º ano', 12: '12.º ano', sec: 'Mat. do secundário' };

const CHAVE = 'explicacoes';
const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const ESTADOS = { marcada: 'Marcada', dada: 'Dada', falta: 'Faltou', cancelada: 'Cancelada' };
const $ = s => document.querySelector(s);
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const hoje = () => D.iso(new Date());
const dataCurta = s => D.deIso(s).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', ...(s.slice(0, 4) !== hoje().slice(0, 4) && { year: 'numeric' }) });
const diaLongo = s => D.deIso(s).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });

let e = D.VAZIO(), bloqueado = false;
let vista = { nome: 'hoje', semana: D.segunda(hoje()), mes: hoje().slice(0, 7), aluna: null,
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
  try { localStorage.setItem(CHAVE, JSON.stringify(e)); G.agendar(); return true; }
  catch { avisar('Não foi possível guardar. Faz já uma cópia de segurança.'); }
}
const aluna = id => e.alunas.find(a => a.id === id);
const ativas = () => e.alunas.filter(a => !a.arquivada).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));

let relogio;
function avisar(t) {
  if ($('#folha').open && $('#erro')) $('#erro').textContent = t; // o aviso ficaria tapado pela folha
  $('#aviso').textContent = t; $('#aviso').classList.add('ver');
  clearTimeout(relogio); relogio = setTimeout(() => $('#aviso').classList.remove('ver'), 2800);
}
function perguntar(texto, botao, perigo = true) {
  const d = $('#pergunta');
  d.innerHTML = `<p>${esc(texto)}</p><form method="dialog" class="acoes"><button class="b" value="nao">Voltar</button>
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
  return `<button class="linha ${a.estado}" data-a="aula" data-id="${esc(a.chave)}"><span class="hora">${a.hora}</span>
    <span class="meio"><b>${esc(aluna(a.alunaId).nome)}</b><span class="suave">${esc(sub)}</span></span>
    <span class="et ${conf ? 'conf' : a.estado}">${conf ? 'Confirmar' : ESTADOS[a.estado]}</span></button>`;
}
function listaAulas(l, comData) {
  const vivas = l.filter(a => a.estado !== 'cancelada');
  const choca = a => a.estado !== 'cancelada' && vivas.some(b => b !== a && b.data === a.data && D.minutos(a.hora) < D.minutos(b.hora) + b.dur && D.minutos(b.hora) < D.minutos(a.hora) + a.dur);
  return `<div class="cartao">${l.map(a => linhaAula(a, comData, choca(a))).join('')}</div>`;
}
const linhaPag = p => `<button class="linha" data-a="pagamento" data-id="${p.id}"><span class="meio"><b>${esc(aluna(p.alunaId).nome)}</b>
  <span class="suave">${dataCurta(p.data)}${p.metodo ? ' · ' + esc(p.metodo) : ''}</span></span><span class="valor bom">+${D.euros(p.valor)}</span></button>`;
const itensDe = prog => (PROGRAMA[prog] || []).flatMap(t => t.grupos.flatMap(g => g.itens));

// ---------- Ecrãs ----------
const ecras = {
  hoje() {
    const h = hoje(), conf = D.porConfirmar(e, new Date()).filter(a => a.data < h), dia = D.aulasEntre(e, h, h);
    const divida = e.alunas.reduce((s, a) => s + Math.max(0, -D.saldo(e, a.id)), 0);
    const velha = e.alunas.length && (!e.ultimaCopia || e.ultimaCopia < D.maisDias(h, -14));
    const prox = D.aulasEntre(e, D.maisDias(h, 1), D.maisDias(h, 7)).filter(a => a.estado === 'marcada').slice(0, 3);
    return `<div class="topo"><div><h1>Hoje</h1><span class="suave">${diaLongo(h)}</span></div><button class="b" data-a="definicoes">Definições</button></div>
    ${bloqueado ? '<div class="nota">Os dados guardados não puderam ser lidos. Não foram apagados. Em "Definições", repõe uma cópia de segurança.</div>' : ''}
    ${!e.alunas.length ? `<div class="cartao pad"><p>Começa por criar uma aluna, com o preço por hora e o horário semanal.</p><button class="b p larga" data-a="editarAluna">Criar aluna</button></div>`
      : `${dia.length ? listaAulas(dia) : '<div class="cartao pad suave">Sem aulas hoje.</div>'}
      <button class="b p larga" data-a="aula">Marcar aula</button>
      ${conf.length ? `<h2>Por confirmar (${conf.length})</h2>${listaAulas(conf, true)}` : ''}
      ${prox.length ? `<h2>A seguir</h2>${listaAulas(prox, true)}` : ''}
      ${divida ? `<h2>Pagamentos</h2><div class="cartao"><button class="linha" data-a="ir" data-v="pagamentos"><span class="meio">Total por receber</span><span class="valor mau">${D.euros(divida)}</span></button></div>` : ''}`}
    ${velha ? `<div class="nota">${e.ultimaCopia ? 'A última cópia de segurança tem mais de duas semanas.' : 'Ainda não fizeste nenhuma cópia de segurança.'} Vai a "Definições".</div>` : ''}
    ${G.google.erro ? `<div class="nota"><b>Google Calendar</b><p>${esc(G.google.erro)}</p></div>` : ''}`;
  },
  horario() {
    const cimo = `<div class="topo"><h1>Horário</h1>${ativas().length ? '<button class="b p" data-a="aula">Marcar</button>' : ''}</div>
      <div class="modos">${[['mes', 'Mês'], ['semana', 'Semana']].map(([k, t]) => `<button data-a="modo" data-v="${k}" aria-pressed="${vista.modo === k}">${t}</button>`).join('')}</div>`;
    if (vista.modo === 'mes') return cimo + horarioMes();
    const s = vista.semana, fim = D.maisDias(s, 6), todas = D.aulasEntre(e, s, fim);
    let r = `${cimo}
      <div class="topo"><button class="b" data-a="semana" data-v="-7" aria-label="Semana anterior">‹</button>
      <button class="b" data-a="semana" data-v="0">${dataCurta(s)} a ${dataCurta(fim)}</button><button class="b" data-a="semana" data-v="7" aria-label="Semana seguinte">›</button></div>`;
    for (let i = 0; i < 7; i++) {
      const d = D.maisDias(s, i), l = todas.filter(a => a.data === d);
      r += `<div class="dia ${d === hoje() ? 'hoje' : ''}"><span>${DIAS[D.deIso(d).getDay()]}${d === hoje() ? ' (hoje)' : ''}</span><span class="suave">${dataCurta(d)}</span></div>
        ${l.length ? listaAulas(l) : '<div class="suave" style="padding:0 2px">Sem aulas</div>'}`;
    }
    return r;
  },
  alunas() {
    if (vista.aluna && aluna(vista.aluna)) return ficha(aluna(vista.aluna));
    const arq = e.alunas.filter(a => a.arquivada);
    const linha = a => `<button class="linha" data-a="verAluna" data-id="${a.id}"><span class="meio"><b>${esc(a.nome)}</b>
      <span class="suave">${a.programa ? NOME_PROGRAMA[a.programa] + ' · ' : ''}${D.euros(a.preco)}/h</span></span><span class="valor">${textoSaldo(D.saldo(e, a.id))}</span></button>`;
    return `<div class="topo"><h1>Alunas</h1><button class="b p" data-a="editarAluna">Criar</button></div>
      ${ativas().length ? `<div class="cartao">${ativas().map(linha).join('')}</div>` : '<div class="cartao pad suave">Ainda não há alunas.</div>'}
      ${arq.length ? `<h2>Arquivadas</h2><div class="cartao">${arq.map(linha).join('')}</div>` : ''}`;
  },
  pagamentos() {
    const m = vista.mes, noMes = l => l.filter(x => x.data.startsWith(m));
    const pags = noMes(e.pagamentos).sort((a, b) => b.data.localeCompare(a.data));
    const s = e.alunas.map(a => [a, D.saldo(e, a.id)]), dev = s.filter(x => x[1] < 0).sort((a, b) => a[1] - b[1]);
    return `<div class="topo"><h1>Pagamentos</h1>${e.alunas.length ? '<button class="b p" data-a="pagamento">Registar</button>' : ''}</div>
      <h2>Por receber: ${D.euros(-dev.reduce((t, x) => t + x[1], 0))}</h2>
      <div class="cartao">${dev.length ? dev.map(([a, v]) => `<button class="linha" data-a="pagamento" data-aluna="${a.id}"><span class="meio"><b>${esc(a.nome)}</b><span class="suave">Tocar para registar pagamento</span></span><span class="valor mau">${D.euros(-v)}</span></button>`).join('') : '<div class="pad suave" style="padding:14px">Está tudo em dia.</div>'}</div>
      <div class="topo" style="margin-top:26px"><button class="b" data-a="mes" data-v="-1" aria-label="Mês anterior">‹</button><b>${D.deIso(m + '-01').toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })}</b><button class="b" data-a="mes" data-v="1" aria-label="Mês seguinte">›</button></div>
      <div class="nums"><div class="cartao"><span class="suave">Recebido</span><b>${D.euros(D.soma(pags))}</b></div>
      <div class="cartao"><span class="suave">Valor das aulas</span><b>${D.euros(D.soma(noMes(e.aulas).filter(D.cobrada)))}</b></div></div>
      ${pags.length ? `<h2>Pagamentos do mês</h2><div class="cartao">${pags.map(linhaPag).join('')}</div>` : ''}`;
  },
};

// Vista mensal: grelha com as aulas de cada dia e, por baixo, a lista do dia escolhido.
const CORES = ['#1f5b7e', '#8a3f7a', '#2f6f45', '#9a4a1c', '#5a4aa0', '#9a2f3f', '#24686c', '#6b5a1a'];
const corAluna = id => CORES[e.alunas.findIndex(a => a.id === id) % CORES.length];
function horarioMes() {
  const mes = vista.dia.slice(0, 7), dias = D.grelhaMes(mes), porDia = {};
  for (const a of D.aulasEntre(e, dias[0], dias.at(-1))) (porDia[a.data] ||= []).push(a);
  const celula = d => {
    const l = (porDia[d] || []).filter(a => a.estado !== 'cancelada'), max = l.length > 3 ? 2 : 3;
    const classes = [d.slice(0, 7) !== mes && 'fora', d === hoje() && 'hoje', d === vista.dia && 'escolhido'].filter(Boolean).join(' ');
    return `<button class="${classes}" data-a="dia" data-v="${d}" aria-label="${diaLongo(d)}, ${l.length === 1 ? '1 aula' : l.length + ' aulas'}" aria-pressed="${d === vista.dia}"><i>${Number(d.slice(8))}</i>
      ${l.slice(0, max).map(a => `<span class="${a.estado}" style="--c:${corAluna(a.alunaId)}">${esc(aluna(a.alunaId).nome)}</span>`).join('')}${l.length > max ? `<em>+${l.length - max}</em>` : ''}</button>`;
  };
  const doDia = porDia[vista.dia] || [];
  return `<div class="topo"><button class="b" data-a="mudarMes" data-v="-1" aria-label="Mês anterior">‹</button>
    <button class="b" data-a="mudarMes" data-v="0" aria-label="Voltar a hoje">${D.deIso(mes + '-01').toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })}</button>
    <button class="b" data-a="mudarMes" data-v="1" aria-label="Mês seguinte">›</button></div>
    <div class="mes"><div class="cab" aria-hidden="true">${['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map(x => `<b>${x}</b>`).join('')}</div>${dias.map(celula).join('')}</div>
    <div class="dia ${vista.dia === hoje() ? 'hoje' : ''}"><span>${diaLongo(vista.dia)}</span></div>
    ${doDia.length ? listaAulas(doDia) : '<div class="cartao pad suave">Sem aulas neste dia.</div>'}`;
}

function ficha(a) {
  const dada = D.materiaDada(e, a), itens = itensDe(a.programa), n = itens.filter(i => i.id in dada).length;
  const aulas = e.aulas.filter(x => x.alunaId === a.id && x.estado !== 'marcada').sort((x, y) => (y.data + y.hora).localeCompare(x.data + x.hora)).map(x => ({ ...x, chave: x.id }));
  const pags = e.pagamentos.filter(p => p.alunaId === a.id).sort((x, y) => y.data.localeCompare(x.data));
  const hor = a.horario.filter(h => !h.ate || h.ate >= hoje());
  return `<button class="b" data-a="ir" data-v="alunas">‹ Alunas</button>
    <div class="topo" style="margin-top:12px"><div><h1>${esc(a.nome)}</h1><span class="suave">${a.programa ? NOME_PROGRAMA[a.programa] + ' · ' : ''}${D.euros(a.preco)}/h</span></div><button class="b" data-a="editarAluna" data-id="${a.id}">Editar</button></div>
    ${a.notas ? `<div class="nota" style="white-space:pre-wrap">${esc(a.notas)}</div>` : ''}
    <div class="cartao"><button class="linha" data-a="pagamento" data-aluna="${a.id}"><span class="meio"><b>Registar pagamento</b></span><span class="valor">${textoSaldo(D.saldo(e, a.id))}</span></button></div>
    <h2>Horário semanal</h2><div class="cartao">${hor.map(h => `<div class="linha"><span class="hora">${h.hora}</span><span class="meio"><b>${DIAS[h.dia]}</b><span class="suave">${h.dur} min${h.desde > hoje() ? ' · desde ' + dataCurta(h.desde) : ''}</span></span><button class="b m" data-a="tirarHorario" data-id="${h.id}" data-aluna="${a.id}">Terminar</button></div>`).join('')}
    ${a.arquivada ? '<div class="linha suave">Aluna arquivada.</div>' : `<button class="linha" data-a="porHorario" data-aluna="${a.id}"><b style="color:var(--cor)">Acrescentar horário</b></button>`}</div>
    ${itens.length ? `<h2>Matéria dada: ${n} de ${itens.length}</h2><div class="barra"><i style="width:${100 * n / itens.length}%"></i></div>
    <div class="cartao">${PROGRAMA[a.programa].map((t, i) => { const it = t.grupos.flatMap(g => g.itens);
      return `<details data-d="${i}" ${vista.abertos?.has(String(i)) ? 'open' : ''}><summary>${esc(t.nome)} <span class="suave">${it.filter(x => x.id in dada).length}/${it.length}</span></summary><div>${t.grupos.map(g => `<h3>${esc(g.nome)}</h3>${g.itens.map(x =>
        `<label class="visto"><input type="checkbox" data-a="tema" data-id="${x.id}" data-aluna="${a.id}" ${x.id in dada ? 'checked' : ''} ${dada[x.id] ? 'disabled' : ''}><span>${esc(x.nome)}${dada[x.id] ? ` <span class="suave">(aula de ${dataCurta(dada[x.id])})</span>` : ''}</span></label>`).join('')}`).join('')}</div></details>`; }).join('')}</div>` : ''}
    <h2>Aulas</h2>${aulas.length ? listaAulas(aulas, true) : '<div class="cartao pad suave">Ainda sem aulas registadas.</div>'}
    ${pags.length ? `<h2>Pagamentos</h2><div class="cartao">${pags.map(linhaPag).join('')}</div>` : ''}`;
}

function desenhar(topo) {
  document.querySelectorAll('#separadores button').forEach(b => {
    const s = b.dataset.v === vista.nome; b.classList.toggle('ativo', s); s ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  });
  $('#ecra').innerHTML = ecras[vista.nome]();
  if (topo) scrollTo(0, 0);
}

// ---------- Formulários ----------
// aoGuardar devolve um texto de erro, ou nada se correu bem.
function abrir(titulo, corpo, aoGuardar, { apagar, botao = 'Guardar' } = {}) {
  const f = $('#folha');
  f.innerHTML = `<form><h1 style="font-size:22px">${esc(titulo)}</h1>${corpo}<p class="mau" id="erro" role="alert"></p>
    <div class="acoes"><button type="button" class="b" data-a="fechar">Voltar</button><button class="b p">${botao}</button></div>
    ${apagar ? `<button type="button" class="b m larga" id="apagar">${esc(apagar.texto)}</button>` : ''}</form>`;
  const form = f.querySelector('form');
  form.onsubmit = ev => {
    ev.preventDefault();
    const erro = aoGuardar(new FormData(form), form);
    if (erro) { $('#erro').textContent = erro; return; }
    if (guardar()) { f.close(); avisar('Guardado.'); }
    desenhar();
  };
  if (apagar) $('#apagar').onclick = async () => {
    if (!await perguntar(apagar.pergunta, apagar.texto)) return;
    apagar.fazer(); if (guardar()) f.close(); desenhar();
  };
  if (!f.open) f.showModal();
  f.scrollTop = 0;
  return form;
}
const campo = (rotulo, html) => `<label class="c">${rotulo}${html}</label>`;
const escolha = (nome, ops, v) => `<select name="${nome}">${ops.map(([k, t]) => `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const euroTxt = c => (c / 100).toFixed(2).replace('.', ',').replace(',00', '');
const dinheiro = (nome, v) => `<input name="${nome}" inputmode="decimal" autocomplete="off" value="${v}">`;
const duracao = v => Number.isInteger(v) && v >= 5 && v <= 600;

function formAluna(a) {
  abrir(a ? 'Editar aluna' : 'Criar aluna', campo('Nome', `<input name="nome" autocomplete="off" value="${esc(a?.nome || '')}">`)
    + `<div class="dois">${campo('Programa', escolha('programa', [['10', 'Mat. A 10.º'], ['11', 'Mat. A 11.º'], ['12', 'Mat. A 12.º'], ['sec', 'Matemática do secundário (10.º ao 12.º)'], ['', 'Outro']], a ? a.programa : '12'))}${campo('Preço por hora (€)', dinheiro('preco', a ? euroTxt(a.preco) : ''))}</div>`
    + (a ? '<p class="suave">Um preço novo só conta para aulas ainda por registar.</p>' : '')
    + campo('Notas', `<textarea name="notas">${esc(a?.notas || '')}</textarea>`),
  f => {
    const nome = f.get('nome').trim(), preco = D.lerEuros(f.get('preco'));
    if (!nome) return 'Escreve o nome.';
    if (preco === null) return 'Escreve o preço por hora, por exemplo 15 ou 12,50.';
    const novo = { nome, preco, programa: f.get('programa'), notas: f.get('notas').trim() };
    if (a) Object.assign(a, novo);
    else { a = { id: D.novoId(), ...novo, arquivada: false, temas: [], horario: [] }; e.alunas.push(a); vista = { ...vista, nome: 'alunas', aluna: a.id, abertos: new Set() }; }
  }, a && { apagar: a.arquivada
    ? { texto: 'Voltar a ativar', pergunta: `Reativar ${a.nome}? É preciso voltar a pôr o horário.`, fazer: () => { a.arquivada = false; } }
    : { texto: 'Arquivar', pergunta: `Arquivar ${a.nome}? O horário semanal termina hoje. O histórico e os pagamentos ficam guardados.`, fazer: () => { a.arquivada = true; a.horario.forEach(terminar); } } });
}
const terminar = h => { const ontem = D.maisDias(hoje(), -1); if (!h.ate || h.ate > ontem) h.ate = ontem; };

function formHorario(a) {
  abrir('Horário semanal', campo('Dia', escolha('dia', [1, 2, 3, 4, 5, 6, 0].map(d => [d, DIAS[d]]), 1))
    + `<div class="dois">${campo('Hora', '<input type="time" name="hora" value="17:00">')}${campo('Duração (min)', '<input name="dur" inputmode="numeric" value="60">')}</div>`
    + campo('A partir de', `<input type="date" name="desde" value="${hoje()}">`),
  f => {
    const dur = Number(f.get('dur'));
    if (!f.get('hora') || !f.get('desde')) return 'Preenche a hora e a data.';
    if (!duracao(dur)) return 'A duração tem de estar entre 5 e 600 minutos.';
    a.horario.push({ id: D.novoId(), dia: Number(f.get('dia')), hora: f.get('hora'), dur, desde: f.get('desde'), ate: null });
  });
}

function encontrarAula(chave) {
  if (!chave.startsWith('v:')) return e.aulas.find(a => a.id === chave);
  const d = chave.split(':')[2];
  return D.aulasEntre(e, d, d).find(a => a.chave === chave);
}

function formAula(chave) {
  const nova = !chave, a = nova ? { id: null, alunaId: ativas()[0].id, data: vista.nome !== 'horario' ? hoje() : vista.modo === 'mes' ? vista.dia : vista.semana > hoje() ? vista.semana : hoje(), hora: '17:00', dur: 60, estado: 'marcada', cobrar: false, valor: D.precoAula(ativas()[0], 60), temas: [], sumario: '', tpc: '', horarioId: null, horarioData: null } : encontrarAula(chave);
  if (!a) return;
  const pag = a.id && e.pagamentos.find(p => p.aulaId === a.id);
  const estado = a.estado === 'marcada' && D.passou(a, new Date()) && !nova ? 'dada' : a.estado;
  const form = abrir(nova ? 'Marcar aula' : aluna(a.alunaId).nome,
    (nova ? campo('Aluna', escolha('aluna', ativas().map(x => [x.id, x.nome]), a.alunaId)) : `<span class="suave">${diaLongo(a.data)}</span>`)
    + `<div id="anterior"></div><div class="seg">${Object.entries(ESTADOS).map(([k, t]) => `<label><input type="radio" name="estado" value="${k}" ${k === estado ? 'checked' : ''}>${t}</label>`).join('')}</div>`
    + `<label class="visto" id="lcobrar"><input type="checkbox" name="cobrar" ${a.cobrar ? 'checked' : ''}><span>Cobrar mesmo assim</span></label>`
    + `<div id="contas">${campo('Valor da aula (€)', dinheiro('valor', euroTxt(a.valor)))}<label class="visto"><input type="checkbox" name="pago" ${pag ? 'checked' : ''}><span>Já foi paga <span class="suave">(regista o pagamento)</span></span></label></div>`
    + `<div id="licao">${campo('Sumário', `<textarea name="sumario">${esc(a.sumario)}</textarea>`)}${campo('Trabalho de casa', `<textarea name="tpc">${esc(a.tpc)}</textarea>`)}<div id="temas"></div></div>`
    + `<h2>Data e hora</h2>${campo('Data', `<input type="date" name="data" value="${a.data}">`)}<div class="dois">${campo('Hora', `<input type="time" name="hora" value="${a.hora}">`)}${campo('Duração (min)', `<input name="dur" inputmode="numeric" value="${a.dur}">`)}</div>`,
  f => {
    const al = aluna(f.get('aluna') || a.alunaId), dur = Number(f.get('dur')), est = f.get('estado'), valor = D.lerEuros(f.get('valor'));
    if (!f.get('data') || !f.get('hora')) return 'Preenche a data e a hora.';
    if (!duracao(dur)) return 'A duração tem de estar entre 5 e 600 minutos.';
    if (valor === null) return 'Escreve o valor da aula, por exemplo 15 ou 12,50.';
    if ((est === 'dada' || est === 'falta') && f.get('data') > hoje()) return 'Uma aula futura não pode estar dada nem ter falta.';
    const visiveis = new Set(itensDe(al.programa).map(i => i.id));
    const r = { id: a.id || D.novoId(), alunaId: al.id, data: f.get('data'), hora: f.get('hora'), dur, estado: est, cobrar: est === 'falta' && f.has('cobrar'), valor,
      temas: [...a.temas.filter(t => !visiveis.has(t)), ...f.getAll('tema')], sumario: f.get('sumario').trim(), tpc: f.get('tpc').trim(), horarioId: a.horarioId, horarioData: a.horarioData };
    const i = e.aulas.findIndex(x => x.id === r.id);
    i < 0 ? e.aulas.push(r) : e.aulas[i] = r;
    // O pagamento ligado à aula só muda quando a opção "Já foi paga" está à vista.
    if (D.cobrada(r)) {
      if (f.has('pago') && !pag && valor > 0) e.pagamentos.push({ id: D.novoId(), alunaId: al.id, data: hoje(), valor, metodo: '', aulaId: r.id });
      else if (!f.has('pago') && pag) e.pagamentos = e.pagamentos.filter(p => p !== pag);
      else if (pag && pag.valor === a.valor && valor > 0) pag.valor = valor;
    }
  }, { apagar: a.id && !a.horarioId ? { texto: 'Apagar aula', pergunta: `Apagar esta aula?${pag ? ' O pagamento mantém-se e fica como crédito.' : ''}`,
    fazer: () => { e.aulas = e.aulas.filter(x => x.id !== a.id); if (pag) pag.aulaId = null; } } : null });

  let manual = !nova && a.valor !== D.precoAula(aluna(a.alunaId), a.dur);
  const atual = () => aluna(form.elements.aluna?.value || a.alunaId);
  const mostrar = () => {
    const s = form.elements.estado.value;
    $('#lcobrar').hidden = s !== 'falta'; $('#licao').hidden = s !== 'dada';
    $('#contas').hidden = !(s === 'dada' || (s === 'falta' && form.elements.cobrar.checked));
  };
  const temas = () => {
    const al = atual(), antes = e.aulas.filter(x => x.alunaId === al.id && x.estado === 'dada' && x.id !== a.id && x.data <= a.data).sort((x, y) => (y.data + y.hora).localeCompare(x.data + x.hora))[0];
    $('#anterior').innerHTML = antes && (antes.sumario || antes.tpc) ? `<div class="nota"><b>Última aula, ${dataCurta(antes.data)}</b>${antes.sumario ? `<p>${esc(antes.sumario)}</p>` : ''}${antes.tpc ? `<p>TPC: ${esc(antes.tpc)}</p>` : ''}</div>` : '';
    const dada = D.materiaDada(e, al);
    $('#temas').innerHTML = al.programa ? `<h2>Matéria dada nesta aula</h2><div class="cartao">${PROGRAMA[al.programa].map(t => { const n = t.grupos.flatMap(g => g.itens).filter(x => a.temas.includes(x.id)).length;
      return `<details ${n ? 'open' : ''}><summary>${esc(t.nome)}</summary><div>${t.grupos.map(g => `<h3>${esc(g.nome)}</h3>${g.itens.map(x => `<label class="visto"><input type="checkbox" name="tema" value="${x.id}" ${a.temas.includes(x.id) ? 'checked' : ''}><span>${esc(x.nome)}${x.id in dada && !a.temas.includes(x.id) ? ' <span class="suave">(já dada)</span>' : ''}</span></label>`).join('')}`).join('')}</div></details>`; }).join('')}</div>` : '';
  };
  form.oninput = ev => {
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
    + campo('Forma de pagamento', escolha('metodo', metodos.map(m => [m, m || 'Outra']), p ? p.metodo : 'MB Way')),
  f => {
    const valor = D.lerEuros(f.get('valor'));
    if (!valor) return 'Escreve um valor maior do que zero.';
    if (!f.get('data')) return 'Preenche a data.';
    const n = { alunaId: f.get('aluna'), valor, data: f.get('data'), metodo: f.get('metodo') };
    p ? Object.assign(p, n) : e.pagamentos.push({ id: D.novoId(), ...n, aulaId: null });
  }, p && { apagar: { texto: 'Apagar pagamento', pergunta: `Apagar o pagamento de ${D.euros(p.valor)}?`, fazer: () => { e.pagamentos = e.pagamentos.filter(x => x !== p); } } });
  if (!p && !deAluna) {
    const sugerir = () => { const s = D.saldo(e, form.elements.aluna.value); form.elements.valor.value = s < 0 ? euroTxt(-s) : ''; };
    form.elements.aluna.onchange = sugerir; sugerir();
  }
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
    <p class="suave">A cópia não está cifrada: tem nomes, notas e pagamentos.</p>`, () => {});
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
  e = n; bloqueado = false; vista.aluna = null;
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
  dia: b => { vista.dia = b.dataset.v; desenhar(); $(`.mes [data-v="${vista.dia}"]`)?.focus({ preventScroll: true }); },
  mudarMes: b => {
    const n = Number(b.dataset.v), d = D.deIso(vista.dia.slice(0, 7) + '-01');
    const novo = D.iso(new Date(d.getFullYear(), d.getMonth() + n, 1));
    vista.dia = !n || novo.slice(0, 7) === hoje().slice(0, 7) ? hoje() : novo; desenhar();
  },
  mes: b => { const d = D.deIso(vista.mes + '-01'); vista.mes = D.iso(new Date(d.getFullYear(), d.getMonth() + Number(b.dataset.v), 1)).slice(0, 7); desenhar(); },
  editarAluna: b => formAluna(aluna(b.dataset.id)),
  porHorario: b => formHorario(aluna(b.dataset.aluna)),
  tirarHorario: async b => {
    const h = aluna(b.dataset.aluna).horario.find(x => x.id === b.dataset.id);
    if (await perguntar(`Terminar o horário de ${DIAS[h.dia]} às ${h.hora}? As aulas a partir de hoje saem da agenda; as anteriores ficam.`, 'Terminar')) { terminar(h); guardar(); desenhar(); }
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
 importar: () => $('#ficheiro').click(), fechar: () => $('#folha').close(),
};
document.addEventListener('click', ev => { const b = ev.target.closest('[data-a]'); if (b && !b.disabled) acoes[b.dataset.a](b); });
document.addEventListener('toggle', ev => { const d = ev.target; if (d.dataset?.d && vista.abertos) d.open ? vista.abertos.add(d.dataset.d) : vista.abertos.delete(d.dataset.d); }, true);
// Ao voltar à aplicação noutro dia ou hora, o ecrã atualiza-se.
document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (!$('#folha').open) desenhar(); G.agendar(); });

G.iniciar(() => bloqueado ? null : e, () => { const x = $('#estado-google'); if (x) x.innerHTML = estadoGoogle(); else if (!$('#folha').open && vista.nome === 'hoje') desenhar(); });
desenhar();
G.agendar();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
